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
	"lyingcircles.com/internal/text"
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
	maxBluffs      = 20
	maxGhostVotes  = 5
	minVoteWeight  = -5
	maxVoteWeight  = 10
	maxPollOptions = 20
	maxPollTextLen = 200
)

// denPrefix + group id is where a group wakes up together.
const denPrefix = "den-"

// Modifiers change how a game is set up, and everybody sees which are on.
// byHand lets game masters change the roles dealt at random before the start,
// deciding who gets which; without it, chance alone decides. A Fabled in play
// can switch modifiers on as well, see roleset.Role.Modifiers.
const byHand = roleset.ByHand

// hasModifier tells whether a modifier is on, by itself or by a Fabled.
func (g *Game) hasModifier(id string) bool {
	return slices.Contains(g.activeModifiers(g.fabled), id)
}

// activeModifiers are all that are on with these Fabled in play, in the order
// they came: those switched on by themselves, then those of the Fabled.
func (g *Game) activeModifiers(fabled []string) []string {
	out := slices.Clone(g.modifiers)
	var byFabled []string
	for _, id := range fabled {
		if r := g.set.Role(id); r != nil {
			byFabled = append(byFabled, r.Modifiers...)
		}
	}
	for _, id := range byFabled {
		if !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	return out
}

type Message struct {
	From  string `json:"from"` // person id
	Text  string `json:"text"`
	Phase Phase  `json:"phase"`
	Round int    `json:"round"`
	// At is when it was written, in milliseconds since 1970. After
	// table.MessageLife it disappears.
	At int64 `json:"at"`
}

// Marker is a storyteller reminder token placed on a player or globally on the table.
// Private markers are only visible to leaders; public markers are visible to everyone.
type Marker struct {
	Role   string `json:"role,omitempty"`
	Text   string `json:"text"`
	Public bool   `json:"public,omitempty"`
	// Votes is how the hand of whoever has the marker counts while it lies
	// there, such as 3 or -1. It is worked out when their seat is counted,
	// so that a game master can still change it during the vote. Several
	// markers multiply.
	Votes *int `json:"votes,omitempty"`
}

// VotePolicy lets the storyteller adjust global voting mechanics without
// hardcoding role names (e.g. Organ Grinder, Voudon, Bishop).
type VotePolicy struct {
	Blind           bool `json:"blind,omitempty"`
	FreeDeadVotes   bool `json:"freeDeadVotes,omitempty"`
	AliveCannotVote bool `json:"aliveCannotVote,omitempty"`
	MinVotes        int  `json:"minVotes,omitempty"`
}

type player struct {
	*table.Person
	role string
	// given is the role originally handed out to the player at start (or on first traveller assign).
	given string
	// own and ownSide are what the player privately notes as their own role & alignment.
	own     string
	ownSide roleset.Side
	// bluffs are the roles the player notes as not in play, for nobody else.
	bluffs []string
	// handed is whether the roles were handed out to the player, even if hidden.
	// sideGiven is whether that included the alignment. dealt counts how often
	// they were, as game masters can hand them out again before the start.
	handed    bool
	sideGiven bool
	dealt     int
	// side is the player's true alignment, independent of role.
	side roleset.Side
	// hideRole and hideSide keep the player's own role and side from them,
	// as the house rules say when the roles are handed out.
	hideRole bool
	hideSide bool
	// revealed makes the player's role publicly visible to everyone (Vizier, Banshee).
	revealed bool
	// killed marks a player killed in the night whom the game masters have not
	// shown dead yet: only they see it, until they do, see setAlive.
	killed bool
	// grimoire gives the player a temporary Grimoire snapshot (Spy, Widow); cleared at dawn.
	grimoire  bool
	traveller bool
	exiled    bool
	alive     bool
	// ghostVotes are vote tokens remaining (dead players by default, or alive Beggar).
	ghostVotes int
	// voteWeight is the weight of a raised hand in normal nominations (default 1).
	voteWeight int
	// freeVote lets a player vote without needing/spending a vote token and bypasses AliveCannotVote.
	freeVote bool
	// needsVoteToken requires even an alive player to have and spend a vote token (Beggar).
	needsVoteToken bool
	markers        []Marker
	messages       []Message
	// allies are those who were in the same den.
	allies []string
}

// fate is what everybody knew about a player when the night began.
type fate struct {
	alive      bool
	ghostVotes int
	exiled     bool
	revealed   bool
	traveller  bool
	role       string
	given      string
	markers    []Marker // the public ones
}

// common is what everybody knew about the whole table when the night began.
type common struct {
	fabled      []string
	votePolicy  VotePolicy
	talksLocked bool
}

// The chat with the leaders fades like the other chats, and empty seats can
// have roles.
var (
	_ table.Messenger  = (*Game)(nil)
	_ table.SeatKeeper = (*Game)(nil)
)

type Game struct {
	table.Base
	table     *table.Table
	baseSet   *roleset.Set
	set       *roleset.Set
	rules     roleset.Rules
	phase     Phase
	round     int
	state     map[string]*player // person id -> player, see players
	dusk      map[string]fate    // public state during the night, see toNight
	duskTable common             // the same for the whole table
	bluffs    []string           // demon / minion bluffs (role ids)
	// choice is what the game masters pick for the next deal, before they
	// deal it, so that the other game master and the spectators see it too.
	choice            []string
	fabled            []string          // active global storyteller roles (fabled / loric)
	votePolicy        VotePolicy        // global voting overrides
	talksLocked       bool              // Matron: blocks side rooms & free private talks
	candidateOverride *string           // Judge / Legion / Scapegoat block override
	executed          []string          // players executed today
	left              map[string]string // person id -> name of those who left the game
	nominations       []*nomination
	polls             []*poll
	// earlier are the nominations and polls of the days before, for the
	// game masters to look back on.
	earlier      []*nomination
	earlierPolls []*poll
	visits       map[string][]string // space id -> person ids, today
	winner       roleset.Side
	// unveiling is set after the end until every role has been uncovered,
	// one after another, as unveiled says. Only then is the winner known.
	unveiling bool
	unveiled  map[string]bool
	// aftermath is set while the last game is still on view in the lobby.
	aftermath bool
	// modifiers are on, see setModifier. changedByHand is whether a game
	// master has changed a role by hand since the roles were last dealt.
	modifiers     []string
	changedByHand bool
	// shown are the rolesets that those who do not see everything get, by
	// the roles added to the script that they see, see Content. They were
	// made of shownFrom.
	shown     map[string]*roleset.Set
	shownFrom *roleset.Set
	now       func() time.Time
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

// use switches to a roleset.
func (g *Game) use(set *roleset.Set) {
	g.baseSet, g.set, g.rules = set, set, *set.Rules
	g.choice = nil
	g.rules.VoteSeconds = roleset.NearestVoteSeconds(g.rules.VoteSeconds)
	g.bluffs = nil
	g.fabled = g.defaultFabled(set)
	g.votePolicy = VotePolicy{}
	g.talksLocked = false
	g.candidateOverride = nil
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
		// Usually everybody sees who talks with whom; at night only who may.
		ShowTalks: true,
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
		Free: day && !g.voting() && !g.talksLocked,
		// From a nomination until the game masters have decided on it, and
		// during any other vote, nobody begins a private talk.
		NoTalks: day && g.busy() != nil,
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
	spaces := []table.Space{{ID: table.Hall, Name: g.set.Words.Hall}}
	if g.rules.Talks {
		for i, name := range g.set.Words.Rooms {
			spaces = append(spaces, table.Space{ID: "room-" + strconv.Itoa(i+1), Name: name})
		}
	}
	for _, group := range g.set.Groups {
		if !group.Den.IsZero() {
			spaces = append(spaces, table.Space{ID: denPrefix + group.ID, Name: group.Den, Hidden: true})
		}
	}
	g.table.SetSpaces(spaces...)
}

// Content is the roleset as the viewer may know it. Whoever sees everything
// gets all of it. Everybody else gets the roles of the script, of those added
// to it during the game only the ones they see in play, and none of the texts
// meant for the game masters.
func (g *Game) Content(viewer *table.Person) any {
	if g.knowsAll(viewer) {
		return g.set
	}
	return g.shownTo(viewer)
}

// shownTo is the roleset for somebody who does not see everything, see
// Content. Those who see the same roles in play get the same set, so that it
// is not sent again while nothing changes for them.
func (g *Game) shownTo(viewer *table.Person) *roleset.Set {
	known := g.known(viewer)
	var extra []string
	for _, r := range g.set.Roles {
		if g.baseSet.Role(r.ID) == nil && slices.Contains(known, r.ID) {
			extra = append(extra, r.ID)
		}
	}
	if g.shownFrom != g.set {
		g.shown, g.shownFrom = map[string]*roleset.Set{}, g.set
	}
	key := strings.Join(extra, " ")
	if s := g.shown[key]; s != nil {
		return s
	}
	s := g.set.Clone()
	s.Roles = slices.DeleteFunc(s.Roles, func(r roleset.Role) bool {
		return g.baseSet.Role(r.ID) == nil && !slices.Contains(extra, r.ID)
	})
	hidden := func(id string) bool { return g.set.Role(id) != nil && s.Role(id) == nil }
	s.Jinxes = slices.DeleteFunc(s.Jinxes, func(j roleset.Jinx) bool { return hidden(j.Roles[0]) || hidden(j.Roles[1]) })
	s.Groups = slices.DeleteFunc(s.Groups, func(group roleset.Group) bool {
		return g.baseSet.Group(group.ID) == nil && !slices.ContainsFunc(s.Roles, func(r roleset.Role) bool { return r.Group == group.ID })
	})
	for i := range s.Roles {
		r := &s.Roles[i]
		r.Hint, r.FirstNightReminder, r.OtherNightReminder = text.Text{}, text.Text{}, text.Text{}
	}
	for i := range s.NightInfo {
		s.NightInfo[i].FirstHint, s.NightInfo[i].OtherHint = text.Text{}, text.Text{}
	}
	g.shown[key] = s
	return s
}

// known are the roles that somebody sees in play in their view of the game.
func (g *Game) known(viewer *table.Person) []string {
	v := g.view(viewer)
	ids := append(slices.Clone(v.Fabled), v.Bluffs...)
	ids = append(ids, v.Role)
	var markers []Marker
	for _, p := range v.Players {
		ids = append(ids, p.Role)
		markers = append(markers, p.Markers...)
	}
	if v.Grimoire != nil {
		ids = append(ids, v.Grimoire.Bluffs...)
		for _, p := range v.Grimoire.Players {
			ids = append(ids, p.Role)
			markers = append(markers, p.Markers...)
		}
	}
	for _, m := range markers {
		ids = append(ids, m.Role)
	}
	return ids
}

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
	return g.rules.Travellers && g.running() && !g.voting() && len(g.players()) < maxPlayers
}

// SeatPassed hands the role of a seat in the lobby to the next person on it, see
// table.SeatKeeper.
func (g *Game) SeatPassed(from, to *table.Person) {
	p := g.state[from.ID]
	delete(g.state, from.ID)
	if p != nil {
		p.Person = to
		g.state[to.ID] = p
	}
}

// Joined initializes a player who joined a running game as a traveller.
func (g *Game) Joined(person *table.Person) {
	p := &player{
		Person:     person,
		traveller:  true,
		alive:      true,
		voteWeight: 1,
		side:       roleset.Good,
	}
	g.state[person.ID] = p
	if g.phase == Night {
		if g.dusk == nil {
			g.dusk = map[string]fate{}
		}
		// Keep traveller hidden until dawn so assigning a non-traveller newcomer
		// cannot leak their role during the night.
		g.dusk[person.ID] = fate{alive: true}
	}
}

// --- setup ---

func (g *Game) clearRoles() {
	for _, p := range g.state {
		p.markers = nil
		p.role, p.given, p.own, p.side, p.ownSide = "", "", "", "", ""
		p.hideRole, p.hideSide, p.traveller = false, false, false
		p.handed, p.sideGiven = false, false
	}
	g.changedByHand = false
}

// Demoted takes the roles back, because a former leader has seen them.
func (g *Game) Demoted() {
	if g.aftermath {
		return // everybody knows them by now
	}
	g.clearRoles()
	g.bluffs = nil
}

func (g *Game) setRoleset(raw json.RawMessage) error {
	if g.table.Stage() != table.Lobby {
		return table.ErrPhase
	}
	s, err := roleset.Parse(raw)
	if err != nil {
		return setError(err)
	}
	g.use(s)
	return nil
}

// setError is what game masters learn about a set or role that cannot be used.
func setError(err error) error {
	if table.IsRuleError(err) {
		return err
	}
	return text.Err("server.led.badSet")
}

// setRules changes the house rules before the game. During it only those can
// change that are about what the game masters may do, and the time per seat.
func (g *Game) setRules(r *roleset.Rules) error {
	if r == nil {
		return table.ErrCommand
	}
	if r.VoteSeconds != 0 && !roleset.ValidVoteSeconds(r.VoteSeconds) {
		return errVoteSeconds
	}
	switch g.table.Stage() {
	case table.Lobby:
	case table.Running:
		now := g.rules
		now.ShowNotes, now.ShowRoles, now.VoteSeconds = r.ShowNotes, r.ShowRoles, r.VoteSeconds
		if now != *r {
			return table.ErrPhase
		}
	default:
		return table.ErrPhase
	}
	vote, talks := g.rules.Vote, g.rules.Talks
	g.rules = *r
	g.rules.VoteSeconds = roleset.NearestVoteSeconds(r.VoteSeconds)
	g.rules.Vote = vote
	if g.rules.Talks != talks {
		g.furnish()
		g.table.SetDefaultComm(g.DefaultComm())
	}
	return nil
}

// maxChoice is how many roles can be picked for a deal at most, travellers
// and doubles of a script included.
const maxChoice = 2 * table.MaxPeople

// chooseRoles keeps the roles the game masters pick for the next deal, also
// while the last game is still on view. Each can be picked as often as the
// set allows.
func (g *Game) chooseRoles(roles []string) error {
	if g.table.Stage() != table.Lobby {
		return table.ErrPhase
	}
	if len(roles) > maxChoice {
		return text.Err("server.led.badRoleChoice")
	}
	allowDup := g.set.BotC || slices.Contains(g.fabled, "pope")
	count := map[string]int{}
	for _, id := range roles {
		count[id]++
		r := g.set.Role(id)
		if r == nil || g.set.IsFabled(id) || (!allowDup && count[id] > r.Limit()) {
			return text.Err("server.led.badRoleChoice")
		}
	}
	g.choice = slices.Clone(roles)
	slices.Sort(g.choice)
	return nil
}

// deal gives the roles to the players at random, one each. Roles handed out
// before are taken back, as they are no longer what anybody has.
func (g *Game) deal(roles []string) error {
	if g.table.Stage() != table.Lobby {
		return table.ErrPhase
	}
	players := g.players()
	if len(roles) == 0 || len(roles) != len(players) {
		return text.Err("server.led.rolesPerPlayer")
	}
	roles = slices.Clone(roles)
	allowDup := g.set.BotC || slices.Contains(g.fabled, "pope")
	count := map[string]int{}
	for _, id := range roles {
		count[id]++
		r := g.set.Role(id)
		if r == nil || g.set.IsFabled(id) || (!allowDup && count[id] > r.Limit()) {
			return text.Err("server.led.badRoleChoice")
		}
	}
	rand.Shuffle(len(roles), func(i, j int) { roles[i], roles[j] = roles[j], roles[i] })
	for i, p := range players {
		id := roles[i]
		p.role = id
		p.hideRole, p.hideSide = false, false
		p.handed, p.sideGiven, p.given, p.own, p.ownSide = false, false, "", "", ""
		p.traveller = g.set.IsTraveller(id)
		if side := g.set.RoleSide(id); side.Valid() {
			p.side = side
		} else {
			p.side = roleset.Good
		}
	}
	g.changedByHand = false
	return nil
}

// mayChangeByHand is asked before a game master changes who has which role
// or side before the start. The roles are always dealt at random first, and
// only the modifier for it, which everybody sees, allows changing them.
func (g *Game) mayChangeByHand(p *player) error {
	if p.role == "" {
		return text.Err("server.led.dealFirst")
	}
	if !g.hasModifier(byHand) {
		return text.Err("server.led.byHandOff")
	}
	return nil
}

// setModifier switches a modifier on or off before the start. Roles changed
// by hand keep byHand on until they are dealt again, so that nobody believes
// chance decided.
func (g *Game) setModifier(id string, on bool) error {
	if g.table.Stage() != table.Lobby {
		return table.ErrPhase
	}
	if !slices.Contains(roleset.Modifiers, id) {
		return table.ErrCommand
	}
	i := slices.Index(g.modifiers, id)
	switch {
	case on && i < 0:
		g.modifiers = append(g.modifiers, id)
	case !on && i >= 0:
		if id == byHand && g.changedByHand {
			return text.Err("server.led.changedByHand")
		}
		g.modifiers = slices.Delete(g.modifiers, i, i+1)
	}
	return nil
}

func (g *Game) assign(target, role string, side roleset.Side) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if g.table.Stage() == table.Ended {
		return table.ErrPhase
	}
	// Keeping their role or side from somebody changes nothing about who has which,
	// nor does marking up the last game while it is still on view.
	changes := g.table.Stage() == table.Lobby && !g.aftermath && (role != p.role || side.Valid() && side != p.side)
	if changes {
		if err := g.mayChangeByHand(p); err != nil {
			return err
		}
	}
	nextSet := g.set
	if nextSet.Role(role) == nil {
		if g.rules.Travellers || nextSet.BotC {
			next, r, err := nextSet.WithCatalogRole(role, roleset.GroupTraveller)
			if err != nil {
				return setError(err)
			}
			nextSet, role = next, r.ID
		} else {
			return text.Err("server.led.noRole")
		}
	}
	if nextSet.IsFabled(role) {
		return text.Err("server.led.fabledNotDealt")
	}
	if side != "" && !side.Valid() {
		return text.Err("server.led.badAlignment")
	}
	g.set = nextSet
	p.role = role
	if g.table.Stage() == table.Lobby {
		p.traveller = g.set.IsTraveller(role)
	}
	switch {
	case side.Valid():
		p.side = side
	case g.set.RoleSide(role).Valid():
		p.side = g.set.RoleSide(role)
	case !p.side.Valid():
		p.side = roleset.Good
	}
	// If a player joined mid-game (e.g. Traveller) and had no role handed out yet,
	// hand out their initial role once now.
	if g.running() && !p.handed {
		g.handOut(p)
	}
	g.changedByHand = g.changedByHand || changes
	return nil
}

