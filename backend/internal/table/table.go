// Package table is what all games have in common: the people in a room, who
// hosts it, where they sit and the spaces they talk in. It is a plain state
// machine without I/O or locks, so callers have to serialise access.
package table

import (
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strings"
	"unicode/utf8"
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

	maxNameLen = 24
)

// Error is a rule violation whose text can be shown to the person.
type Error string

func (e Error) Error() string { return string(e) }

// IsRuleError reports whether err is safe and useful to show to a person.
func IsRuleError(err error) bool {
	var e Error
	return errors.As(err, &e)
}

const (
	ErrLeaderOnly = Error("Das darf nur die Spielleitung.")
	ErrHostOnly   = Error("Das darf nur die Raumleitung.")
	ErrPlayerOnly = Error("Das dürfen nur Mitspielende.")
	ErrPhase      = Error("Das geht gerade nicht.")
	ErrPerson     = Error("Diese Person gibt es nicht.")
	ErrRunning    = Error("Die Partie läuft bereits.")
	ErrFull       = Error("Der Raum ist voll.")
	ErrName       = Error("Der Name muss 1 bis 24 Zeichen lang sein.")
	ErrNameTaken  = Error("Diesen Namen gibt es hier schon.")
	ErrCommand    = Error("Unbekannter Befehl.")
)

// Person is somebody in the room. Games identify people by ID.
type Person struct {
	ID, Name string
	// Host is set for those who run the room. In a led game they lead it and
	// know everything. In all others they play along like everybody else.
	Host bool
	// Space is where the person is. Use Put to change it.
	Space string
}

type Table struct {
	kinds  []*Kind
	kind   *Kind
	game   Game
	stage  Stage
	people []*Person // in the order they came
	seats  []*Person // the same people in the order they sit
	spaces []*space  // never empty, people gather in the first one
	frozen *frozen
	online func(id string) bool
}

// New opens a room with its first host and picks the first kind of game.
func New(kinds []*Kind, hostID, hostName string, online func(id string) bool) (*Table, error) {
	name, err := cleanName(hostName)
	if err != nil {
		return nil, err
	}
	p := &Person{ID: hostID, Name: name, Host: true}
	t := &Table{kinds: kinds, stage: Lobby, people: []*Person{p}, seats: []*Person{p}, online: online}
	return t, t.pick(kinds[0].ID)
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

func (t *Table) Join(id, name string) error {
	name, err := cleanName(name)
	if err != nil {
		return err
	}
	if t.stage != Lobby {
		return ErrRunning
	}
	if len(t.people) >= MaxPeople {
		return ErrFull
	}
	for _, p := range t.people {
		if strings.EqualFold(p.Name, name) {
			return ErrNameTaken
		}
	}
	p := &Person{ID: id, Name: name, Space: t.spaces[0].ID}
	t.people = append(t.people, p)
	t.seats = append(t.seats, p)
	return nil
}

// Person returns nil if there is no such person.
func (t *Table) Person(id string) *Person { return find(t.people, id) }

// Everybody is in the room, whether they play or not.
func (t *Table) Everybody() []*Person { return slices.Clone(t.people) }

// Players are the people who play, in the order they sit.
func (t *Table) Players() []*Person { return t.playing(t.seats) }

func (t *Table) playing(seats []*Person) []*Person {
	if !t.kind.Led {
		return slices.Clone(seats)
	}
	return slices.DeleteFunc(slices.Clone(seats), func(p *Person) bool { return p.Host })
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
		On     bool   `json:"on"`
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return ErrCommand
	}
	var run func() error
	switch c.Type {
	case "move":
		return t.Move(actor, c.Space, t.Leads(actor))
	case "lock":
		return t.lock(actor, c.Space, c.On)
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
		return Error("Dieses Spiel gibt es hier nicht.")
	}
	t.kind = t.kinds[i]
	t.game = t.kind.New(t)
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
	is := func(o *Person) bool { return o == p }
	t.people = slices.DeleteFunc(t.people, is)
	t.seats = slices.DeleteFunc(t.seats, is)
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
		return Error("Mehr als zwei Personen können nicht leiten.")
	}
	p.Host = true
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
		return Error("Jemand muss die Partie leiten.")
	}
	p.Host = false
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
		return Error(fmt.Sprintf("Dieses Spiel geht mit %d bis %d Personen, ihr seid %d.", t.kind.Min, t.kind.Max, n))
	}
	if err := t.game.Start(); err != nil {
		return err
	}
	t.stage = Running
	return nil
}

// End is called by the game when it is over. Everybody meets to talk about it.
func (t *Table) End() {
	t.stage, t.frozen = Ended, nil
	t.Gather()
}

// reset returns everybody to the lobby. Hosts can also give up a running game;
// a leader ends it instead, which names a winner.
func (t *Table) reset() error {
	if t.stage == Lobby || t.stage == Running && t.kind.Led {
		return ErrPhase
	}
	t.stage, t.frozen = Lobby, nil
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
		return Error("Diese Person ist verbunden und kann selbst spielen.")
	}
	if !slices.Contains(t.game.Waiting(), p.ID) {
		return Error("Auf diese Person wartet gerade niemand.")
	}
	return t.game.Skip(p)
}
