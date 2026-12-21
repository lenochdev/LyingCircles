// Package roleset describes the content of a game: sides, groups and roles.
// The engine never interprets abilities, so a new set is pure data.
package roleset

import (
	"embed"
	"encoding/json"
	"fmt"
	"maps"
	"math"
	"net/url"
	"slices"
	"strings"

	"lyingcircles.com/internal/text"
)

type Side string

const (
	Good Side = "good"
	Evil Side = "evil"
)

func (s Side) Valid() bool { return s == Good || s == Evil }

type GroupKind string

const (
	GroupNormal GroupKind = ""
	// GroupTraveller holds roles for those who join a game that is running.
	GroupTraveller GroupKind = "traveller"
	// GroupGlobal holds roles that belong to nobody and change the rules for
	// everybody while they are in play, called global roles in role sets.
	GroupGlobal GroupKind = "global"
)

func (k GroupKind) Valid() bool {
	return k == GroupNormal || k == GroupTraveller || k == GroupGlobal
}

// PairRule says what applies when two particular roles meet in a game.
type PairRule struct {
	Roles [2]string `json:"roles"`
	Text  text.Text `json:"text"`
}

// NightStep is a step of the night order that belongs to no role, such as the
// evil side waking up together on the first night.
type NightStep struct {
	ID          string    `json:"id"`
	Name        text.Text `json:"name"`
	FirstNight  int       `json:"firstNight,omitempty"`
	OtherNights int       `json:"otherNights,omitempty"`
	FirstHint   text.Text `json:"firstHint,omitzero"`
	OtherHint   text.Text `json:"otherHint,omitzero"`
	MinPlayers  int       `json:"minPlayers,omitempty"`
}

type Set struct {
	ID   string    `json:"id"`
	Name text.Text `json:"name"`
	// Text is one sentence for the list of games.
	Text  text.Text `json:"text"`
	Intro text.Text `json:"intro"`
	// Author is who wrote the set, kept as information.
	Author string `json:"author,omitempty"`
	// SpecialRules are rules of the set beyond its roles, shown with them.
	SpecialRules []text.Text        `json:"specialRules,omitempty"`
	PairRules    []PairRule         `json:"pairRules,omitempty"`
	NightSteps   []NightStep        `json:"nightSteps,omitempty"`
	Words        Words              `json:"words"`
	Rules        *Rules             `json:"rules"`
	Sides        map[Side]text.Text `json:"sides"`
	Groups       []Group            `json:"groups"`
	// Setup maps a player count to the suggested number of roles per group.
	Setup map[int]map[string]int `json:"setup"`
	Roles []Role                 `json:"roles"`
	// Impairments are reminders that take the ability away from whoever they
	// lie on, such as poisoned or drunk, in the words of the reminders.
	Impairments []text.Text `json:"impairments,omitempty"`
}

// Modifiers of the app change the rules for everybody, switched on by the
// game masters or by a global role in play. Modifiers lists all there are.
const (
	// ByHand lets game masters change who has which role after the roles are
	// dealt at random.
	ByHand = "byHand"
	// HideRoles and HideSides keep from everybody their own role and side. The
	// game master tells them when it is time, and they note it on their token.
	HideRoles = "hideRoles"
	HideSides = "hideSides"
	// RepeatRoles lets the game masters give any role to more people than its
	// max allows.
	RepeatRoles = "repeatRoles"
)

var Modifiers = []string{ByHand, HideRoles, HideSides, RepeatRoles}

// Words are what things are called in the world of the set.
type Words struct {
	// Hall is where everybody meets, Rooms are for private talks, and Chamber
	// (a feminine noun in German) is where everybody is alone at night.
	Hall    text.Text   `json:"hall"`
	Rooms   []text.Text `json:"rooms"`
	Chamber text.Text   `json:"chamber"`
	// Alive and Dead are states, such as "shines" and "extinguished".
	Alive text.Text `json:"alive"`
	Dead  text.Text `json:"dead"`
	// Kill and Revive are what the leader does to somebody.
	Kill   text.Text `json:"kill"`
	Revive text.Text `json:"revive"`
	// Banish and Banished are what a vote does, such as "banish" and "banished".
	Banish   text.Text `json:"banish"`
	Banished text.Text `json:"banished"`
}

// Vote is how people decide whom to banish.
type Vote string

const (
	// Nominations are put to the vote one after another, with raised hands.
	Nominations Vote = "nominations"
	// Ballot means that everybody names somebody at the same time.
	Ballot Vote = "ballot"
)