// handOut gives a player their role and alignment, unless modifiers keep them
// from everybody. What changes afterwards stays with the game masters.
func (g *Game) handOut(p *player) {
	p.hideRole, p.hideSide = g.hasModifier(roleset.HideRoles), g.hasModifier(roleset.HideSides)
	p.handed, p.sideGiven = true, !p.hideSide
	p.dealt++
	if !p.hideRole {
		p.given = p.role
		p.own = p.given
	} else {
		p.given, p.own = "", ""
	}
	if !p.hideSide {
		p.ownSide = g.sideOf(p)
	} else {
		p.ownSide = ""
	}
}

// setOwnRole lets a player privately note a different role (and optionally alignment)
// for themselves during a running game without notifying anybody else.
func (g *Game) setOwnRole(p *player, role string, side roleset.Side) error {
	if !g.running() {
		return table.ErrPhase
	}
	if role == "" {
		p.own, p.ownSide = "", ""
		return nil
	}
	// Only roles the player knows of, which says nothing about the others.
	if g.shownTo(p.Person).Role(role) == nil || g.set.IsFabled(role) {
		return text.Err("server.led.noRole")
	}
	if side != "" && !side.Valid() {
		return text.Err("server.led.badAlignment")
	}
	p.own = role
	if side.Valid() {
		p.ownSide = side
	} else {
		p.ownSide = g.set.RoleSide(role)
	}
	return nil
}

