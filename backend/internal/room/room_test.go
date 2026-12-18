package room

import (
	"encoding/json"
	"testing"
	"testing/synctest"
	"time"

	"lyingcircles.com/internal/table"
	"lyingcircles.com/internal/text"
)

func host(r *Room) string {
	for _, id := range r.tokens {
		if r.table.Person(id).Host {
			return id
		}
	}
	return ""
}

// clock is a game that only counts how often its deadline has passed.
type clock struct {
	table.Base
	table *table.Table
	next  time.Time
	ticks int
}

func (c *clock) Start() error { c.next = time.Now().Add(time.Minute); return nil }
func (c *clock) Apply(*table.Person, json.RawMessage) error {
	c.next = time.Now().Add(time.Hour)
	return nil
}
func (c *clock) View(*table.Person) any { return c.ticks }
func (c *clock) Deadline() time.Time    { return c.next }
func (c *clock) Expire() {
	c.ticks++
	c.next = c.next.Add(time.Minute)
	if c.ticks == 2 {
		c.next = time.Time{}
		c.table.End()
	}
}

func TestDeadlines(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var game *clock
		moves := 0
		h := NewHub(Options{OnMove: func() { moves++ }, Kinds: []*table.Kind{{
			ID: "clock", Min: 1, Max: 5, New: func(t *table.Table) table.Game {
				t.SetSpaces(table.Space{ID: table.Hall, Name: text.Same("Hall"), Open: true})
				game = &clock{table: t}
				return game
			},
		}}})
		r, _, err := h.Create("Uhr")
		if err != nil {
			t.Fatal(err)
		}
		apply := func(c string) {
			t.Helper()
			if err := r.Apply(host(r), json.RawMessage(c)); err != nil {
				t.Fatal(err)
			}
		}
		sub := r.Subscribe(host(r))
		apply(`{"type":"start"}`)
		<-sub.Dirty
		moves = 0

		time.Sleep(59 * time.Second)
		apply(`{"type":"later"}`) // replaces the deadline
		<-sub.Dirty
		time.Sleep(59 * time.Minute)
		synctest.Wait()
		if game.ticks != 0 {
			t.Fatal("the old deadline must not count any more")
		}
		time.Sleep(time.Minute + time.Second)
		synctest.Wait()
		select {
		case <-sub.Dirty:
		default:
			t.Error("clients must be told when a deadline has passed")
		}
		time.Sleep(10 * time.Minute)
		synctest.Wait()
		if game.ticks != 2 || r.Stage() != table.Ended || moves != 3 {
			t.Errorf("ticks %d, stage %s, moves %d", game.ticks, r.Stage(), moves)
		}
	})
}

func TestSweep(t *testing.T) {
	h := NewHub(Options{MaxRooms: 3, IdleTime: time.Hour, LobbyTime: 10 * time.Minute})
	create := func() *Room {
		t.Helper()
		r, _, err := h.Create("Leitung")
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	abandoned, running, used := create(), create(), create()
	if _, _, err := h.Create("Zu viel"); err != ErrTooMany {
		t.Errorf("fourth room: %v", err)
	}

	token, err := running.Join("Ada")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := running.Auth(token); err != nil {
		t.Fatal(err)
	}
	for _, c := range []string{`{"type":"deal","roles":["chronist"]}`, `{"type":"start"}`} {
		if err := running.Apply(host(running), json.RawMessage(c)); err != nil {
			t.Fatal(err)
		}
	}
	used.Subscribe("somebody")

	has := func(r *Room) bool { _, err := h.Get(r.Code); return err == nil }
	h.Sweep(time.Now().Add(9 * time.Minute))
	if !has(abandoned) {
		t.Error("a new room must stay for a while")
	}
	h.Sweep(time.Now().Add(11 * time.Minute))
	if has(abandoned) || !has(running) || !has(used) {
		t.Errorf("after 11 min: abandoned %v, running %v, used %v", has(abandoned), has(running), has(used))
	}
	h.Sweep(time.Now().Add(2 * time.Hour))
	if has(running) || !has(used) {
		t.Errorf("after 2 h: running %v, used %v", has(running), has(used))
	}
	if open, limit := h.Usage(); open != 1 || limit != 3 {
		t.Errorf("usage: %d of %d", open, limit)
	}
}
