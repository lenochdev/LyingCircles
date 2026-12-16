package led

import (
	"slices"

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
	Fabled          []string              `json:"fabled,omitempty"`
	Bluffs          []string              `json:"bluffs,omitempty"`
	Executed        []string              `json:"executed,omitempty"`
	NominationsOpen bool                  `json:"nominationsOpen"`
	Nominations     []NominationView      `json:"nominations"`
	Polls           []PollView            `json:"polls"`
	VotesNeeded     int                   `json:"votesNeeded"`
	ExileNeeded     int                   `json:"exileNeeded,omitempty"`
	Candidate       string                `json:"candidate,omitempty"`
	Winner          roleset.Side          `json:"winner,omitempty"`

	// Role, Side, Messages and Allies are those of the viewer.
	Role     string       `json:"role,omitempty"`
	Side     roleset.Side `json:"side,omitempty"`
	Messages []Message    `json:"messages,omitempty"`
	Allies   []string     `json:"allies,omitempty"`
	// Visits is only sent to the leaders.
	Visits map[string][]string `json:"visits,omitempty"`
}

type PlayerView struct {
	Alive      bool `json:"alive"`
	GhostVotes int  `json:"ghostVotes"`
	Traveller  bool `json:"traveller,omitempty"`
	Exiled     bool `json:"exiled,omitempty"`

	// Leader only, except Role (visible after End, when Reveal is set, or for
	// active travellers) and Side (visible after End).
	Role       string       `json:"role,omitempty"`
	Shown      string       `json:"shown,omitempty"`
	Side       roleset.Side `json:"side,omitempty"`
	ShownSide  roleset.Side `json:"shownSide,omitempty"`
	VoteWeight *int         `json:"voteWeight,omitempty"`
	Markers    []Marker     `json:"markers,omitempty"`
	Messages   []Message    `json:"messages,omitempty"`
}

type NominationView struct {
	By       string   `json:"by"`
	Target   string   `json:"target"`
	Exile    bool     `json:"exile,omitempty"`
	Needed   int      `json:"needed,omitempty"`
	Hands    []string `json:"hands"`
	Order    []string `json:"order,omitempty"`
	Locked   int      `json:"locked,omitempty"`
	Running  bool     `json:"running,omitempty"`
	NextTick int64    `json:"nextTick,omitempty"`
	Open     bool     `json:"open"`
	Votes    int      `json:"votes"`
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
		Fabled:          slices.Clone(g.fabled),
		Polls:           []PollView{},
		Players:         map[string]PlayerView{},
		NominationsOpen: g.nominationsOpen,
		Nominations:     []NominationView{},
		Winner:          g.winner,
	}
	if leads || stage == table.Ended {
		v.Bluffs = slices.Clone(g.bluffs)
	}
	if !asAtDusk {
		v.VotesNeeded, v.Candidate = g.votesNeeded(), g.candidate()
		if g.rules.Travellers {
			v.ExileNeeded = g.exileNeeded()
		}
		v.Executed = slices.Clone(g.executed)
	}
	players := g.players()
	for _, p := range players {
		pv := PlayerView{Alive: p.alive, GhostVotes: p.ghostVotes, Exiled: p.exiled}
		if leads || stage != table.Lobby {
			pv.Traveller = p.traveller
		}
		if asAtDusk {
			f := g.dusk[p.ID]
			pv.Alive, pv.GhostVotes, pv.Exiled = f.alive, f.ghostVotes, f.exiled
		}
		if leads || stage == table.Ended || (stage == table.Running && p.traveller) || g.rules.Reveal && !pv.Alive {
			pv.Role = p.role
		}
		if leads || stage == table.Ended {
			pv.Side = p.side
		}
		if leads {
			w := p.voteWeight
			pv.Shown, pv.ShownSide, pv.VoteWeight = p.shown, p.shownSide, &w
			pv.Markers, pv.Messages = p.markers, p.messages
		}
		v.Players[p.ID] = pv
	}
	for _, n := range g.nominations {
		nv := NominationView{
			By:      n.by,
			Target:  n.target,
			Exile:   n.exile,
			Needed:  n.needed,
			Hands:   []string{},
			Order:   slices.Clone(n.order),
			Locked:  n.locked,
			Running: n.running,
			Open:    n.open,
			Votes:   n.votes,
		}
		if !n.nextTick.IsZero() {
			nv.NextTick = n.nextTick.UnixMilli()
		}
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
		v.Side = g.believedSide(me)
	}
	return v
}

func (p *player) believed() string {
	if p.shown != "" {
		return p.shown
	}
	return p.role
}

func (g *Game) believedSide(p *player) roleset.Side {
	if p.shownSide.Valid() {
		return p.shownSide
	}
	if p.shown != "" {
		if s := g.set.RoleSide(p.shown); s.Valid() {
			return s
		}
	}
	if p.side.Valid() {
		return p.side
	}
	return g.set.RoleSide(p.role)
}
