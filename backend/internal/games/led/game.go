// Package led is the engine for games with a human leader, nights and days.
// It deals roles, keeps secrets and counts votes, but never interprets what a
// role can do. Everything specific to a game comes from its roleset.
// What a person may see is decided in view.go.
package led

import (
	"math/rand/v2"
	"slices"
	"strconv"
	"strings"
	"unicode/utf8"

	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
)

type Phase string

const (
	// None is the phase before the game has started and after it has ended.
	None  Phase = ""
	Night Phase = "night"
	Day   Phase = "day"
)

const (
	maxPlayers    = 20
	maxMarkerLen  = 40
	maxMarkers    = 12
	maxMessageLen = 1000
	maxMessages   = 400
)

type Message struct {
	From  string `json:"from"` // person id
	Text  string `json:"text"`
	Phase Phase  `json:"phase"`
	Round int    `json:"round"`
}

type player struct {
	*table.Person
	role string
	// shown is the role the player believes to have; empty means role.
	shown      string
	alive      bool
	ghostVotes int // votes left once out of the game
	markers    []string
	messages   []Message
	// allies are those who were in the same den.
	allies []string
}

// fate is what everybody knew about a player when the night began.
type fate struct {
	alive      bool
	ghostVotes int
}

type Game struct {
	table.Base
	table           *table.Table
	set             *roleset.Set
	rules           roleset.Rules
	phase           Phase
	round           int
	state           map[string]*player // person id -> player, see players
	dusk            map[string]fate    // public state during the night, see toNight
	nominationsOpen bool
	nominations     []*nomination
	polls           []*poll
	visits          map[string][]string // space id -> person ids, today
	winner          roleset.Side
}

// Kind offers a roleset as a game of its own.
func Kind(set *roleset.Set) *table.Kind {
	lo, hi := set.Players()
	return &table.Kind{
		ID: set.ID, Engine: "led", Name: set.Name, Text: set.Text, Min: lo, Max: hi, Led: true,
		New: func(t *table.Table) table.Game {
			g := &Game{table: t, state: map[string]*player{}, visits: map[string][]string{}}
			g.use(set)
			return g
		},
	}
}

// denPrefix + group id is where a group wakes up together.
const denPrefix = "den-"

// use switches to a roleset.
func (g *Game) use(set *roleset.Set) {
	g.set, g.rules = set, *set.Rules
	g.furnish()
	g.clearRoles()
}

// furnish creates the spaces as the roleset and the rules want them.
func (g *Game) furnish() {
	spaces := []table.Space{{ID: table.Hall, Name: g.set.Words.Hall, Open: true}}
	if g.rules.Talks {
		for i, name := range g.set.Words.Rooms {
			spaces = append(spaces, table.Space{ID: "room-" + strconv.Itoa(i+1), Name: name})
		}
	}
	for _, group := range g.set.Groups {
		if group.Den != "" {
			spaces = append(spaces, table.Space{ID: denPrefix + group.ID, Name: group.Den, Hidden: true})
		}
	}
	g.table.SetSpaces(spaces...)
}

func (g *Game) Content() any { return g.set }

func (g *Game) players() []*player {
	var out []*player
	for _, p := range g.table.Players() {
		out = append(out, g.of(p))
	}
	return out
}

func (g *Game) player(id string) *player {
	if p := g.table.Player(id); p != nil {
		return g.of(p)
	}
	return nil
}

func (g *Game) of(p *table.Person) *player {
	if g.state[p.ID] == nil {
		g.state[p.ID] = &player{Person: p, alive: true}
	}
	return g.state[p.ID]
}

func (g *Game) running() bool { return g.phase != None }

// --- setup ---

func (g *Game) clearRoles() {
	for _, p := range g.state {
		p.role, p.shown = "", ""
	}
}

// Demoted takes the roles back, because a former leader has seen them.
func (g *Game) Demoted() { g.clearRoles() }

