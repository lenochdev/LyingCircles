package led

import (
	"maps"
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
	Players   map[string]PlayerView `json:"players"`
	Globals   []string              `json:"globals,omitempty"`
	Modifiers []string              `json:"modifiers,omitempty"`
	// Bluffs are the roles not in play as the game masters note them, for
	// those who know everything, or else as a player notes them alone.
	Bluffs []string `json:"bluffs,omitempty"`
	// Choice is what the game masters pick for the next deal, for them and
	// the spectators in the lobby, so that they can talk about it.
	Choice     []string   `json:"choice,omitempty"`
	VotePolicy VotePolicy `json:"votePolicy,omitempty"`
	// SecretBy is the role that keeps the votes secret now, for the leaders.
	SecretBy    string   `json:"secretBy,omitempty"`
	TalksLocked bool     `json:"talksLocked,omitempty"`
	Executed    []string `json:"executed,omitempty"`
	// LeadersNominable is set if the game masters can be nominated, by a role in the set that allows it.
	LeadersNominable bool `json:"leadersNominable,omitempty"`
	// Left has the names of those who left today, as the votes still mention them.
	Left        map[string]string `json:"left,omitempty"`
	Nominations []NominationView  `json:"nominations"`
	Polls       []PollView        `json:"polls"`
	// History is what was voted on day by day, for the leaders.
	History     []DayView `json:"history,omitempty"`
	VotesNeeded int       `json:"votesNeeded"`
	ExileNeeded int       `json:"exileNeeded,omitempty"`
	Candidate   string    `json:"candidate,omitempty"`
	// CandidateSet tells leaders that one of them has overruled the votes.
	CandidateSet bool `json:"candidateSet,omitempty"`
	// Tied tells that accepted nominations came to a tie, which saves
	// everybody.
	Tied bool `json:"tied,omitempty"`
	// ChangedByHand tells leaders that a role was changed by hand since the
	// roles were dealt, which keeps that modifier on.
	ChangedByHand bool `json:"changedByHand,omitempty"`
	// Winner is known once the game is over and every role is uncovered.
	Winner roleset.Side `json:"winner,omitempty"`
	// Aftermath is set while the last game is still on view in the lobby,
	// until the game masters clear it or deal again.
	Aftermath bool `json:"aftermath,omitempty"`
	// Unveiling is set after the end while the game masters still uncover
	// roles; Unveiled are the players whose role is uncovered.
	Unveiling bool     `json:"unveiling,omitempty"`
	Unveiled  []string `json:"unveiled,omitempty"`

	// Everything from here on is about the viewer. Dealt counts how often the
	// viewer was handed their role, which can happen again before the start.
	MayVote     bool             `json:"mayVote,omitempty"`
	Dealt       int              `json:"dealt,omitempty"`
	Role        string           `json:"role,omitempty"`
	Side        roleset.Side     `json:"side,omitempty"`
	LeaderNotes *LeaderNotesView `json:"leaderNotes,omitempty"`
	Messages    []Message        `json:"messages,omitempty"`
	Allies      []string         `json:"allies,omitempty"`
	// Visits is only sent to the leaders.
	Visits map[string][]string `json:"visits,omitempty"`
	// Nominators are the players on whose behalf the leaders may open a
	// nomination today, in the order they sit: all of them, as the game sets no
	// limit. Only sent to the leaders.
	Nominators []string `json:"nominators,omitempty"`
}

// LeaderNotesView is what a player sees who is shown the notes of the game masters.
// It intentionally excludes private whispers and room visits.
type LeaderNotesView struct {
	Players map[string]LeaderNotesPlayerView `json:"players"`
	Bluffs  []string                         `json:"bluffs,omitempty"`
}

type LeaderNotesPlayerView struct {
	Role       string       `json:"role,omitempty"`
	Side       roleset.Side `json:"side,omitempty"`
	Alive      bool         `json:"alive"`
	GhostVotes int          `json:"ghostVotes"`
	Traveller  bool         `json:"traveller,omitempty"`
	Markers    []Marker     `json:"markers,omitempty"`
}

