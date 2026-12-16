package led

import (
	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
)

// View is the game as one person may see it. Anything secret that the person
// must not know has to be left out here; clients are never trusted to hide it.
type View struct {
	Phase Phase         `json:"phase,omitempty"`
	Round int           `json:"round"`
	Rules roleset.Rules `json:"rules"`
	// Players is keyed by person id, so it says nothing about seats.
	Players         map[string]PlayerView `json:"players"`
	NominationsOpen bool                  `json:"nominationsOpen"`
	Nominations     []NominationView      `json:"nominations"`
	Polls           []PollView            `json:"polls"`
	VotesNeeded     int                   `json:"votesNeeded"`
	Candidate       string                `json:"candidate,omitempty"`
	Winner          roleset.Side          `json:"winner,omitempty"`

	// Role, Messages and Allies are those of the viewer.
	Role     string    `json:"role,omitempty"`
	Messages []Message `json:"messages,omitempty"`
	Allies   []string  `json:"allies,omitempty"`
	// Visits is only sent to the leaders.
	Visits map[string][]string `json:"visits,omitempty"`
}

type PlayerView struct {
	Alive      bool `json:"alive"`
	GhostVotes int  `json:"ghostVotes"`

	// Leader only, except Role, which everybody sees once the game has ended, or
	// when the person is out of the game and the rules say so.
	Role     string    `json:"role,omitempty"`
	Shown    string    `json:"shown,omitempty"`
	Markers  []string  `json:"markers,omitempty"`
	Messages []Message `json:"messages,omitempty"`
}

type NominationView struct {
	By     string   `json:"by"`
	Target string   `json:"target"`
	Hands  []string `json:"hands"`
	Open   bool     `json:"open"`
	Votes  int      `json:"votes"`
}

// PollView tells who has voted. Until it is counted, the viewer only sees the
// own vote.
type PollView struct {
	Open   bool              `json:"open"`
	Voters []string          `json:"voters"`
	Votes  map[string]string `json:"votes"`
}

func (g *Game) View(viewer *table.Person) any { return g.view(viewer) }

func (g *Game) view(viewer *table.Person) View {
	leads := g.table.Leads(viewer)
	stage := g.table.Stage()
	// asAtDusk hides changes made during the night until the morning.
	asAtDusk := g.phase == Night && !leads

	v := View{
		Phase:           g.phase,
		Round:           g.round,
		Rules:           g.rules,
		Polls:           []PollView{},
		Players:         map[string]PlayerView{},
		NominationsOpen: g.nominationsOpen,
		Nominations:     []NominationView{},
		Winner:          g.winner,
	}
	if !asAtDusk {
		v.VotesNeeded, v.Candidate = g.votesNeeded(), g.candidate()
	}
	players := g.players()
	for _, p := range players {
		pv := PlayerView{Alive: p.alive, GhostVotes: p.ghostVotes}
		if asAtDusk {
			f := g.dusk[p.ID]
			pv.Alive, pv.GhostVotes = f.alive, f.ghostVotes
		}
		if leads || stage == table.Ended || g.rules.Reveal && !pv.Alive {
			pv.Role = p.role
		}
		if leads {
			pv.Shown, pv.Markers, pv.Messages = p.shown, p.markers, p.messages
		}
		v.Players[p.ID] = pv
	}
	for _, n := range g.nominations {
		nv := NominationView{By: n.by, Target: n.target, Hands: []string{}, Open: n.open, Votes: n.votes}
		for _, p := range players {
			if n.hands[p.ID] {
				nv.Hands = append(nv.Hands, p.ID)
			}
		}
		v.Nominations = append(v.Nominations, nv)
	}
	for _, p := range g.polls {
		pv := PollView{Open: p.open, Voters: p.votes.Voters(), Votes: p.votes}
		if p.open {
			pv.Votes = map[string]string{}
			if own := p.votes[viewer.ID]; own != "" {
				pv.Votes[viewer.ID] = own
			}
		}
		v.Polls = append(v.Polls, pv)
	}
	if leads {
		v.Visits = g.visits
		return v
	}
	me := g.of(viewer)
	v.Messages, v.Allies = me.messages, me.allies
	if stage != table.Lobby {
		v.Role = me.believed()
	}
	return v
}

func (p *player) believed() string {
	if p.shown != "" {
		return p.shown
	}
	return p.role
}
