// Package table is what all games have in common: the people in a room, who
// hosts it, where they sit and the spaces they talk in. It is a plain state
// machine without I/O or locks, so callers have to serialise access.
package table

import (
	"encoding/json"
	"errors"
	"math/rand/v2"
	"slices"
	"strings"
	"unicode/utf8"

	"lyingcircles.com/internal/text"
)

type Stage string

const (
	Lobby   Stage = "lobby"
	Running Stage = "running"
	Ended   Stage = "ended"
)

const (
	MaxPeople = 22
	MaxHosts  = 2

	// startSeats is how many seats a new room has for those who join.
	startSeats = 8
	maxNameLen = 24
)

// Error is a rule violation whose text can be shown to the person.
type Error = text.Error

// IsRuleError reports whether err is safe and useful to show to a person.
func IsRuleError(err error) bool {
	var e Error
	return errors.As(err, &e)
}

// RuleText returns what to tell the person about err, if it is a rule error.
func RuleText(err error) (text.Text, bool) {
	var e Error
	if errors.As(err, &e) {
		return e.Text(), true
	}
	return text.Text{}, false
}

var (
	ErrLeaderOnly = text.Err("server.table.leaderOnly")
	ErrHostOnly   = text.Err("server.table.hostOnly")
	ErrPlayerOnly = text.Err("server.table.playerOnly")
	ErrPhase      = text.Err("server.table.notNow")
	ErrPerson     = text.Err("server.table.noPerson")
	ErrRunning    = text.Err("server.table.running")
	ErrFull       = text.Err("server.table.full")
	ErrName       = text.Err("server.table.name").With("max", maxNameLen)
	ErrNameTaken  = text.Err("server.table.nameTaken")
	ErrCommand    = text.Err("server.table.unknownCommand")
	ErrCharacter  = text.Err("server.table.noCharacter")
)

// Characters are the pictures people show of themselves when their camera is off
// and at night. They say nothing about the role. The frontend has the same list in
// room/characters.ts, and a picture for each in public/characters.
var Characters = []string{
	"analyst", "deceiver", "detective", "infiltrator", "informant",
	"mastermind", "protector", "saboteur", "trickster", "witness",
}

// Person is somebody in the room. Games identify people by ID.
type Person struct {
	ID, Name string
	// Host is set for those who run the room. In a led game they lead it and
	// know everything. In all others they play along like everybody else.
	Host bool
	// Space is where the person is. Use Put to change it.
	Space string
	// Character is one of Characters, picked at random when the person came.
	Character string
}

type Table struct {
	kinds  []*Kind
	kind   *Kind
	game   Game
	stage  Stage
	people []*Person // in the order they came
	// seats has the same people in the order they sit, and nil for empty seats.
	// Leaders keep theirs for games in which they play along, see around.
	seats []*Person
	// sameView shows the circle to everybody in the same way. Otherwise it is
	// turned so that people see themselves at the bottom.
	sameView    bool
	spaces      []*space // never empty, people gather in the first one
	frozen      *frozen
	online      func(id string) bool
	comm        Comm
	chats       map[[2]string][]ChatMessage
	talkInvites []TalkInvite
	talks       []*privateTalk
}

// New opens a room with its first host and picks the first kind of game.
func New(kinds []*Kind, hostID, hostName string, online func(id string) bool) (*Table, error) {
	name, err := cleanName(hostName)
	if err != nil {
		return nil, err
	}
	p := &Person{ID: hostID, Name: name, Host: true}
	t := &Table{kinds: kinds, stage: Lobby, seats: make([]*Person, 1+startSeats), online: online}
	p.Character = t.freeCharacter()
	t.people = []*Person{p}
	t.seats[0] = p
	return t, t.pick(kinds[0].ID)
}

