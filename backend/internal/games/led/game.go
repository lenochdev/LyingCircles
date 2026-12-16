// Package led is the engine for games with a human leader, nights and days.
// It deals roles, keeps secrets and counts votes, but never interprets what a
// role can do. Everything specific to a game comes from its roleset.
// What a person may see is decided in view.go.
package led

import (
	"encoding/json"
	"math/rand/v2"
	"slices"
	"strconv"
	"strings"
	"time"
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
	maxPlayers     = 20
	maxMarkerLen   = 40
	maxMarkers     = 12
	maxMessageLen  = 1000
	maxMessages    = 400
	maxBluffs      = 10
	maxGhostVotes  = 5
	minVoteWeight  = -5
	maxVoteWeight  = 10
	maxVoteSeconds = 60
)

type Message struct {
	From  string `json:"from"` // person id
	Text  string `json:"text"`
	Phase Phase  `json:"phase"`
	Round int    `json:"round"`
}

// Marker is a storyteller reminder token placed on a player.
type Marker struct {
	Role string `json:"role,omitempty"`
	Text string `json:"text"`
}

type player struct {
	*table.Person
	role string
	// shown is the role the player believes to have; empty means role.
	shown string
	// side is the player's true alignment, independent of role.
	side roleset.Side
	// shownSide overrides the alignment the player believes to have.
	shownSide  roleset.Side
	traveller  bool
	exiled     bool
	alive      bool
	ghostVotes int // votes left once out of the game
	voteWeight int // weight of a raised hand in normal nominations (default 1)
	markers    []Marker
	messages   []Message
	// allies are those who were in the same den.
	allies []string
}

// fate is what everybody knew about a player when the night began.
type fate struct {
	alive      bool
	ghostVotes int
	exiled     bool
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
	bluffs          []string           // demon bluffs (role ids)
	fabled          []string           // active global storyteller roles (fabled / loric)
	executed        []string           // players executed today
	nominationsOpen bool
	nominations     []*nomination
	polls           []*poll
	visits          map[string][]string // space id -> person ids, today
	winner          roleset.Side
	now             func() time.Time
}

// Kind offers a roleset as a game of its own.
func Kind(set *roleset.Set) *table.Kind {
	lo, hi := set.Players()
	return &table.Kind{
		ID: set.ID, Engine: "led", Name: set.Name, Text: set.Text, Min: lo, Max: hi, Led: true,
		New: func(t *table.Table) table.Game {
			g := &Game{table: t, state: map[string]*player{}, visits: map[string][]string{}, now: time.Now}
			g.use(set)
			return g
		},
	}
}

func (g *Game) clock() time.Time {
	if g.now != nil {
		return g.now()
	}
	return time.Now()
}

// denPrefix + group id is where a group wakes up together.
const denPrefix = "den-"

// use switches to a roleset.
func (g *Game) use(set *roleset.Set) {
	g.set, g.rules = set, *set.Rules
	g.bluffs = nil
	g.fabled = g.defaultFabled(set)
	g.furnish()
	g.table.SetDefaultComm(g.DefaultComm())
	g.clearRoles()
}

// DefaultComm returns the game's default communication policy based on its rules.
func (g *Game) DefaultComm() table.Comm {
	c := table.Comm{
		PlayerChat:      table.ChatNone,
		PlayerChatWhen:  table.WhenNever,
		BlockChatInTalk: true,
		LeaderSeesChat:  true,
		LeaderChatWhen:  table.WhenAlways,
		PrivateTalk:     table.TalkOff,
		PrivateTalkWhen: table.WhenNever,
	}
	if g.rules.Talks {
		c.PlayerChat = table.ChatNeighbors
		c.PlayerChatWhen = table.WhenAlways
		c.PrivateTalk = table.TalkByInvite
		c.PrivateTalkWhen = table.WhenFree
	}
	return c
}

// CommState reports what the current game phase allows.
func (g *Game) CommState() table.CommState {
	if !g.running() {
		return table.CommState{Day: true, Free: true}
	}
	day := g.phase == Day
	return table.CommState{
		Day:  day,
		Free: day && !g.nominationsOpen && !g.voting(),
	}
}

func (g *Game) defaultFabled(set *roleset.Set) []string {
	var out []string
	for _, r := range set.Roles {
		if set.IsFabled(r.ID) {
			out = append(out, r.ID)
		}
	}
	return out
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
		g.state[p.ID] = &player{Person: p, alive: true, voteWeight: 1}
	}
	return g.state[p.ID]
}

func (g *Game) running() bool { return g.phase != None }