type PlayerView struct {
	Alive bool `json:"alive"`
	// Killed in the night and not shown yet, only for the game masters.
	Killed     bool `json:"killed,omitempty"`
	GhostVotes int  `json:"ghostVotes"`
	Traveller  bool `json:"traveller,omitempty"`
	Exiled     bool `json:"exiled,omitempty"`
	Revealed   bool `json:"revealed,omitempty"`

	// Leader only, except Role (visible after End, when Revealed, when Reveal
	// is set, or for active travellers), Side (visible after End), and public
	// Markers. Handed tells whether the player got their role, which can be
	// before the start, and Dealt how often.
	Role           string       `json:"role,omitempty"`
	Given          string       `json:"given,omitempty"`
	Side           roleset.Side `json:"side,omitempty"`
	HideRole       bool         `json:"hideRole,omitempty"`
	HideSide       bool         `json:"hideSide,omitempty"`
	Handed         bool         `json:"handed,omitempty"`
	Dealt          int          `json:"dealt,omitempty"`
	SeesNotes      bool         `json:"seesNotes,omitempty"`
	VoteWeight     *int         `json:"voteWeight,omitempty"`
	FreeVote       bool         `json:"freeVote,omitempty"`
	NeedsVoteToken bool         `json:"needsVoteToken,omitempty"`
	Markers        []Marker     `json:"markers,omitempty"`
	Messages       []Message    `json:"messages,omitempty"`
}

type NominationView struct {
	By     string `json:"by"`
	Target string `json:"target"`
	Exile  bool   `json:"exile,omitempty"`
	Blind  bool   `json:"blind,omitempty"`
	Needed int    `json:"needed,omitempty"`
	// Verdict is what the game masters made of it: judging while they have
	// yet to accept or reject it, accepted or rejected.
	Verdict string   `json:"verdict,omitempty"`
	Hands   []string `json:"hands"`
	Order   []string `json:"order,omitempty"`
	Locked  int      `json:"locked,omitempty"`
	Running bool     `json:"running,omitempty"`
	// Left is how many milliseconds are left until the next seat is counted,
	// once the countdown is over.
	Left int64 `json:"left,omitempty"`
	// Countdown is how many milliseconds are left until the hands begin to
	// count, while everybody counts down 3, 2, 1 together.
	Countdown int64 `json:"countdown,omitempty"`
	Open      bool  `json:"open"`
	// Votes is the count so far, and the result once the vote is closed.
	Votes int `json:"votes"`
	// Counts is how far the count had come after each seat whose hand was
	// counted, by person id.
	Counts map[string]int `json:"counts,omitempty"`
	// Expected is what the open vote would come to if every hand were counted
	// now, for those who see everything: markers can still change what a hand
	// is worth until its seat is counted.
	Expected int `json:"expected,omitempty"`
}

// DayView holds the finished nominations and polls of one day.
type DayView struct {
	Round       int              `json:"round"`
	Nominations []NominationView `json:"nominations"`
	Polls       []PollView       `json:"polls"`
}

// PollView tells who has voted. Until it is counted, the viewer only sees the
// own vote.
type PollView struct {
	Open      bool              `json:"open"`
	Text      string            `json:"text,omitempty"`
	Options   []string          `json:"options,omitempty"`
	AllowDead bool              `json:"allowDead,omitempty"`
	Voters    []string          `json:"voters"`
	Votes     map[string]string `json:"votes"`
}

func (g *Game) View(viewer *table.Person) any { return g.view(viewer) }

func publicMarkers(in []Marker) []Marker {
	var out []Marker
	for _, m := range in {
		if m.Public {
			out = append(out, m)
		}
	}
	return out
}

// knowsAll reports whether somebody may know everything about the game: the
// leaders, and spectators in the gallery once the game has started.
func (g *Game) knowsAll(viewer *table.Person) bool {
	return g.table.Leads(viewer) || ((g.table.Stage() != table.Lobby || g.aftermath) && g.table.SeesAll(viewer))
}