// freeCharacter picks a character nobody in the room has, or any once all are taken.
func (t *Table) freeCharacter() string {
	free := slices.DeleteFunc(slices.Clone(Characters), func(c string) bool {
		return slices.ContainsFunc(t.people, func(p *Person) bool { return p.Character == c })
	})
	if len(free) == 0 {
		free = Characters
	}
	return free[rand.IntN(len(free))]
}

func (t *Table) setCharacter(p *Person, character string) error {
	if !slices.Contains(Characters, character) {
		return ErrCharacter
	}
	p.Character = character
	return nil
}

func cleanName(s string) (string, error) {
	s = strings.Join(strings.Fields(s), " ")
	if n := utf8.RuneCountInString(s); n < 1 || n > maxNameLen {
		return "", ErrName
	}
	return s, nil
}

func (t *Table) Stage() Stage { return t.stage }

func (t *Table) Game() Game { return t.game }

// Joinable reports whether a new player may join the room right now.
func (t *Table) Joinable() bool {
	return t.stage == Lobby || t.stage == Running && t.game.CanJoin()
}

func (t *Table) Join(id, name string) error {
	name, err := cleanName(name)
	if err != nil {
		return err
	}
	if t.stage != Lobby && !(t.stage == Running && t.game.CanJoin()) {
		return ErrRunning
	}
	seat := slices.Index(t.seats, nil)
	if seat < 0 {
		if t.stage == Running && len(t.seats) < MaxPeople {
			t.seats = append(t.seats, nil)
			seat = len(t.seats) - 1
		} else {
			return ErrFull
		}
	}
	for _, p := range t.people {
		if strings.EqualFold(p.Name, name) {
			return ErrNameTaken
		}
	}
	p := &Person{ID: id, Name: name, Space: t.spaces[0].ID, Character: t.freeCharacter()}
	t.people = append(t.people, p)
	t.seats[seat] = p
	if t.stage == Running {
		if t.frozen != nil {
			t.frozen.seats = append(t.frozen.seats, p)
		}
		t.game.Joined(p)
	}
	return nil
}

// RemovePlayer removes a non-host player from the room, even during a running
// game (for example when a traveller leaves).
func (t *Table) RemovePlayer(id string) error {
	p := t.Person(id)
	if p == nil || p.Host {
		return ErrPerson
	}
	t.people = slices.DeleteFunc(t.people, func(o *Person) bool { return o == p })
	if i := slices.Index(t.seats, p); i >= 0 {
		t.seats[i] = nil
	}
	if t.frozen != nil {
		t.frozen.seats = slices.DeleteFunc(t.frozen.seats, func(o *Person) bool { return o == p })
	}
	t.cleanupPersonComm(p.ID)
	t.unlockEmpty()
	return nil
}

// Person returns nil if there is no such person.
func (t *Table) Person(id string) *Person { return find(t.people, id) }

// Everybody is in the room, whether they play or not.
func (t *Table) Everybody() []*Person { return slices.Clone(t.people) }

// Players are the people who play, in the order they sit.
func (t *Table) Players() []*Person {
	return slices.DeleteFunc(t.around(t.seats), func(p *Person) bool { return p == nil })
}

// around leaves out the seats of leaders, who do not sit in the circle.
func (t *Table) around(seats []*Person) []*Person {
	return slices.DeleteFunc(slices.Clone(seats), func(p *Person) bool { return p != nil && t.Leads(p) })
}

// Player returns nil if there is no such player.
func (t *Table) Player(id string) *Person { return find(t.Players(), id) }

// Leads reports whether a person leads the game and may know everything.
func (t *Table) Leads(p *Person) bool { return p.Host && t.kind.Led }

func find(people []*Person, id string) *Person {
	for _, p := range people {
		if p.ID == id {
			return p
		}
	}
	return nil
}

