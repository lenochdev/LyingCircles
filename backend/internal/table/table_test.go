package table

import (
	"encoding/json"
	"slices"
	"testing"
	"time"

	"lyingcircles.com/internal/text"
)

type command map[string]any

// plain is a game without a leader that waits for a and remembers for whom it
// has moved.
type plain struct {
	Base
	skipped []string
	// night makes the game as at night, see CommState.
	night bool
}

func (g *plain) CommState() CommState {
	if g.night {
		return CommState{}
	}
	return g.Base.CommState()
}

func (g *plain) Start() error                         { return nil }
func (g *plain) Apply(*Person, json.RawMessage) error { return ErrCommand }
func (g *plain) View(*Person) any                     { return nil }
func (g *plain) Waiting() []string                    { return []string{"a"} }
func (g *plain) Skip(p *Person) error                 { g.skipped = append(g.skipped, p.ID); return nil }

func kinds() []*Kind {
	create := func(rooms ...Space) func(*Table) Game {
		return func(t *Table) Game {
			t.SetSpaces(append([]Space{{ID: Hall, Name: text.Same("Hall")}}, rooms...)...)
			return &plain{}
		}
	}
	return []*Kind{
		{ID: "led", Led: true, Min: 5, Max: 6, New: create(Space{ID: "nook", Name: text.Same("Nook")})},
		{ID: "plain", Min: 3, Max: 4, New: create()},
	}
}

// newTable has the host H, the players a and b and no empty seats. Only a is
// offline.
func newTable(t *testing.T) *Table {
	t.Helper()
	tb, err := New(kinds(), "H", "Host", func(id string) bool { return id != "a" })
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"a", "b"} {
		if err := tb.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	must(t, tb, "H", command{"type": "setSeats", "count": 2})
	return tb
}

func apply(tb *Table, actor string, c command) error {
	raw, _ := json.Marshal(c)
	return tb.Apply(actor, raw)
}

func must(t *testing.T, tb *Table, actor string, c command) {
	t.Helper()
	if err := apply(tb, actor, c); err != nil {
		t.Fatalf("%s %v: %v", actor, c, err)
	}
}

func fails(t *testing.T, tb *Table, actor string, c command) {
	t.Helper()
	if err := apply(tb, actor, c); err == nil {
		t.Fatalf("%s %v: expected an error", actor, c)
	}
}

func TestHostsPlayUnlessTheyLead(t *testing.T) {
	tb := newTable(t)
	if v := tb.ViewFor("H"); !v.You.Leads || !slices.Equal(v.Seats, []string{"a", "b"}) {
		t.Errorf("led game: %+v", v)
	}
	must(t, tb, "b", command{"type": "move", "space": "nook"})
	must(t, tb, "H", command{"type": "pick", "game": "plain"})
	v := tb.ViewFor("H")
	if v.You.Leads || !v.You.Host || !slices.Equal(v.Seats, []string{"H", "a", "b"}) {
		t.Errorf("game without a leader: %+v", v)
	}
	if tb.Person("b").Space != Hall {
		t.Error("people must not stay in a space that is gone")
	}
	if err := apply(tb, "b", command{"type": "start"}); err != ErrHostOnly {
		t.Errorf("start by a guest: %v", err)
	}
	fails(t, tb, "H", command{"type": "pick", "game": "unknown"})

	must(t, tb, "H", command{"type": "start"})
	for _, c := range []string{"pick", "kick", "promote", "demote", "swapSeats", "start"} {
		fails(t, tb, "H", command{"type": c, "game": "led", "target": "a", "other": "b"})
	}
	if err := tb.Join("c", "Spät"); err != ErrRunning {
		t.Errorf("join while running: %v", err)
	}
	// Hosts can give up a game, and the same people pick another one.
	must(t, tb, "H", command{"type": "reset"})
	must(t, tb, "H", command{"type": "pick", "game": "led"})
	must(t, tb, "H", command{"type": "start"})
	fails(t, tb, "H", command{"type": "reset"})
}