func (g *Game) setSide(target string, side roleset.Side) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if g.table.Stage() == table.Ended {
		return table.ErrPhase
	}
	if !side.Valid() {
		return text.Err("server.led.badAlignment")
	}
	changes := g.table.Stage() == table.Lobby && !g.aftermath && side != p.side
	if changes {
		if err := g.mayChangeByHand(p); err != nil {
			return err
		}
	}
	p.side = side
	g.changedByHand = g.changedByHand || changes
	return nil
}

// setBluffs notes the roles that are not in play, the same for all the game
// masters.
func (g *Game) setBluffs(roles []string) error {
	if g.table.Stage() == table.Ended {
		return table.ErrPhase
	}
	out, err := g.bluffList(g.set, roles)
	if err != nil {
		return err
	}
	g.bluffs = out
	return nil
}

// setOwnBluffs notes for a player alone the roles they take for not in play,
// such as those the game masters told them.
func (g *Game) setOwnBluffs(p *player, roles []string) error {
	if !g.running() {
		return table.ErrPhase
	}
	// Only roles the player knows of, which says nothing about the others.
	out, err := g.bluffList(g.shownTo(p.Person), roles)
	if err != nil {
		return err
	}
	p.bluffs = out
	return nil
}

// bluffList checks a list of bluffs against the house rules and a set, and
// leaves out what is in it twice.
func (g *Game) bluffList(set *roleset.Set, roles []string) ([]string, error) {
	if !g.rules.Bluffs {
		return nil, text.Err("server.led.bluffsOff")
	}
	if len(roles) > maxBluffs {
		return nil, text.Err("server.led.tooManyBluffs")
	}
	out := make([]string, 0, len(roles))
	for _, id := range roles {
		if set.Role(id) == nil || g.set.IsFabled(id) {
			return nil, text.Err("server.led.noRole")
		}
		if !slices.Contains(out, id) {
			out = append(out, id)
		}
	}
	return out, nil
}

