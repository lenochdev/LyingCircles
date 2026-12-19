package carriages

import (
	"time"

	"lyingcircles.com/internal/table"
)

type View struct {
	Pace string `json:"pace"`

	Phase  Phase `json:"phase,omitempty"`
	Round  int   `json:"round"`
	Rounds int   `json:"rounds"`
	// Left is how many milliseconds the phase still lasts.
	Left int64 `json:"left,omitempty"`
	// Hostages is how many people leave each carriage after this round.
	Hostages int `json:"hostages,omitempty"`
	// Cars maps people to their carriage, at the end to their last one.
	Cars map[string]string `json:"cars,omitempty"`
	// Leaders maps carriages to who leads them.
	Leaders map[string]string `json:"leaders,omitempty"`
	Ready   []string          `json:"ready,omitempty"`
	Swaps   []swap            `json:"swaps,omitempty"`

	Card *Card `json:"card,omitempty"`
	// Votes are those in the viewer's own carriage.
	Votes map[string]string `json:"votes,omitempty"`
	// Cards are those the viewer has seen, at the end all of them.
	Cards map[string]Card `json:"cards,omitempty"`
	// Shown maps those who have seen the viewer's card to whether they know all
	// of it or just the team.
	Shown map[string]bool `json:"shown,omitempty"`
	// Offers are trades others propose to the viewer, Offered the viewer's own.
	// The value says whether it is about the whole card.
	Offers  map[string]bool `json:"offers,omitempty"`
	Offered map[string]bool `json:"offered,omitempty"`

	Winner   Team `json:"winner,omitempty"`
	Stowaway bool `json:"stowaway,omitempty"`
}

func (g *Game) View(viewer *table.Person) any {
	v := View{Pace: g.pace}
	stage := g.table.Stage()
	if stage == table.Lobby {
		return v
	}
	me := g.player(viewer.ID)
	v.Phase, v.Round, v.Rounds = g.phase, g.round, len(g.plan.minutes)
	v.Swaps, v.Winner, v.Stowaway = g.swaps, g.winner, g.stowaway
	if me != nil {
		v.Card = &me.card
	} else {
		me = &player{Person: viewer, car: &car{}} // somebody in the gallery
	}
	all := stage == table.Ended || g.table.SeesAll(viewer)
	v.Cars, v.Cards = map[string]string{}, map[string]Card{}
	v.Shown, v.Offers, v.Offered = map[string]bool{}, map[string]bool{}, map[string]bool{}
	for _, p := range g.players {
		v.Cars[p.ID] = p.car.id
		if g.phase == Talk && p.ready {
			v.Ready = append(v.Ready, p.ID)
		}
		switch {
		case all || me.seen[p.ID] == full:
			v.Cards[p.ID] = p.card
		case me.seen[p.ID] == team:
			v.Cards[p.ID] = Card{Team: p.card.Team}
		}
		if l := p.seen[me.ID]; l != 0 {
			v.Shown[p.ID] = l == full
		}
		if l := p.offers[me.ID]; l != 0 {
			v.Offers[p.ID] = l == full
		}
		if l := me.offers[p.ID]; l != 0 {
			v.Offered[p.ID] = l == full
		}
	}
	if stage == table.Ended {
		return v
	}
	v.Left = max(0, time.Until(g.deadline).Milliseconds())
	v.Hostages = g.hostages()
	v.Votes = me.car.votes
	v.Leaders = map[string]string{}
	for _, c := range g.cars {
		if c.leader != "" {
			v.Leaders[c.id] = c.leader
		}
	}
	return v
}