// Rules are what differs between games of this kind. Leaders can change all
// but the vote.
type Rules struct {
	Vote Vote `json:"vote"`
	// GhostVote leaves one vote to those who are out of the game.
	GhostVote bool `json:"ghostVote"`
	// Reveal shows the role of those who are out of the game.
	Reveal bool `json:"reveal"`
	// Talks opens the rooms for private talks during the day.
	Talks bool `json:"talks"`
	// Travellers allows players to join a running game as travellers and be exiled.
	Travellers bool `json:"travellers,omitempty"`
	// Clockwise runs nominations with a clockwise clock locking seats one by one.
	Clockwise bool `json:"clockwise,omitempty"`
	// VoteSeconds is the time per seat in a clockwise vote, see
	// MinVoteSeconds.
	VoteSeconds float64 `json:"voteSeconds,omitempty"`
	// Bluffs lets everybody note which roles are not in play: the game
	// masters one list together, each player one of their own.
	Bluffs bool `json:"bluffs,omitempty"`
	// ShowNotes lets the game masters show a player their notes until the
	// morning, and ShowRoles show the role of a player to everybody. Both
	// can be switched on during the game as well.
	ShowNotes bool `json:"showNotes,omitempty"`
	ShowRoles bool `json:"showRoles,omitempty"`
	// NominateDead lets those who are out of the game be nominated.
	NominateDead bool `json:"nominateDead,omitempty"`
}

type Group struct {
	ID   string    `json:"id"`
	Name text.Text `json:"name"`
	Kind GroupKind `json:"kind,omitempty"`
	Side Side      `json:"side,omitempty"`
	// Den is the place where the whole group wakes up together, if it does.
	Den text.Text `json:"den,omitzero"`
}

type Role struct {
	ID      string    `json:"id"`
	Name    text.Text `json:"name"`
	Group   string    `json:"group"`
	Ability text.Text `json:"ability"`
	// Icon names the Lucide icon that stands for the role on its tokens. Image
	// holds pictures that its own set links instead, for good and for evil.
	Icon string `json:"icon,omitempty"`
	// Max is how many people can have the role, 1 by default.
	Max int `json:"max,omitempty"`
	// FirstNight and OtherNights are positions in the night order, 0 = sleeps.
	FirstNight  int `json:"firstNight,omitempty"`
	OtherNights int `json:"otherNights,omitempty"`
	// Hint is only meant for the leader.
	Hint               text.Text   `json:"hint,omitzero"`
	FirstNightReminder text.Text   `json:"firstNightReminder,omitzero"`
	OtherNightReminder text.Text   `json:"otherNightReminder,omitzero"`
	Reminders          []text.Text `json:"reminders,omitempty"`
	RemindersGlobal    []text.Text `json:"remindersGlobal,omitempty"`
	Image              []string    `json:"image,omitempty"`
	// Modifiers are those of the app that the role switches on while it is
	// in play as a global role, such as ByHand where the game master hands out
	// the roles.
	Modifiers []string `json:"modifiers,omitempty"`
	// SecretVotes keeps the votes secret while somebody who is alive has the
	// role, unless one of the Impairments of the set lies on them.
	SecretVotes bool `json:"secretVotes,omitempty"`
	// LeadersNominable lets the players nominate the game masters while the
	// role is in the set, whether anybody has it or not: nobody may learn that
	// from whether it is possible.
	LeadersNominable bool `json:"leadersNominable,omitempty"`

	// fromCatalog marks a role that the set names by its id only, to be taken
	// from the catalog of the server, see Parse.
	fromCatalog bool
}

const (
	maxRoles        = 200
	maxRooms        = 9
	maxWordLen      = 30
	maxRoleCopies   = 100
	maxSetupPlayers = 100
	maxIDLen        = 64
	maxImpairments  = 10
	maxSpecialRules = 20
	maxRuleLen      = 500
	maxIconLen      = 40
	// maxImages is how many pictures a role may link: for its own side, for the
	// other one, and a third that scripts sometimes bring along.
	maxImages  = 3
	maxLinkLen = 2000
)

// The time per seat in a clockwise vote goes from MinVoteSeconds to
// MaxVoteSeconds in steps of a fifth of a second. Sets that do not say have
// DefaultVoteSeconds.
const (
	MinVoteSeconds     = 0.4
	MaxVoteSeconds     = 3.0
	DefaultVoteSeconds = 2.0
	voteSecondsSteps   = 5 // per second
)