func (g *Game) addFabled(role string) error {
	if g.table.Stage() == table.Ended {
		return table.ErrPhase
	}
	next, r, err := g.set.WithCatalogRole(role, roleset.GroupFabled)
	if err != nil {
		return setError(err)
	}
	g.set = next
	if !slices.Contains(g.fabled, r.ID) {
		g.fabled = append(g.fabled, r.ID)
	}
	return nil
}

func (g *Game) removeFabled(role string) error {
	if g.table.Stage() == table.Ended {
		return table.ErrPhase
	}
	i := slices.Index(g.fabled, role)
	if i < 0 {
		i = slices.Index(g.fabled, roleset.NormalizeID(role))
	}
	if i < 0 {
		return text.Err("server.led.fabledInactive")
	}
	// Roles changed by hand keep that modifier on, see setModifier.
	byHandBefore := g.hasModifier(byHand)
	g.fabled = slices.Delete(g.fabled, i, i+1)
	if byHandBefore && g.changedByHand && !g.hasModifier(byHand) {
		g.modifiers = append(g.modifiers, byHand)
	}
	return nil
}

// errHouseRule refuses what the house rules do not let the game masters do.
var errHouseRule = text.Err("server.led.notInHouseRules")

func (g *Game) setGrimoire(target string, on bool) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if !g.running() {
		return table.ErrPhase
	}
	if on && !g.rules.ShowNotes {
		return errHouseRule
	}
	p.grimoire = on
	return nil
}

