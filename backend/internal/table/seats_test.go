package table

import (
	"slices"
	"testing"
)

// Free seats belong to games with a game master; picking another game turns
// them into plain empty seats again, and back.
func TestOnlyGamesWithAGameMasterKeepEmptySeats(t *testing.T) {
	tb := newTable(t) // led, with a and b
	must(t, tb, "H", command{"type": "setSeats", "count": 3})
	free := func() int {
		n := 0
		for _, id := range tb.ViewFor("H").Seats {
			if p := tb.Person(id); p != nil && p.Free {
				n++
			}
		}
		return n
	}
	if free() != 1 {
		t.Fatalf("led: %q", tb.ViewFor("H").Seats)
	}
	must(t, tb, "H", command{"type": "pick", "game": "plain"})
	if s := tb.ViewFor("H").Seats; free() != 0 || len(s) != 4 || s[3] != "" {
		t.Fatalf("plain: %q", s) // the host plays along
	}
	must(t, tb, "H", command{"type": "pick", "game": "led"})
	if free() != 1 {
		t.Fatalf("led again: %q", tb.ViewFor("H").Seats)
	}
	// Neighbors are those who sit nearest, over free seats.
	if n := tb.ViewFor("a").Neighbors; !slices.Equal(n, []string{"b"}) {
		t.Errorf("neighbors of a are %q", n)
	}
	// Hosts take out the free seat they choose.
	seats := tb.ViewFor("H").Seats
	fails(t, tb, "H", command{"type": "removeSeat", "target": "a"})
	fails(t, tb, "a", command{"type": "removeSeat", "target": seats[2]})
	must(t, tb, "H", command{"type": "removeSeat", "target": seats[2]})
	if s := tb.ViewFor("H").Seats; len(s) != 2 || free() != 0 || tb.Person(seats[2]) != nil {
		t.Fatalf("the free seat must be gone: %q", s)
	}
	// Without a game master, seats change only in the lobby.
	must(t, tb, "H", command{"type": "pick", "game": "plain"})
	must(t, tb, "H", command{"type": "start"})
	fails(t, tb, "H", command{"type": "setSeats", "count": 5})
}