// ValidVoteSeconds reports whether a time per seat can be used, see
// MinVoteSeconds.
func ValidVoteSeconds(s float64) bool {
	const e = 1e-9
	steps := s * voteSecondsSteps
	return s >= MinVoteSeconds-e && s <= MaxVoteSeconds+e && math.Abs(steps-math.Round(steps)) < e
}

// NearestVoteSeconds is the time per seat that can be used closest to s, or
// DefaultVoteSeconds for none, so that sets written for other times still work.
func NearestVoteSeconds(s float64) float64 {
	if s <= 0 {
		return DefaultVoteSeconds
	}
	s = min(MaxVoteSeconds, max(MinVoteSeconds, s))
	return math.Round(s*voteSecondsSteps) / voteSecondsSteps
}

// Complete fills in what a set does not say. Sets used to be written for the
// observatory only, so its words and rules are the default.
func (s *Set) Complete() {
	w, def := &s.Words, sternwarte.Words
	for _, f := range []struct{ word, def *text.Text }{
		{&w.Hall, &def.Hall}, {&w.Chamber, &def.Chamber}, {&w.Alive, &def.Alive}, {&w.Dead, &def.Dead},
		{&w.Kill, &def.Kill}, {&w.Revive, &def.Revive}, {&w.Banish, &def.Banish}, {&w.Banished, &def.Banished},
	} {
		*f.word = f.word.Or(*f.def)
	}
	if w.Rooms == nil {
		w.Rooms = slices.Clone(def.Rooms)
	}
	if s.Rules == nil {
		r := *sternwarte.Rules
		s.Rules = &r
	}
	s.Rules.VoteSeconds = NearestVoteSeconds(s.Rules.VoteSeconds)
	if s.Setup == nil {
		s.Setup = map[int]map[string]int{}
	}
}

// Limit is how many people can have the role.
func (r *Role) Limit() int { return max(1, r.Max) }

// Players returns the smallest and largest group the set has a suggestion for.
func (s *Set) Players() (lo, hi int) {
	for n := range s.Setup {
		if lo == 0 || n < lo {
			lo = n
		}
		hi = max(hi, n)
	}
	return lo, hi
}