func (g *Game) setRevealed(target string, on bool) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if on && !g.rules.ShowRoles {
		return errHouseRule
	}
	p.revealed = on
	return nil
}

// setTraveller makes a player a traveller or no longer, such as somebody who
// comes back as one.
func (g *Game) setTraveller(target string, on bool) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if g.table.Stage() == table.Ended {
		return table.ErrPhase
	}
	p.traveller = on
	if p.traveller && g.running() && p.role != "" && !p.hideRole {
		p.given = p.role
	}
	if g.phase == Night && !p.traveller && !p.handed {
		f := g.dusk[p.ID]
		f.traveller = false
		g.dusk[p.ID] = f
	}
	return nil
}

func (g *Game) setPlayerVote(target string, freeVote, needsToken *bool) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if !g.running() {
		return table.ErrPhase
	}
	if freeVote != nil {
		p.freeVote = *freeVote
	}
	if needsToken != nil {
		p.needsVoteToken = *needsToken
	}
	return nil
}

func (g *Game) setTalksLocked(locked bool) error {
	if !g.running() {
		return table.ErrPhase
	}
	g.talksLocked = locked
	if locked && g.phase == Day {
		g.table.GatherBesideLeaders()
	}
	return nil
}

// withRoles checks that everybody at the table has a role, before the roles are
// handed out or the game starts.
func (g *Game) withRoles() ([]*player, error) {
	players := g.players()
	if len(players) == 0 {
		return nil, text.Err("server.led.nobodyHere")
	}
	if len(players) > maxPlayers {
		return nil, text.Err("server.led.tooManyPlayers").With("max", maxPlayers)
	}
	for _, p := range players {
		if p.role == "" {
			return nil, text.Err("server.led.rolesMissing")
		}
		if !p.side.Valid() {
			if s := g.set.RoleSide(p.role); s.Valid() {
				p.side = s
			} else {
				p.side = roleset.Good
			}
		}
	}
	return players, nil
}