// CanJoin allows players to join a running game as travellers when enabled.
func (g *Game) CanJoin() bool {
	return g.rules.Travellers && g.running() && len(g.players()) < maxPlayers
}

// Joined initializes a player who joined a running game as a traveller.
func (g *Game) Joined(person *table.Person) {
	p := g.of(person)
	p.traveller = true
	p.alive = true
	p.exiled = false
	p.ghostVotes = 0
	p.voteWeight = 1
	p.side = roleset.Good
	if g.phase == Night {
		g.table.Put(person, table.ChamberPrefix+person.ID)
		if g.dusk == nil {
			g.dusk = map[string]fate{}
		}
		g.dusk[person.ID] = fate{alive: true}
	}
}

// --- setup ---

func (g *Game) clearRoles() {
	for _, p := range g.state {
		p.role, p.shown, p.side, p.shownSide, p.traveller = "", "", "", "", false
	}
}

// Demoted takes the roles back, because a former leader has seen them.
func (g *Game) Demoted() { g.clearRoles() }

func (g *Game) setRoleset(raw json.RawMessage, lang string) error {
	if g.table.Stage() != table.Lobby {
		return table.ErrPhase
	}
	s, err := roleset.Parse(raw, lang)
	if err != nil {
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
	if r.VoteSeconds < 0 || r.VoteSeconds > maxVoteSeconds {
		return table.Error("Die Abstimmungszeit muss zwischen 0 und 60 Sekunden liegen.")
	}
	vote := g.rules.Vote
	g.rules = *r
	g.rules.Vote = vote
	g.furnish()
	g.table.SetDefaultComm(g.DefaultComm())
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
		r := g.set.Role(id)
		if r == nil || g.set.IsFabled(id) || count[id] > r.Limit() {
			return table.Error("Die Rollenauswahl ist ungültig.")
		}
	}
	rand.Shuffle(len(roles), func(i, j int) { roles[i], roles[j] = roles[j], roles[i] })
	for i, p := range players {
		id := roles[i]
		p.role, p.shown, p.shownSide = id, "", ""
		p.traveller = g.set.IsTraveller(id)
		if side := g.set.RoleSide(id); side.Valid() {
			p.side = side
		} else {
			p.side = roleset.Good
		}
	}
	return nil
}

func (g *Game) assign(target, role, shown string, side, shownSide roleset.Side) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if g.set.Role(role) == nil {
		if g.rules.Travellers || g.set.BotC {
			next, r, err := g.set.WithCatalogRole(role, roleset.GroupTraveller)
			if err != nil {
				return table.Error("Diese Rolle gibt es nicht.")
			}
			g.set, role = next, r.ID
		} else {
			return table.Error("Diese Rolle gibt es nicht.")
		}
	}
	if g.set.IsFabled(role) {
		return table.Error("Fabelwesen werden nicht an Personen vergeben.")
	}
	if shown != "" && (g.set.Role(shown) == nil || g.set.IsFabled(shown)) {
		return table.Error("Diese Rolle gibt es nicht.")
	}
	if side != "" && !side.Valid() {
		return table.Error("Ungültige Gesinnung.")
	}
	if shownSide != "" && !shownSide.Valid() {
		return table.Error("Ungültige Gesinnung.")
	}
	if shown == role {
		shown = ""
	}
	p.role, p.shown = role, shown
	if g.set.IsTraveller(role) {
		p.traveller = true
	} else if g.table.Stage() == table.Lobby {
		p.traveller = false
	}
	switch {
	case side.Valid():
		p.side = side
	case g.set.RoleSide(role).Valid():
		p.side = g.set.RoleSide(role)
	case !p.side.Valid():
		p.side = roleset.Good
	}
	p.shownSide = shownSide
	return nil
}

func (g *Game) setSide(target string, side, shownSide roleset.Side) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if !side.Valid() {
		return table.Error("Ungültige Gesinnung.")
	}
	if shownSide != "" && !shownSide.Valid() {
		return table.Error("Ungültige Gesinnung.")
	}
	p.side = side
	p.shownSide = shownSide
	return nil
}