func (g *Game) view(viewer *table.Person) View {
	leads := g.knowsAll(viewer)
	stage := g.table.Stage()
	// Until every role is uncovered after the end, what the end reveals stays
	// hidden.
	over := g.over()
	// asAtDusk hides changes made during the night until the morning.
	asAtDusk := g.phase == Night && !leads

	v := View{
		Phase:            g.phase,
		Round:            g.round,
		Rules:            g.rules,
		Globals:          slices.Clone(g.globals),
		Modifiers:        g.activeModifiers(g.globals),
		VotePolicy:       g.votePolicy,
		TalksLocked:      g.talksLocked,
		LeadersNominable: g.leadersNominable(),
		Left:             maps.Clone(g.left),
		Polls:            []PollView{},
		Players:          map[string]PlayerView{},
		Nominations:      []NominationView{},
		Unveiling:        g.unveiling,
		Aftermath:        g.aftermath,
	}
	if leads || !g.unveiling {
		v.Winner = g.winner
	}
	for id := range g.unveiled {
		v.Unveiled = append(v.Unveiled, id)
	}
	slices.Sort(v.Unveiled)
	if asAtDusk {
		v.Globals = slices.Clone(g.duskTable.globals)
		v.Modifiers = g.activeModifiers(v.Globals)
		v.VotePolicy, v.TalksLocked = g.duskTable.votePolicy, g.duskTable.talksLocked
	}
	if leads && g.rules.Bluffs {
		v.Bluffs = slices.Clone(g.bluffs)
	}
	if stage == table.Lobby && (g.table.Leads(viewer) || g.table.SeesAll(viewer)) {
		v.Choice = slices.Clone(g.choice)
	}
	if !asAtDusk {
		v.VotesNeeded = g.nextNeeded(leads)
		cand, candBlind := g.candidateResult()
		if leads || !candBlind {
			v.Candidate = cand
		}
		v.Tied = g.tied(leads)
		if g.rules.Travellers || slices.ContainsFunc(g.players(), func(p *player) bool { return p.traveller }) {
			v.ExileNeeded = g.exileNeeded()
		}
		v.Executed = slices.Clone(g.executed)
	}
	players := g.players()
	for _, p := range players {
		pv := PlayerView{Alive: p.alive, GhostVotes: p.ghostVotes, Exiled: p.exiled, Revealed: p.revealed}
		if leads || stage != table.Lobby || g.aftermath {
			pv.Traveller = p.traveller
		}
		role, given, markers := p.role, p.given, publicMarkers(p.markers)
		if asAtDusk {
			f := g.dusk[p.ID]
			pv.Alive, pv.GhostVotes, pv.Exiled, pv.Revealed, pv.Traveller = f.alive, f.ghostVotes, f.exiled, f.revealed, f.traveller
			role, given, markers = f.role, f.given, slices.Clone(f.markers)
		}
		switch {
		case leads || over || g.unveiled[p.ID] || (stage != table.Lobby && (pv.Revealed || g.rules.Reveal && !pv.Alive)):
			pv.Role = role
		case stage == table.Running && pv.Traveller:
			pv.Role = given
		}
		if leads || over || g.unveiled[p.ID] {
			pv.Side = p.side
		}
		if leads {
			w := p.voteWeight
			pv.Given, pv.VoteWeight, pv.Killed = p.given, &w, p.killed
			pv.HideRole, pv.HideSide, pv.SeesNotes = p.hideRole, p.hideSide, p.seesNotes
			pv.Handed, pv.Dealt = p.handed, p.dealt
			pv.FreeVote, pv.NeedsVoteToken = p.freeVote, p.needsVoteToken
			pv.Markers, pv.Messages = slices.Clone(p.markers), p.messages
		} else {
			pv.Markers = markers
		}
		v.Players[p.ID] = pv
	}
	nominations := g.nominations
	if !leads && len(nominations) > 1 {
		// Only the game masters have a list of the nominations of the day.
		// Everybody else sees the one going on or the last, and keeps the rest
		// in mind.
		nominations = nominations[len(nominations)-1:]
	}
	for _, n := range nominations {
		v.Nominations = append(v.Nominations, g.nominationView(n, viewer, leads, over))
	}
	for _, p := range g.polls {
		v.Polls = append(v.Polls, pollView(p, viewer))
	}
	if leads {
		v.History = g.history(viewer)
	}
	if leads {
		v.CandidateSet = g.candidateOverride != nil
		v.SecretBy = g.secretBy()
		v.ChangedByHand = g.changedByHand
		v.Visits = g.visits
		if g.phase == Day && g.rules.Vote == roleset.Nominations {
			for _, p := range g.players() {
				v.Nominators = append(v.Nominators, p.ID)
			}
		}
		return v
	}
	if g.table.Player(viewer.ID) == nil {
		return v // a visitor in the gallery
	}
	me := g.of(viewer)
	v.MayVote = g.mayVote(me)
	v.Messages, v.Allies = me.messages, me.allies
	v.Dealt = me.dealt
	if g.rules.Bluffs {
		v.Bluffs = slices.Clone(me.bluffs)
	}
	if stage != table.Lobby || me.handed {
		// What is hidden was never handed out, so this is all the player's own.
		v.Role, v.Side = me.own, me.ownSide
	}
	if stage == table.Running && me.seesNotes {
		notes := &LeaderNotesView{
			Players: make(map[string]LeaderNotesPlayerView, len(players)),
		}
		if g.rules.Bluffs {
			notes.Bluffs = slices.Clone(g.bluffs)
		}
		for _, p := range players {
			notes.Players[p.ID] = LeaderNotesPlayerView{
				Role:       p.role,
				Side:       p.side,
				Alive:      p.alive,
				GhostVotes: p.ghostVotes,
				Traveller:  p.traveller,
				Markers:    slices.Clone(p.markers),
			}
		}
		v.LeaderNotes = notes
	}
	return v
}