func TestNumberOfPlayers(t *testing.T) {
	tb := newTable(t)
	must(t, tb, "H", command{"type": "pick", "game": "plain"})
	must(t, tb, "H", command{"type": "kick", "target": "b"})
	fails(t, tb, "H", command{"type": "start"})
	must(t, tb, "H", command{"type": "setSeats", "count": 5})
	for _, id := range []string{"c", "d", "e"} {
		if err := tb.Join(id, id); err != nil {
			t.Fatal(err)
		}
	}
	fails(t, tb, "H", command{"type": "start"})
	must(t, tb, "H", command{"type": "kick", "target": "e"})
	must(t, tb, "H", command{"type": "start"})
}

func TestHostsChooseTheView(t *testing.T) {
	tb := newTable(t)
	if !tb.ViewFor("a").SameView || !tb.ViewFor("H").SameView {
		t.Error("everybody should have the same view by default")
	}
	fails(t, tb, "a", command{"type": "setSameView", "on": false})
	must(t, tb, "H", command{"type": "setSameView", "on": false})
	must(t, tb, "H", command{"type": "start"}) // it stays, and also works in a running game
	if tb.ViewFor("a").SameView || tb.ViewFor("H").SameView {
		t.Error("people should see themselves at the bottom")
	}
	must(t, tb, "H", command{"type": "setSameView", "on": true})
	if !tb.ViewFor("a").SameView {
		t.Error("the view should be the same for everybody again")
	}
}

func TestHostsSetTheNumberOfSeats(t *testing.T) {
	tb, err := New(kinds(), "H", "Host", func(string) bool { return true })
	if err != nil {
		t.Fatal(err)
	}
	// In games with a game master, empty seats are free seats without a name.
	seats := func(want ...string) {
		t.Helper()
		got := slices.Clone(tb.ViewFor("H").Seats)
		for i, id := range got {
			if p := tb.Person(id); p != nil && p.Free && p.Name == "" {
				got[i] = ""
			}
		}
		if !slices.Equal(got, want) {
			t.Errorf("seats are %q, want %q", got, want)
		}
	}
	join := func(id string, want error) {
		t.Helper()
		if err := tb.Join(id, id); err != want {
			t.Errorf("%s joins: %v, want %v", id, err, want)
		}
	}
	seats(make([]string, startSeats)...)

	must(t, tb, "H", command{"type": "setSeats", "count": 3})
	join("a", nil)
	join("b", nil)
	seats("a", "b", "")
	fails(t, tb, "a", command{"type": "setSeats", "count": 4})
	fails(t, tb, "H", command{"type": "setSeats", "count": 1})
	fails(t, tb, "H", command{"type": "setSeats", "count": -1})

	// People take any empty seat, and only hosts move others.
	must(t, tb, "a", command{"type": "sit", "target": "a", "seat": 2})
	seats("", "b", "a")
	for _, seat := range []int{-1, 1, 2, 3} {
		fails(t, tb, "a", command{"type": "sit", "target": "a", "seat": seat})
	}
	fails(t, tb, "a", command{"type": "sit", "target": "b", "seat": 0})
	fails(t, tb, "H", command{"type": "sit", "target": "H", "seat": 0})
	must(t, tb, "H", command{"type": "sit", "target": "b", "seat": 0})
	seats("b", "", "a")

	// Whoever joins takes the first empty seat, and nobody can join without one.
	join("c", nil)
	join("d", ErrFull)
	must(t, tb, "H", command{"type": "kick", "target": "b"})
	seats("", "c", "a")

	// The number stays the same when somebody starts or stops leading.
	must(t, tb, "H", command{"type": "promote", "target": "c"})
	seats("", "a", "")
	must(t, tb, "H", command{"type": "demote", "target": "c"})
	seats("", "c", "a")
	join("d", nil)
	must(t, tb, "H", command{"type": "promote", "target": "c"})
	join("e", nil)
	must(t, tb, "H", command{"type": "demote", "target": "c"})
	seats("d", "c", "a", "e") // unless somebody would have to stand

	// Leaders bring their own seat to games in which they play along.
	must(t, tb, "H", command{"type": "pick", "game": "plain"})
	seats("H", "d", "c", "a", "e")
	must(t, tb, "H", command{"type": "pick", "game": "led"})
	seats("d", "c", "a", "e")

	// Empty seats are out of the way during a game and come back after it.
	must(t, tb, "H", command{"type": "setSeats", "count": 6})
	must(t, tb, "H", command{"type": "pick", "game": "plain"})
	must(t, tb, "H", command{"type": "kick", "target": "d"})
	must(t, tb, "H", command{"type": "start"})
	seats("H", "c", "a", "e")
	fails(t, tb, "a", command{"type": "sit", "target": "a", "seat": 1})
	fails(t, tb, "H", command{"type": "setSeats", "count": 9})
	must(t, tb, "H", command{"type": "reset"})
	seats("H", "", "c", "a", "e", "", "")

	fails(t, tb, "H", command{"type": "setSeats", "count": MaxPeople + 1})
	must(t, tb, "H", command{"type": "setSeats", "count": MaxPeople})
	must(t, tb, "H", command{"type": "pick", "game": "led"})
	fails(t, tb, "H", command{"type": "setSeats", "count": MaxPeople})
	must(t, tb, "H", command{"type": "promote", "target": "a"})
	if n := len(tb.ViewFor("H").Seats); n != MaxPeople-MaxHosts {
		t.Errorf("a full room with two leaders has %d seats", n)
	}
}