// handOutAll hands the roles out, which has to happen before the game starts,
// so that everybody can read up on their own. Done again, it hands out what is
// set now.
func (g *Game) handOutAll() error {
	if g.table.Stage() != table.Lobby {
		return table.ErrPhase
	}
	players, err := g.withRoles()
	if err != nil {
		return err
	}
	for _, p := range players {
		g.handOut(p)
	}
	return nil
}

// Start begins the game, once everybody has been handed their role.
func (g *Game) Start() error {
	if g.aftermath {
		return errResetFirst
	}
	players, err := g.withRoles()
	if err != nil {
		return err
	}
	for _, p := range players {
		if !p.handed {
			return text.Err("server.led.handOutFirst")
		}
	}
	// The reminders put before the start stay, they are part of the setup.
	active := make(map[string]*player, len(players))
	for _, p := range players {
		active[p.ID] = p
		p.alive, p.exiled, p.ghostVotes, p.voteWeight = true, false, 0, 1
		p.revealed, p.grimoire, p.killed = false, false, false
		p.freeVote, p.needsVoteToken = false, false
		p.messages, p.allies, p.bluffs = nil, nil, nil
	}
	g.state = active
	g.votePolicy = VotePolicy{}
	g.talksLocked = false
	g.candidateOverride = nil
	g.round, g.winner = 1, ""
	g.resetDay()
	g.earlier, g.earlierPolls, g.left = nil, nil, nil
	g.toNight()
	return nil
}

// Reset keeps the last game on view in the lobby, roles and all, as at its end,
// until the game masters clear it or deal again, see clear. Only the start of
// a new game needs that.
func (g *Game) Reset() {
	if g.round == 0 {
		g.clear()
		return
	}
	g.aftermath = true
	g.phase = None
	g.unveiling, g.unveiled = false, nil
}

// errResetFirst refuses what needs the last game cleared first.
var errResetFirst = text.Err("server.led.resetFirst")

// clear takes the last game away, for the next one.
func (g *Game) clear() {
	g.aftermath = false
	// The tokens and reminders players put go with it.
	g.table.ClearNotes()
	g.phase, g.round, g.winner = None, 0, ""
	g.unveiling, g.unveiled = false, nil
	g.state = map[string]*player{}
	g.changedByHand = false
	// The Fabled in play stay for the next game, and the modifiers they bring.
	fabled := g.fabled
	if g.baseSet != nil {
		g.set = g.baseSet
	}
	g.fabled = nil
	for _, id := range fabled {
		if !g.set.IsFabled(id) {
			next, r, err := g.set.WithCatalogRole(id, roleset.GroupFabled)
			if err != nil {
				continue
			}
			g.set, id = next, r.ID
		}
		g.fabled = append(g.fabled, id)
	}
	g.bluffs = nil
	g.votePolicy = VotePolicy{}
	g.talksLocked = false
	g.candidateOverride = nil
	g.resetDay()
	g.earlier, g.earlierPolls, g.left = nil, nil, nil
}

// --- running the game ---

func (g *Game) resetDay() {
	g.earlier = append(g.earlier, g.nominations...)
	g.earlierPolls = append(g.earlierPolls, g.polls...)
	g.nominations, g.polls, g.executed = nil, nil, nil
	g.candidateOverride = nil
	g.visits = map[string][]string{}
}