func (g *Game) setRoleset(s *roleset.Set) error {
	if g.table.Stage() != table.Lobby {
		return table.ErrPhase
	}
	if s == nil {
		return table.Error("Es fehlt ein Rollenset.")
	}
	s.Complete()
	if err := s.Validate(); err != nil {
		return table.Error(err.Error())
	}
	g.use(s)
	return nil
}

// setRules changes everything but the way to vote.
func (g *Game) setRules(r *roleset.Rules) error {
	if g.table.Stage() != table.Lobby {
		return table.ErrPhase
	}
	if r == nil {
		return table.ErrCommand
	}
	vote := g.rules.Vote
	g.rules = *r
	g.rules.Vote = vote
	g.furnish()
	return nil
}

// deal hands out the given roles at random, one per player.
func (g *Game) deal(roles []string) error {
	if g.table.Stage() != table.Lobby {
		return table.ErrPhase
	}
	players := g.players()
	if len(roles) == 0 || len(roles) != len(players) {
		return table.Error("Es müssen genau so viele Rollen wie Mitspielende gewählt sein.")
	}
	roles = slices.Clone(roles)
	count := map[string]int{}
	for _, id := range roles {
		count[id]++
		if r := g.set.Role(id); r == nil || count[id] > r.Limit() {
			return table.Error("Die Rollenauswahl ist ungültig.")
		}
	}
	rand.Shuffle(len(roles), func(i, j int) { roles[i], roles[j] = roles[j], roles[i] })
	for i, p := range players {
		p.role, p.shown = roles[i], ""
	}
	return nil
}

func (g *Game) assign(target, role, shown string) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if g.set.Role(role) == nil || (shown != "" && g.set.Role(shown) == nil) {
		return table.Error("Diese Rolle gibt es nicht.")
	}
	if shown == role {
		shown = ""
	}
	p.role, p.shown = role, shown
	return nil
}

func (g *Game) Start() error {
	players := g.players()
	if len(players) == 0 {
		return table.Error("Es ist noch niemand da.")
	}
	if len(players) > maxPlayers {
		return table.Error("Mehr als 20 Mitspielende passen nicht in den Kreis.")
	}
	for _, p := range players {
		if p.role == "" {
			return table.Error("Es haben noch nicht alle eine Rolle.")
		}
	}
	for _, p := range players {
		p.alive, p.ghostVotes, p.markers, p.messages, p.allies = true, 0, nil, nil, nil
	}
	g.round, g.winner = 1, ""
	g.resetDay()
	g.toNight()
	return nil
}

func (g *Game) Reset() {
	g.phase, g.round, g.winner = None, 0, ""
	g.state = map[string]*player{}
	g.resetDay()
}

// --- running the game ---

func (g *Game) resetDay() {
	g.nominations, g.nominationsOpen, g.polls = nil, false, nil
	g.visits = map[string][]string{}
}

func (g *Game) toNight() {
	g.phase, g.nominationsOpen = Night, false
	g.table.Gather()
	// Whatever the leaders change at night becomes public in the morning.
	g.dusk = map[string]fate{}
	for _, p := range g.players() {
		g.table.Put(p.Person, table.ChamberPrefix+p.ID)
		g.dusk[p.ID] = fate{alive: p.alive, ghostVotes: p.ghostVotes}
	}
	g.table.Freeze()
}

// wake brings a group together in its den, along with the leader who does it.
func (g *Game) wake(leader *table.Person, group string) error {
	if g.phase != Night {
		return table.ErrPhase
	}
	if s := g.set.Group(group); s == nil || s.Den == "" {
		return table.Error("Diese Gruppe wacht nicht gemeinsam auf.")
	}
	var awake []*player
	for _, p := range g.players() {
		if p.alive && g.set.Role(p.role).Group == group {
			awake = append(awake, p)
		}
	}
	for _, p := range awake {
		g.table.Put(p.Person, denPrefix+group)
		for _, o := range awake {
			if o != p && !slices.Contains(p.allies, o.ID) {
				p.allies = append(p.allies, o.ID)
			}
		}
	}
	g.table.Put(leader, denPrefix+group)
	return nil
}