func TestSkipIsOnlyForPeopleWhoHaveGone(t *testing.T) {
	tb := newTable(t)
	must(t, tb, "H", command{"type": "pick", "game": "plain"})
	fails(t, tb, "H", command{"type": "skip", "target": "a"}) // not started
	must(t, tb, "H", command{"type": "start"})
	fails(t, tb, "b", command{"type": "skip", "target": "a"})
	fails(t, tb, "H", command{"type": "skip", "target": "b"}) // connected
	must(t, tb, "H", command{"type": "skip", "target": "a"})
	if got := tb.Game().(*plain).skipped; !slices.Equal(got, []string{"a"}) {
		t.Errorf("skipped %v", got)
	}
}

func TestViewSaysWhetherTheRoomCanBeJoined(t *testing.T) {
	tb := newTable(t)
	must(t, tb, "H", command{"type": "pick", "game": "plain"})
	if !tb.ViewFor("b").Joinable {
		t.Error("the lobby is not joinable")
	}
	must(t, tb, "H", command{"type": "start"})
	if tb.ViewFor("b").Joinable {
		t.Error("a running game is joinable although it does not allow that")
	}
}

func TestEverybodyGetsAnotherCharacterWhileThereAreEnough(t *testing.T) {
	tb, err := New(kinds(), "H", "Host", func(string) bool { return true })
	if err != nil {
		t.Fatal(err)
	}
	must(t, tb, "H", command{"type": "setSeats", "count": 12})
	for i := range 12 {
		id := string(rune('a' + i))
		if err := tb.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	seen := map[string]bool{}
	for i, p := range tb.Everybody() {
		if !slices.Contains(Characters, p.Character) {
			t.Fatalf("%s has the unknown character %q", p.ID, p.Character)
		}
		if i < len(Characters) && seen[p.Character] {
			t.Errorf("%s got %s, which somebody already has", p.ID, p.Character)
		}
		seen[p.Character] = true
	}
}

func TestPeopleChooseTheirOwnCharacter(t *testing.T) {
	tb := newTable(t)
	must(t, tb, "a", command{"type": "setCharacter", "character": "witness"})
	must(t, tb, "b", command{"type": "setCharacter", "character": "witness"})
	fails(t, tb, "a", command{"type": "setCharacter", "character": "dragon"})
	for _, p := range tb.ViewFor("H").People {
		if p.ID != "H" && p.Character != "witness" {
			t.Errorf("%s shows %q instead of witness", p.ID, p.Character)
		}
	}
}

func TestAnybodyMayTakeOverOnceTheHostsAreGone(t *testing.T) {
	here := map[string]bool{"H": true, "a": true, "b": true}
	tb, err := New(kinds(), "H", "Host", func(id string) bool { return here[id] })
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"a", "b"} {
		if err := tb.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	if err := apply(tb, "a", command{"type": "claimHost"}); err == nil {
		t.Fatal("a takes over while the host is here")
	}
	here["H"] = false
	tb.Away("H", time.Now())
	if err := apply(tb, "a", command{"type": "claimHost"}); err == nil || tb.ViewFor("a").You.MayLead {
		t.Fatal("a takes over as soon as the host is gone")
	}
	tb.Away("H", time.Now().Add(-HostAway-time.Second))
	if !tb.ViewFor("a").You.MayLead {
		t.Fatal("a must learn that the room waits for somebody to take it over")
	}
	must(t, tb, "a", command{"type": "claimHost"})
	if !tb.Person("a").Host || !tb.Person("H").Host {
		t.Error("a must be a host, and H stay one")
	}
	if tb.ViewFor("b").You.MayLead {
		t.Error("with a here, nobody else may take over")
	}

	// During a game with a game master, players stay players.
	here["a"] = false
	tb.Away("a", time.Now().Add(-HostAway-time.Second))
	if err := tb.Enter("v", "Visitor"); err != nil {
		t.Fatal(err)
	}
	tb.stage = Running
	if err := apply(tb, "b", command{"type": "claimHost"}); err == nil {
		t.Error("a player takes over the game they play in")
	}
	must(t, tb, "v", command{"type": "claimHost"})
	if !tb.Leads(tb.Person("v")) {
		t.Error("v from the gallery must lead the game now")
	}
}

func TestEverybodyMayChangeTheirName(t *testing.T) {
	tb := newTable(t)
	must(t, tb, "a", command{"type": "rename", "name": "  Ada   Lovelace "})
	if got := tb.Person("a").Name; got != "Ada Lovelace" {
		t.Errorf("name = %q", got)
	}
	if err := apply(tb, "b", command{"type": "rename", "name": "ada lovelace"}); err != ErrNameTaken {
		t.Errorf("a name somebody has: %v", err)
	}
	if err := apply(tb, "b", command{"type": "rename", "name": " "}); err != ErrName {
		t.Errorf("no name: %v", err)
	}
	must(t, tb, "a", command{"type": "rename", "name": "ADA LOVELACE"})
	tb.stage = Running
	must(t, tb, "H", command{"type": "rename", "name": "Leitung"})
	if v := tb.ViewFor("b"); v.People[0].Name != "Leitung" {
		t.Errorf("b sees %q", v.People[0].Name)
	}
}

// The game master may stand up, also the last one: then the chair is free at
// once, before the game for anybody, during it for the gallery.
func TestTheGameMasterStandsUp(t *testing.T) {
	here := map[string]bool{"H": true, "a": true, "b": true, "v": true}
	tb, err := New(kinds(), "H", "Host", func(id string) bool { return here[id] })
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"a", "b"} {
		if err := tb.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	if err := apply(tb, "a", command{"type": "leaveLead"}); err == nil {
		t.Fatal("a does not lead")
	}
	must(t, tb, "H", command{"type": "leaveLead"})
	if h := tb.Person("H"); h.Host || !tb.InGallery(h) || h.Spectator {
		t.Fatalf("H must watch from the gallery now: %+v", h)
	}
	if !tb.ViewFor("a").You.MayLead || !tb.ViewFor("H").You.MayLead {
		t.Fatal("before the game, anybody may take the chair")
	}
	must(t, tb, "a", command{"type": "claimHost"})
	if !tb.Leads(tb.Person("a")) || tb.ViewFor("b").You.MayLead {
		t.Fatal("a must lead now, and nobody else may")
	}

	// During the game, the gallery may take the chair, and whoever stood up
	// sees everything there but may not play.
	if err := tb.Enter("v", "Visitor"); err != nil {
		t.Fatal(err)
	}
	tb.stage = Running
	must(t, tb, "a", command{"type": "leaveLead"})
	a := tb.Person("a")
	if a.Host || !tb.InGallery(a) || !tb.SeesAll(a) || !tb.ViewFor("a").You.SawAll {
		t.Fatalf("a must see everything from the gallery: %+v", a)
	}
	if tb.ViewFor("b").You.MayLead {
		t.Error("a player takes over the game they play in")
	}
	if !tb.ViewFor("v").You.MayLead {
		t.Error("v from the gallery may take the chair at once")
	}
	if err := apply(tb, "a", command{"type": "sit", "seat": 0}); err == nil {
		t.Error("whoever led sits down in the game")
	}
}