// Validate checks everything the engine and the UI rely on. Its errors are
// text.Error, because they tell game masters what is wrong with their set.
func (s *Set) Validate() error {
	if strings.TrimSpace(s.ID) == "" || len(s.ID) > maxIDLen || s.Name.IsZero() {
		return text.Err("server.roleset.needIdAndName")
	}
	if s.Sides[Good].IsZero() || s.Sides[Evil].IsZero() {
		return text.Err("server.roleset.needSides")
	}
	for side := range s.Sides {
		if !side.Valid() {
			return text.Err("server.roleset.needSides")
		}
	}
	if s.Rules == nil || s.Rules.Vote != Nominations && s.Rules.Vote != Ballot {
		return text.Err("server.roleset.voteRule")
	}
	if len(s.SpecialRules) > maxSpecialRules || slices.ContainsFunc(s.SpecialRules, func(t text.Text) bool {
		return t.IsZero() || t.Len() > maxRuleLen
	}) {
		return text.Err("server.roleset.specialRules").With("max", maxSpecialRules).With("length", maxRuleLen)
	}
	for _, n := range s.NightSteps {
		if strings.TrimSpace(n.ID) == "" || len(n.ID) > maxIDLen || n.Name.IsZero() || n.FirstNight < 0 || n.OtherNights < 0 || n.MinPlayers < 0 {
			return text.Err("server.roleset.nightStep").With("id", n.ID)
		}
	}
	w := s.Words
	if len(w.Rooms) > maxRooms {
		return text.Err("server.roleset.tooManyRooms").With("max", maxRooms)
	}
	for _, word := range append([]text.Text{w.Hall, w.Chamber, w.Alive, w.Dead, w.Kill, w.Revive, w.Banish, w.Banished}, w.Rooms...) {
		if word.IsZero() || word.Len() > maxWordLen {
			return text.Err("server.roleset.wordLength").With("max", maxWordLen)
		}
	}
	if len(s.Roles) == 0 || len(s.Roles) > maxRoles || len(s.Groups) > maxRoles {
		return text.Err("server.roleset.roleCount").With("max", maxRoles)
	}
	groups := map[string]GroupKind{}
	for _, g := range s.Groups {
		if strings.TrimSpace(g.ID) == "" || len(g.ID) > maxIDLen || g.Name.IsZero() || !g.Kind.Valid() {
			return text.Err("server.roleset.groupIncomplete").With("id", g.ID)
		}
		if g.Kind == GroupNormal && !g.Side.Valid() {
			return text.Err("server.roleset.groupIncomplete").With("id", g.ID)
		}
		if g.Kind != GroupNormal && g.Side != "" && !g.Side.Valid() {
			return text.Err("server.roleset.groupSide").With("id", g.ID)
		}
		if g.Den.Len() > maxWordLen {
			return text.Err("server.roleset.denTooLong").With("id", g.ID)
		}
		if _, dup := groups[g.ID]; dup {
			return text.Err("server.roleset.groupTwice").With("id", g.ID)
		}
		groups[g.ID] = g.Kind
	}
	roles, available := map[string]bool{}, map[string]int{}
	if len(s.Impairments) > maxImpairments || slices.ContainsFunc(s.Impairments, func(t text.Text) bool {
		return t.IsZero() || t.Len() > maxWordLen
	}) {
		return text.Err("server.roleset.impairments").With("max", maxImpairments)
	}
	for _, r := range s.Roles {
		if strings.TrimSpace(r.ID) == "" || len(r.ID) > maxIDLen || r.Name.IsZero() || r.Ability.IsZero() {
			return text.Err("server.roleset.roleIncomplete").With("id", r.ID)
		}
		if r.Max < 0 || r.Max > maxRoleCopies || r.FirstNight < 0 || r.OtherNights < 0 || !validIcon(r.Icon) {
			return text.Err("server.roleset.roleIncomplete").With("id", r.ID)
		}
		if len(r.Image) > maxImages || slices.ContainsFunc(r.Image, func(l string) bool { return !webLink(l) }) {
			return text.Err("server.roleset.badImage").With("id", r.ID).With("max", maxImages)
		}
		if slices.ContainsFunc(r.Modifiers, func(m string) bool { return !slices.Contains(Modifiers, m) }) {
			return text.Err("server.roleset.unknownModifier").With("id", r.ID)
		}
		if roles[r.ID] {
			return text.Err("server.roleset.roleTwice").With("id", r.ID)
		}
		if _, ok := groups[r.Group]; !ok {
			return text.Err("server.roleset.unknownGroup").With("id", r.ID).With("group", r.Group)
		}
		roles[r.ID] = true
		available[r.Group] += r.Limit()
	}
	for _, p := range s.PairRules {
		if !roles[p.Roles[0]] || !roles[p.Roles[1]] || p.Roles[0] == p.Roles[1] || p.Text.IsZero() || p.Text.Len() > maxRuleLen {
			return text.Err("server.roleset.pairRule").With("first", p.Roles[0]).With("second", p.Roles[1])
		}
	}
	for n, counts := range s.Setup {
		if n < 1 || n > maxSetupPlayers {
			return text.Err("server.roleset.badSplit").With("count", n)
		}
		sum := 0
		for id, c := range counts {
			kind, ok := groups[id]
			if !ok || kind != GroupNormal || c < 0 || c > available[id] {
				return text.Err("server.roleset.badSplit").With("count", n)
			}
			sum += c
		}
		if sum != n {
			return text.Err("server.roleset.splitSum").With("count", n).With("sum", sum)
		}
	}
	return nil
}

// catalogText returns where a set names a message of the catalog instead of
// giving a text of its own, or "" if nowhere. Only the server names messages,
// so sets that people load must not: their messages would read as if the server
// said them, and would not count towards the limits on length.
func (s *Set) catalogText() string {
	var found string
	see := func(at string, t text.Text) {
		if found == "" && t.Key != "" {
			found = at
		}
	}
	seeAll := func(at string, list []text.Text) {
		for i, t := range list {
			see(fmt.Sprintf("%s.%d", at, i), t)
		}
	}
	see("name", s.Name)
	see("text", s.Text)
	see("intro", s.Intro)
	seeAll("specialRules", s.SpecialRules)
	for i, p := range s.PairRules {
		see(fmt.Sprintf("pairRules.%d.text", i), p.Text)
	}
	for i, n := range s.NightSteps {
		at := fmt.Sprintf("nightSteps.%d.", i)
		see(at+"name", n.Name)
		see(at+"firstHint", n.FirstHint)
		see(at+"otherHint", n.OtherHint)
	}
	w := s.Words
	see("words.hall", w.Hall)
	seeAll("words.rooms", w.Rooms)
	see("words.chamber", w.Chamber)
	see("words.alive", w.Alive)
	see("words.dead", w.Dead)
	see("words.kill", w.Kill)
	see("words.revive", w.Revive)
	see("words.banish", w.Banish)
	see("words.banished", w.Banished)
	see("sides.good", s.Sides[Good])
	see("sides.evil", s.Sides[Evil])
	for i, g := range s.Groups {
		at := fmt.Sprintf("groups.%d.", i)
		see(at+"name", g.Name)
		see(at+"den", g.Den)
	}
	for i, r := range s.Roles {
		at := fmt.Sprintf("roles.%d.", i)
		see(at+"name", r.Name)
		see(at+"ability", r.Ability)
		see(at+"hint", r.Hint)
		see(at+"firstNightReminder", r.FirstNightReminder)
		see(at+"otherNightReminder", r.OtherNightReminder)
		seeAll(at+"reminders", r.Reminders)
		seeAll(at+"remindersGlobal", r.RemindersGlobal)
	}
	seeAll("impairments", s.Impairments)
	return found
}

