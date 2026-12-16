package room

import (
	"testing"
	"time"

	"lyingcircles.com/internal/game"
)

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
	var leader string
	for _, id := range running.tokens {
		if running.game.Name(id) == "Leitung" {
			leader = id
		}
	}
	for _, c := range []game.Command{{Type: "deal", Roles: []string{"chronist"}}, {Type: "start"}} {
		if err := running.Apply(leader, c); err != nil {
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
