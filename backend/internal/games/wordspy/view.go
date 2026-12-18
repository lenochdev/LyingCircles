package wordspy

import (
	"lyingcircles.com/internal/table"
	"lyingcircles.com/internal/text"
)

// TopicView is a topic as hosts pick it in the lobby.
type TopicView struct {
	ID   string    `json:"id"`
	Name text.Text `json:"name"`
}

type View struct {
	// Topics can be picked in the lobby; an empty Topic stands for any.
	Topics []TopicView `json:"topics,omitempty"`
	Topic  string      `json:"topic"`

	Phase Phase     `json:"phase,omitempty"`
	Round int       `json:"round"`
	Theme text.Text `json:"theme,omitzero"`
	// Word is empty for spies until the end.
	Word text.Text `json:"word,omitzero"`
	// Spy tells whether the viewer is one. Spies do not know each other.
	Spy bool `json:"spy"`
	// Spies is how many there were at the start.
	Spies int `json:"spies"`
	// Out maps those who were voted out to whether they were a spy.
	Out map[string]bool `json:"out"`
	// Turn is who gives a hint now.
	Turn string `json:"turn,omitempty"`
	// Voters is who has voted, Vote is the viewer's own choice.
	Voters  []string `json:"voters,omitempty"`
	Vote    string   `json:"vote,omitempty"`
	Results []result `json:"results,omitempty"`
	// Caught is the spy who may guess. Only they see the options.
	Caught  string      `json:"caught,omitempty"`
	Options []text.Text `json:"options,omitempty"`
	// Guess is the last word a spy has guessed.
	Guess text.Text `json:"guess,omitzero"`

	Winner string `json:"winner,omitempty"`
	// AllSpies is only known at the end, and to spectators.
	AllSpies []string `json:"allSpies,omitempty"`
}

func (g *Game) View(viewer *table.Person) any {
	v := View{Topic: g.topic, Out: map[string]bool{}}
	stage := g.table.Stage()
	if stage == table.Lobby {
		for _, t := range topics {
			v.Topics = append(v.Topics, TopicView{ID: t.ID, Name: t.Name})
		}
		return v
	}
	v.Phase, v.Round, v.Theme = g.phase, g.round, g.theme
	v.Results, v.Guess, v.Winner = g.results, g.guess, g.winner
	all := stage == table.Ended || g.table.SeesAll(viewer)
	for _, p := range g.players {
		if p.spy {
			v.Spies++
			if all {
				v.AllSpies = append(v.AllSpies, p.id)
			}
		}
		if p.out {
			v.Out[p.id] = p.spy
		}
	}
	me := g.player(viewer.ID)
	if me == nil {
		// Visitors in the gallery learn nothing that a spy would not know, as
		// they may take over a seat.
		me = &player{spy: true}
	}
	if !me.spy || all {
		v.Word = g.word
	}
	v.Spy = me.spy && me.id != ""
	switch g.phase {
	case Hints:
		v.Turn = g.queue[0].id
	case Vote:
		v.Voters, v.Vote = g.ballot.Voters(), g.ballot[me.id]
	case Guess:
		v.Caught = g.caught.id
		if g.caught == me {
			v.Options = g.options
		}
	}
	return v
}