// webLink tells whether a link leads to a page or picture on the web, such as
// https://example.org/logo.png. Tokens only show pictures from there.
func webLink(link string) bool {
	if len(link) > maxLinkLen || !strings.HasPrefix(link, "https://") && !strings.HasPrefix(link, "http://") {
		return false
	}
	u, err := url.Parse(link)
	return err == nil && u.Host != ""
}

// validIcon tells whether an icon is missing or looks like the name of one, such as
// "flask-round".
func validIcon(icon string) bool {
	if len(icon) > maxIconLen {
		return false
	}
	for _, c := range icon {
		if (c < 'a' || c > 'z') && (c < '0' || c > '9') && c != '-' {
			return false
		}
	}
	return true
}

func (s *Set) Group(id string) *Group {
	for i := range s.Groups {
		if s.Groups[i].ID == id {
			return &s.Groups[i]
		}
	}
	return nil
}

func (s *Set) Role(id string) *Role {
	for i := range s.Roles {
		if s.Roles[i].ID == id {
			return &s.Roles[i]
		}
	}
	return nil
}

// RoleKind returns the group kind of a role, or GroupNormal if unknown.
func (s *Set) RoleKind(id string) GroupKind {
	if r := s.Role(id); r != nil {
		if g := s.Group(r.Group); g != nil {
			return g.Kind
		}
	}
	return GroupNormal
}

// RoleSide returns the default side of a role, or empty for non-aligned groups.
func (s *Set) RoleSide(id string) Side {
	if r := s.Role(id); r != nil {
		if g := s.Group(r.Group); g != nil {
			return g.Side
		}
	}
	return ""
}

// IsTraveller reports whether id is a traveller role in this set.
func (s *Set) IsTraveller(id string) bool { return s.RoleKind(id) == GroupTraveller }

// IsGlobal reports whether id is a global role, one that belongs to nobody.
func (s *Set) IsGlobal(id string) bool { return s.RoleKind(id) == GroupGlobal }

// Clone returns a deep copy of the set so room-local additions do not affect
// other rooms or the built-in sets.
func (s *Set) Clone() *Set {
	c := *s
	c.Words.Rooms = slices.Clone(s.Words.Rooms)
	if s.Rules != nil {
		r := *s.Rules
		c.Rules = &r
	}
	c.Sides = maps.Clone(s.Sides)
	c.Groups = slices.Clone(s.Groups)
	c.SpecialRules = slices.Clone(s.SpecialRules)
	c.PairRules = slices.Clone(s.PairRules)
	c.NightSteps = slices.Clone(s.NightSteps)
	c.Impairments = slices.Clone(s.Impairments)
	if s.Setup != nil {
		c.Setup = make(map[int]map[string]int, len(s.Setup))
		for k, v := range s.Setup {
			c.Setup[k] = maps.Clone(v)
		}
	}
	c.Roles = make([]Role, len(s.Roles))
	for i, r := range s.Roles {
		r.Image = slices.Clone(r.Image)
		r.Reminders = slices.Clone(r.Reminders)
		r.RemindersGlobal = slices.Clone(r.RemindersGlobal)
		r.Modifiers = slices.Clone(r.Modifiers)
		c.Roles[i] = r
	}
	return &c
}

//go:embed *.json
var files embed.FS

var (
	sternwarte = load("sternwarte")
	builtin    = []*Set{sternwarte, load("vampire"), load("mafia")}
)

// Builtin returns the sets that ship with the server.
func Builtin() []*Set { return builtin }

func load(id string) *Set {
	b, err := files.ReadFile(id + ".json")
	if err != nil {
		panic(err)
	}
	var s Set
	if err := json.Unmarshal(b, &s); err != nil {
		panic("roleset " + id + ": " + err.Error())
	}
	if err := s.Validate(); err != nil {
		panic("roleset " + id + ": " + err.Error())
	}
	return &s
}