// sideOf is the side of a player, or else that of their role.
func (g *Game) sideOf(p *player) roleset.Side {
	if p.side.Valid() {
		return p.side
	}
	return g.set.RoleSide(p.role)
}

// nominationView is what the viewer sees of a nomination.
func (g *Game) nominationView(n *nomination, viewer *table.Person, leads, over bool) NominationView {
	nv := NominationView{
		By:      n.by,
		Target:  n.target,
		Exile:   n.exile,
		Blind:   n.blind,
		Needed:  n.needed,
		Verdict: n.verdict.String(),
		Hands:   []string{},
		Order:   slices.Clone(n.order),
		Locked:  n.locked,
		Running: n.running,
		Open:    n.open,
		Votes:   n.votes,
		Counts:  n.counts(),
	}
	wait := g.counting(n)
	if wait > 0 {
		nv.Countdown = max(1, wait.Milliseconds())
	}
	if !n.nextTick.IsZero() {
		nv.Left = max(1, (n.nextTick.Sub(g.clock()) - wait).Milliseconds())
	}
	if n.open && leads {
		nv.Expected = g.expected(n)
	}
	if n.blind && !leads && !over {
		// How many it took or what came of it would tell the votes.
		nv.Votes, nv.Counts, nv.Needed = 0, nil, n.base
		if n.verdict != judging {
			nv.Verdict = ""
		}
		if n.hands[viewer.ID] {
			nv.Hands = []string{viewer.ID}
		}
	} else {
		for id := range n.hands {
			nv.Hands = append(nv.Hands, id)
		}
		slices.Sort(nv.Hands)
	}
	return nv
}

// pollView tells who has voted, and what only once it is counted, apart from
// the own vote.
func pollView(p *poll, viewer *table.Person) PollView {
	pv := PollView{
		Open:      p.open,
		Text:      p.text,
		Options:   slices.Clone(p.options),
		AllowDead: p.allowDead,
		Voters:    p.votes.Voters(),
		Votes:     p.votes,
	}
	if p.open {
		pv.Votes = map[string]string{}
		if own := p.votes[viewer.ID]; own != "" {
			pv.Votes[viewer.ID] = own
		}
	}
	return pv
}

// history is what was voted on so far, finished votes only, day by day: for
// the game masters, who look back on who nominated whom.
func (g *Game) history(viewer *table.Person) []DayView {
	var days []DayView
	day := func(round int) *DayView {
		if len(days) == 0 || days[len(days)-1].Round != round {
			days = append(days, DayView{Round: round, Nominations: []NominationView{}, Polls: []PollView{}})
		}
		return &days[len(days)-1]
	}
	// Nominations and polls of a day are each in order, and days do not mix.
	nominations := slices.Concat(g.earlier, g.nominations)
	polls := slices.Concat(g.earlierPolls, g.polls)
	rounds := map[int]bool{}
	for _, n := range nominations {
		rounds[n.round] = true
	}
	for _, p := range polls {
		rounds[p.round] = true
	}
	for _, round := range slices.Sorted(maps.Keys(rounds)) {
		for _, n := range nominations {
			if n.round == round && !n.open {
				d := day(round)
				d.Nominations = append(d.Nominations, g.nominationView(n, viewer, true, true))
			}
		}
		for _, p := range polls {
			if p.round == round && !p.open {
				d := day(round)
				d.Polls = append(d.Polls, pollView(p, viewer))
			}
		}
	}
	return days
}