// Apply runs a command on behalf of a person. What the table does not know is
// up to the game.
func (t *Table) Apply(actorID string, raw json.RawMessage) error {
	actor := t.Person(actorID)
	if actor == nil {
		return ErrPerson
	}
	var c struct {
		Type   string `json:"type"`
		Target string `json:"target"`
		Other  string `json:"other"`
		Space  string `json:"space"`
		Game   string `json:"game"`
		Text   string `json:"text"`
		On     bool   `json:"on"`
		Seat   int    `json:"seat"`
		Count  int    `json:"count"`
		Comm   *Comm  `json:"comm"`
		// Character is the new one for setCharacter.
		Character string `json:"character"`
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return ErrCommand
	}
	var run func() error
	switch c.Type {
	case "setCharacter":
		return t.setCharacter(actor, c.Character)
	case "move":
		return t.Move(actor, c.Space, t.Leads(actor))
	case "lock":
		return t.lock(actor, c.Space, c.On)
	case "sendChat":
		return t.sendChat(actor, c.Target, c.Text)
	case "inviteTalk":
		return t.inviteTalk(actor, c.Target)
	case "acceptTalk":
		return t.acceptTalk(actor, c.Target)
	case "declineTalk":
		return t.declineTalk(actor, c.Target)
	case "leaveTalk":
		return t.leaveTalk(actor)
	case "setComm":
		run = func() error { return t.setComm(c.Comm) }
	case "sit":
		if c.Target == actor.ID {
			return t.sit(c.Target, c.Seat)
		}
		run = func() error { return t.sit(c.Target, c.Seat) }
	case "setSeats":
		run = func() error { return t.setSeats(c.Count) }
	case "setSameView":
		run = func() error { t.sameView = c.On; return nil }
	case "pick":
		run = func() error { return t.pick(c.Game) }
	case "kick":
		run = func() error { return t.kick(c.Target) }
	case "promote":
		run = func() error { return t.promote(c.Target) }
	case "demote":
		run = func() error { return t.demote(c.Target) }
	case "swapSeats":
		run = func() error { return t.swapSeats(c.Target, c.Other) }
	case "start":
		run = t.start
	case "reset":
		run = t.reset
	case "skip":
		run = func() error { return t.skip(c.Target) }
	default:
		return t.game.Apply(actor, raw)
	}
	if !actor.Host {
		if t.kind.Led {
			return ErrLeaderOnly
		}
		return ErrHostOnly
	}
	return run()
}

// --- lobby ---

func (t *Table) pick(id string) error {
	if t.stage != Lobby {
		return ErrPhase
	}
	i := slices.IndexFunc(t.kinds, func(k *Kind) bool { return k.ID == id })
	if i < 0 {
		return text.Err("server.table.noGame")
	}
	t.kind = t.kinds[i]
	t.game = t.kind.New(t)
	t.comm = t.game.DefaultComm()
	t.clearCommState(true)
	t.Gather()
	return nil
}

func (t *Table) kick(target string) error {
	if t.stage != Lobby {
		return ErrPhase
	}
	p := t.Person(target)
	if p == nil || p.Host {
		return ErrPerson
	}
	t.people = slices.DeleteFunc(t.people, func(o *Person) bool { return o == p })
	t.seats[slices.Index(t.seats, p)] = nil
	t.cleanupPersonComm(p.ID)
	t.unlockEmpty()
	return nil
}

// promote makes somebody another host. This only works in the lobby, because a
// leader gets to know every secret of a running game.
func (t *Table) promote(target string) error {
	if t.stage != Lobby {
		return ErrPhase
	}
	p := t.Person(target)
	if p == nil || p.Host {
		return ErrPerson
	}
	if t.hosts() >= MaxHosts {
		return text.Err("server.table.tooManyLeaders")
	}
	seats := len(t.around(t.seats))
	p.Host = true
	t.resize(seats)
	return nil
}

func (t *Table) demote(target string) error {
	if t.stage != Lobby {
		return ErrPhase
	}
	p := t.Person(target)
	if p == nil || !p.Host {
		return ErrPerson
	}
	if t.hosts() == 1 {
		return text.Err("server.table.needLeader")
	}
	seats := len(t.around(t.seats))
	p.Host = false
	t.resize(seats)
	t.game.Demoted()
	return nil
}