func (g *Game) toNight() {
	g.phase = Night
	// Whatever the leaders change at night becomes public in the morning.
	g.dusk = map[string]fate{}
	g.duskTable = common{
		fabled: slices.Clone(g.fabled), votePolicy: g.votePolicy, talksLocked: g.talksLocked,
	}
	for _, p := range g.players() {
		// Everybody spends the night together in the hall, out of side rooms
		// and talks. Who is woken, nobody sees; whoever does not speak mutes.
		g.table.Put(p.Person, table.Hall)
		g.dusk[p.ID] = fate{
			alive: p.alive, ghostVotes: p.ghostVotes, exiled: p.exiled,
			revealed: p.revealed, traveller: p.traveller, role: p.role, given: p.given,
			markers: publicMarkers(p.markers),
		}
	}
	// The players are there already, so the gong only asks game masters who
	// are still away.
	g.table.Gather()
	g.table.Freeze()
}

// wake brings a group together in its den, along with the leader who does it.
func (g *Game) wake(leader *table.Person, group string) error {
	if g.phase != Night {
		return table.ErrPhase
	}
	if s := g.set.Group(group); s == nil || s.Den.IsZero() {
		return text.Err("server.led.groupNotTogether")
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

// sleep sends everybody in a den back to the hall.
func (g *Game) sleep(group string) error {
	if g.phase != Night {
		return table.ErrPhase
	}
	for _, p := range g.table.Everybody() {
		if p.Space == denPrefix+group {
			g.table.Put(p, table.Hall)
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
	if err := g.busy(); err != nil {
		return err
	}
	if g.phase == Night {
		// Automatically revoke temporary night Grimoire access at dawn.
		for _, p := range g.state {
			p.grimoire = false
		}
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
	// Shown dead or back to life, the mark of the night has done its part.
	p.killed = false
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

// setKilled marks a living player killed, as in the night, without anybody
// but the game masters seeing it; they show it with setAlive when they like,
// such as in the morning. With on false the mark goes again.
func (g *Game) setKilled(target string, on bool) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if !g.running() {
		return table.ErrPhase
	}
	p.killed = on && p.alive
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
		return text.Err("server.led.ghostVotes").With("max", maxGhostVotes)
	}
	p.ghostVotes = count
	return nil
}

func (g *Game) setVoteWeight(target string, weight int) error {
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if !g.running() {
		return table.ErrPhase
	}
	if weight < minVoteWeight || weight > maxVoteWeight {
		return text.Err("server.led.badVoteWeight")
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
		return text.Err("server.led.onlyTravellersLeave")
	}
	return g.drop(target)
}

// RemoveSeat lets a free seat go during the game with what belongs to it, as
// a traveller who leaves does, see table.SeatRemover.
func (g *Game) RemoveSeat(seat *table.Person) error {
	if g.player(seat.ID) == nil {
		return table.ErrPerson
	}
	if !g.running() {
		return table.ErrPhase
	}
	return g.drop(seat.ID)
}

// drop takes a player out of the game and the room, with their seat. Their
// name stays for what they did.
func (g *Game) drop(target string) error {
	if g.voting() {
		return errVoteOpen
	}
	name := g.table.Person(target).Name
	if err := g.table.RemovePlayer(target); err != nil {
		return err
	}
	if g.left == nil {
		g.left = map[string]string{}
	}
	g.left[target] = name
	if g.candidateOverride != nil && *g.candidateOverride == target {
		g.candidateOverride = nil
	}
	delete(g.state, target)
	delete(g.dusk, target)
	for _, o := range g.state {
		o.allies = slices.DeleteFunc(o.allies, func(id string) bool { return id == target })
	}
	return nil
}

// addMarker puts a reminder on a player or on the table, also before the
// start, as in a grimoire that is set up: who is the Drunk, for example.
func (g *Game) addMarker(target, role, label string, public bool, votes *int) error {
	if g.table.Stage() == table.Ended {
		return table.ErrPhase
	}
	label = strings.TrimSpace(label)
	if label == "" || utf8.RuneCountInString(label) > maxMarkerLen {
		return text.Err("server.led.markerLength").With("max", maxMarkerLen)
	}
	if role != "" && g.set.Role(role) == nil {
		return text.Err("server.led.noRole")
	}
	if votes != nil && (*votes < minVoteWeight || *votes > maxVoteWeight) {
		return text.Err("server.led.badVoteWeight")
	}
	m := Marker{Role: role, Text: label, Public: public, Votes: votes}
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if len(p.markers) >= maxMarkers {
		return text.Err("server.led.markersFull")
	}
	p.markers = append(p.markers, m)
	return nil
}

func (g *Game) removeMarker(target, role, label string) error {
	label = strings.TrimSpace(label)
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	list := &p.markers
	i := slices.IndexFunc(*list, func(m Marker) bool {
		return m.Role == role && m.Text == label
	})
	if i < 0 && role == "" {
		i = slices.IndexFunc(*list, func(m Marker) bool {
			return m.Text == label
		})
	}
	if i < 0 {
		return text.Err("server.led.noMarker")
	}
	*list = slices.Delete(*list, i, i+1)
	return nil
}

func (g *Game) end(winner roleset.Side) error {
	if !g.running() {
		return table.ErrPhase
	}
	if !winner.Valid() {
		return text.Err("server.led.needWinner")
	}
	if v := g.vote(); v != nil {
		v.open, v.running, v.nextTick = false, false, time.Time{}
	}
	if g.poll() != nil {
		g.cancelVote() // an uncounted vote stays secret
	}
	for _, p := range g.state {
		p.grimoire = false
	}
	g.phase, g.winner = None, winner
	// The game masters uncover the roles first, and tell what happened.
	g.unveiling, g.unveiled = true, map[string]bool{}
	g.finishUnveiling()
	g.table.End()
	return nil
}

// over reports whether the game is over and everything is known, after the
// roles have been uncovered.
func (g *Game) over() bool {
	return g.table.Stage() == table.Ended && !g.unveiling || g.aftermath
}

// unveil uncovers the role of a player after the end, or with no target all
// roles at once. Once all are uncovered, everybody learns who has won.
func (g *Game) unveil(target string) error {
	if g.table.Stage() != table.Ended || !g.unveiling {
		return table.ErrPhase
	}
	if target == "" {
		for _, p := range g.players() {
			g.unveiled[p.ID] = true
		}
	} else {
		p := g.player(target)
		if p == nil || p.role == "" {
			return table.ErrPerson
		}
		g.unveiled[p.ID] = true
	}
	g.finishUnveiling()
	return nil
}

// finishUnveiling ends the unveiling once no role is left covered. Seats
// without a role have nothing to uncover.
func (g *Game) finishUnveiling() {
	if !slices.ContainsFunc(g.players(), func(p *player) bool { return p.role != "" && !g.unveiled[p.ID] }) {
		g.unveiling, g.unveiled = false, nil
	}
}

// --- spaces ---

func (g *Game) CanEnter(p *table.Person, space string) error {
	if strings.HasPrefix(space, table.TalkPrefix) {
		// Asked only for talks among players: those with a leader are always
		// possible, also at night.
		if g.phase == Night && !g.table.Leads(p) {
			return text.Err("server.led.nightAlone")
		}
		return nil // governed by table.Comm.PrivateTalkWhen
	}
	switch {
	case g.phase == Night || strings.HasPrefix(space, table.ChamberPrefix):
		return text.Err("server.led.nightAlone")
	case space != table.Hall && g.voting():
		// Whoever has been called back can always come.
		return text.Err("server.led.voteTogether")
	case g.talksLocked && space != table.Hall:
		return text.Err("server.led.sideRoomsClosed")
	}
	return nil
}

// Moved remembers who was where during the day, for the leaders.
func (g *Game) Moved(p *table.Person) {
	if g.phase == Day && strings.HasPrefix(p.Space, "room-") && !g.table.Leads(p) && !slices.Contains(g.visits[p.Space], p.ID) {
		g.visits[p.Space] = append(g.visits[p.Space], p.ID)
	}
}

// Sees keeps secret at night who is awake or talks with a leader.
func (g *Game) Sees(_, _ *table.Person) bool { return g.phase != Night }

// --- messages ---

// whisper adds to the private thread between one player and the leaders.
func (g *Game) whisper(p *player, from *table.Person, body string) error {
	if !g.table.Leads(from) && !g.table.CanLeaderChat() {
		return text.Err("server.table.leaderChatClosed")
	}
	body = strings.TrimSpace(body)
	if body == "" || utf8.RuneCountInString(body) > maxMessageLen {
		return text.Err("server.table.messageLength").With("max", maxMessageLen)
	}
	if len(p.messages) >= maxMessages {
		p.messages = slices.Delete(p.messages, 0, 1)
	}
	p.messages = append(p.messages, Message{
		From: from.ID, Text: body, Phase: g.phase, Round: g.round, At: time.Now().UnixMilli(),
	})
	return nil
}

// OldestMessage is when the oldest message with the leaders was written, see
// table.Messenger.
func (g *Game) OldestMessage() int64 {
	var oldest int64
	for _, p := range g.state {
		if len(p.messages) > 0 && (oldest == 0 || p.messages[0].At < oldest) {
			oldest = p.messages[0].At
		}
	}
	return oldest
}

// DropMessages forgets the messages with the leaders written at or before
// the time, see table.Messenger.
func (g *Game) DropMessages(before int64) {
	for _, p := range g.state {
		p.messages = slices.DeleteFunc(p.messages, func(m Message) bool { return m.At <= before })
	}
}