// sleep sends everybody in a den back to where they were.
func (g *Game) sleep(group string) error {
	if g.phase != Night {
		return table.ErrPhase
	}
	for _, p := range g.table.Everybody() {
		if p.Space != denPrefix+group {
			continue
		}
		if g.table.Leads(p) {
			g.table.Put(p, table.Hall)
		} else {
			g.table.Put(p, table.ChamberPrefix+p.ID)
		}
	}
	return nil
}

// nextPhase ends the given phase. If it is already over, another leader was
// faster, and ending the next one as well would skip it.
func (g *Game) nextPhase(from Phase) error {
	if !g.running() {
		return table.ErrPhase
	}
	if from != g.phase {
		return nil
	}
	if g.voting() {
		return errVoteOpen
	}
	if g.phase == Night {
		g.resetDay()
		g.phase = Day
		g.table.Unfreeze()
		g.table.Gather()
	} else {
		g.round++
		g.toNight()
	}
	return nil
}

func (g *Game) setAlive(target string, alive bool) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if !g.running() {
		return table.ErrPhase
	}
	if p.alive == alive {
		return nil
	}
	p.alive, p.ghostVotes = alive, 0
	if !alive && g.rules.GhostVote {
		p.ghostVotes = 1
	}
	return nil
}

func (g *Game) addMarker(target, text string) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	text = strings.TrimSpace(text)
	if text == "" || utf8.RuneCountInString(text) > maxMarkerLen {
		return table.Error("Marker dürfen 1 bis 40 Zeichen lang sein.")
	}
	if len(p.markers) >= maxMarkers {
		return table.Error("Mehr Marker passen hier nicht hin.")
	}
	p.markers = append(p.markers, text)
	return nil
}

func (g *Game) removeMarker(target, text string) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	i := slices.Index(p.markers, text)
	if i < 0 {
		return table.Error("Diesen Marker gibt es nicht.")
	}
	p.markers = slices.Delete(p.markers, i, i+1)
	return nil
}

func (g *Game) end(winner roleset.Side) error {
	if !g.running() {
		return table.ErrPhase
	}
	if !winner.Valid() {
		return table.Error("Es muss eine Seite gewinnen.")
	}
	if v := g.vote(); v != nil {
		v.open = false
	}
	if g.poll() != nil {
		g.cancelVote() // an uncounted vote stays secret
	}
	g.phase, g.winner, g.nominationsOpen = None, winner, false
	g.table.End()
	return nil
}

// --- spaces ---

func (g *Game) CanEnter(_ *table.Person, space string) error {
	switch {
	case g.phase == Night || strings.HasPrefix(space, table.ChamberPrefix):
		return table.Error("Nachts bleiben alle für sich.")
	case g.nominationsOpen || g.poll() != nil:
		return table.Error("Während der Abstimmung bleiben alle zusammen.")
	}
	return nil
}

// Moved remembers who was where during the day, for the leaders.
func (g *Game) Moved(p *table.Person) {
	if g.phase == Day && p.Space != table.Hall && !g.table.Leads(p) && !slices.Contains(g.visits[p.Space], p.ID) {
		g.visits[p.Space] = append(g.visits[p.Space], p.ID)
	}
}

// Sees keeps secret at night who is awake or visited by a leader.
func (g *Game) Sees(_, _ *table.Person) bool { return g.phase != Night }

// --- messages ---

// whisper adds to the private thread between one player and the leaders.
func (g *Game) whisper(p *player, from *table.Person, text string) error {
	text = strings.TrimSpace(text)
	if text == "" || utf8.RuneCountInString(text) > maxMessageLen {
		return table.Error("Nachrichten dürfen 1 bis 1000 Zeichen lang sein.")
	}
	if len(p.messages) >= maxMessages {
		p.messages = slices.Delete(p.messages, 0, 1)
	}
	p.messages = append(p.messages, Message{From: from.ID, Text: text, Phase: g.phase, Round: g.round})
	return nil
}