func (t *Table) hosts() int {
	n := 0
	for _, p := range t.people {
		if p.Host {
			n++
		}
	}
	return n
}

// setSeats changes how many people can sit in the circle.
func (t *Table) setSeats(n int) error {
	if t.stage != Lobby {
		return ErrPhase
	}
	if n < len(t.Players()) {
		return text.Err("server.table.tooFewSeats")
	}
	if most := MaxPeople - (len(t.seats) - len(t.around(t.seats))); n > most {
		return text.Err("server.table.tooManySeats").With("most", most)
	}
	t.resize(n)
	return nil
}

// resize gets as close as it can to n seats in the circle. New ones come last,
// and nobody has to stand up.
func (t *Table) resize(n int) {
	for len(t.around(t.seats)) < n && len(t.seats) < MaxPeople {
		t.seats = append(t.seats, nil)
	}
	for i := len(t.seats) - 1; i >= 0 && len(t.around(t.seats)) > n; i-- {
		if t.seats[i] == nil {
			t.seats = slices.Delete(t.seats, i, i+1)
		}
	}
}

// sit moves somebody to an empty seat, counted like View.Seats.
func (t *Table) sit(target string, seat int) error {
	if t.stage != Lobby {
		return ErrPhase
	}
	p := t.Player(target)
	if p == nil {
		return ErrPerson
	}
	for i, o := range t.seats {
		if o != nil && t.Leads(o) {
			continue
		}
		if seat == 0 {
			if o != nil {
				return text.Err("server.table.seatTaken")
			}
			t.seats[slices.Index(t.seats, p)], t.seats[i] = nil, p
			return nil
		}
		seat--
	}
	return text.Err("server.table.noSeat")
}

// swapSeats is also possible during a led game, where some roles need it.
func (t *Table) swapSeats(a, b string) error {
	if t.stage != Lobby && !t.kind.Led {
		return ErrPhase
	}
	p, q := t.Player(a), t.Player(b)
	if p == nil || q == nil {
		return ErrPerson
	}
	i, j := slices.Index(t.seats, p), slices.Index(t.seats, q)
	t.seats[i], t.seats[j] = q, p
	return nil
}

func (t *Table) start() error {
	if t.stage != Lobby {
		return ErrPhase
	}
	// A leader can make a game work with other numbers, the server can not.
	if n := len(t.Players()); !t.kind.Led && (n < t.kind.Min || n > t.kind.Max) {
		return text.Err("server.table.wrongCount").With("min", t.kind.Min).With("max", t.kind.Max).With("count", n)
	}
	if err := t.game.Start(); err != nil {
		return err
	}
	t.clearCommState(true)
	t.stage = Running
	return nil
}

// End is called by the game when it is over. Everybody meets to talk about it.
func (t *Table) End() {
	t.stage, t.frozen = Ended, nil
	t.clearCommState(false)
	t.Gather()
}

// reset returns everybody to the lobby. Hosts can also give up a running game;
// a leader ends it instead, which names a winner.
func (t *Table) reset() error {
	if t.stage == Lobby || t.stage == Running && t.kind.Led {
		return ErrPhase
	}
	t.stage, t.frozen = Lobby, nil
	t.clearCommState(true)
	t.game.Reset()
	for _, s := range t.spaces {
		s.locked, s.sealed = false, false
	}
	t.Gather()
	return nil
}

// skip keeps a game going that waits for somebody who has gone.
func (t *Table) skip(target string) error {
	p := t.Player(target)
	if p == nil {
		return ErrPerson
	}
	if t.stage != Running {
		return ErrPhase
	}
	if t.online(p.ID) {
		return text.Err("server.table.connected")
	}
	if !slices.Contains(t.game.Waiting(), p.ID) {
		return text.Err("server.table.notAwaited")
	}
	return t.game.Skip(p)
}