func (g *Game) setBluffs(roles []string) error {
	if len(roles) > maxBluffs {
		return table.Error("Zu viele Bluffs.")
	}
	out := make([]string, 0, len(roles))
	for _, id := range roles {
		if g.set.Role(id) == nil || g.set.IsFabled(id) {
			return table.Error("Diese Rolle gibt es nicht.")
		}
		if !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	g.bluffs = out
	return nil
}

func (g *Game) addFabled(role string) error {
	next, r, err := g.set.WithCatalogRole(role, roleset.GroupFabled)
	if err != nil {
		return table.Error(err.Error())
	}
	g.set = next
	if !slices.Contains(g.fabled, r.ID) {
		g.fabled = append(g.fabled, r.ID)
	}
	return nil
}

func (g *Game) removeFabled(role string) error {
	i := slices.Index(g.fabled, role)
	if i < 0 {
		i = slices.Index(g.fabled, roleset.NormalizeID(role))
	}
	if i < 0 {
		return table.Error("Dieses Fabelwesen ist nicht aktiv.")
	}
	g.fabled = slices.Delete(g.fabled, i, i+1)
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
		p.alive, p.exiled, p.ghostVotes, p.voteWeight = true, false, 0, 1
		p.markers, p.messages, p.allies = nil, nil, nil
		if !p.side.Valid() {
			if s := g.set.RoleSide(p.role); s.Valid() {
				p.side = s
			} else {
				p.side = roleset.Good
			}
		}
	}
	g.round, g.winner = 1, ""
	g.resetDay()
	g.toNight()
	return nil
}

func (g *Game) Reset() {
	g.phase, g.round, g.winner = None, 0, ""
	g.state = map[string]*player{}
	g.bluffs = nil
	g.fabled = g.defaultFabled(g.set)
	g.resetDay()
}

// --- running the game ---

func (g *Game) resetDay() {
	g.nominations, g.nominationsOpen, g.polls, g.executed = nil, false, nil, nil
	g.visits = map[string][]string{}
}

func (g *Game) toNight() {
	g.phase, g.nominationsOpen = Night, false
	g.table.Gather()
	// Whatever the leaders change at night becomes public in the morning.
	g.dusk = map[string]fate{}
	for _, p := range g.players() {
		g.table.Put(p.Person, table.ChamberPrefix+p.ID)
		g.dusk[p.ID] = fate{alive: p.alive, ghostVotes: p.ghostVotes, exiled: p.exiled}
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
		if p.alive && p.role != "" && g.set.Role(p.role).Group == group {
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
	if alive {
		p.exiled = false
	} else if g.rules.GhostVote {
		p.ghostVotes = 1
	}
	return nil
}

func (g *Game) setGhostVotes(target string, count int) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if !g.running() {
		return table.ErrPhase
	}
	if count < 0 || count > maxGhostVotes {
		return table.Error("Geisterstimmen müssen zwischen 0 und 5 liegen.")
	}
	p.ghostVotes = count
	return nil
}

func (g *Game) setVoteWeight(target string, weight int) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if weight < minVoteWeight || weight > maxVoteWeight {
		return table.Error("Ungültiges Stimmgewicht.")
	}
	p.voteWeight = weight
	return nil
}

func (g *Game) removeTraveller(target string) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if !g.running() {
		return table.ErrPhase
	}
	if !p.traveller {
		return table.Error("Nur Reisende können die laufende Partie verlassen.")
	}
	if g.voting() {
		return errVoteOpen
	}
	if err := g.table.RemovePlayer(target); err != nil {
		return err
	}
	delete(g.state, target)
	delete(g.dusk, target)
	return nil
}

func (g *Game) addMarker(target, role, text string) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	text = strings.TrimSpace(text)
	if text == "" || utf8.RuneCountInString(text) > maxMarkerLen {
		return table.Error("Marker dürfen 1 bis 40 Zeichen lang sein.")
	}
	if role != "" && g.set.Role(role) == nil {
		return table.Error("Diese Rolle gibt es nicht.")
	}
	if len(p.markers) >= maxMarkers {
		return table.Error("Mehr Marker passen hier nicht hin.")
	}
	p.markers = append(p.markers, Marker{Role: role, Text: text})
	return nil
}

func (g *Game) removeMarker(target, role, text string) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	i := slices.IndexFunc(p.markers, func(m Marker) bool {
		return m.Role == role && m.Text == text
	})
	if i < 0 && role == "" {
		i = slices.IndexFunc(p.markers, func(m Marker) bool {
			return m.Text == text
		})
	}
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
		v.open, v.running, v.nextTick = false, false, time.Time{}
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
	if strings.HasPrefix(space, table.TalkPrefix) {
		return nil // governed by table.Comm.PrivateTalkWhen
	}
	switch {
	case g.phase == Night || strings.HasPrefix(space, table.ChamberPrefix):
		return table.Error("Nachts bleiben alle für sich.")
	case g.nominationsOpen || g.voting():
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
	if !g.table.Leads(from) && !g.table.CanLeaderChat() {
		return table.Error("Du kannst der Spielleitung gerade nicht schreiben.")
	}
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
