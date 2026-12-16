package table

import (
	"encoding/json"
	"slices"
	"testing"
)

type command map[string]any

// plain is a game without a leader that waits for a and remembers for whom it
// has moved.
type plain struct {
	Base
	skipped []string
}

func (g *plain) Start() error                         { return nil }
func (g *plain) Apply(*Person, json.RawMessage) error { return ErrCommand }
func (g *plain) View(*Person) any                     { return nil }
func (g *plain) Waiting() []string                    { return []string{"a"} }
func (g *plain) Skip(p *Person) error                 { g.skipped = append(g.skipped, p.ID); return nil }

func kinds() []*Kind {
	create := func(rooms ...Space) func(*Table) Game {
		return func(t *Table) Game {
			t.SetSpaces(append([]Space{{ID: Hall, Name: "Saal", Open: true}}, rooms...)...)
			return &plain{}
		}
	}
	return []*Kind{
		{ID: "led", Led: true, Min: 5, Max: 6, New: create(Space{ID: "nook", Name: "Nische"})},
		{ID: "plain", Min: 3, Max: 4, New: create()},
	}
}

// newTable has the host H and the players a and b. Only a is offline.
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
	for _, id := range []string{"c", "d", "e"} {
		if err := tb.Join(id, id); err != nil {
			t.Fatal(err)
		}
	}
	fails(t, tb, "H", command{"type": "start"})
	must(t, tb, "H", command{"type": "kick", "target": "e"})
	must(t, tb, "H", command{"type": "start"})

	for i := len(tb.people); i < MaxPeople; i++ {
		tb.people = append(tb.people, &Person{})
	}
	tb.stage = Lobby
	if err := tb.Join("x", "Zu viel"); err != ErrFull {
		t.Errorf("full room: %v", err)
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
