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
	// A free seat is a place of its own, nobody to write to: a has only b.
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

// Empty seats are places as well: whoever sits beside one has nobody to write
// to on that side, and nobody writes to an empty seat.
func TestEmptySeatsSeparateNeighbors(t *testing.T) {
	tb := newTable(t) // led, with a and b
	must(t, tb, "H", command{"type": "setComm", "comm": Comm{
		PlayerChat: ChatNeighbors, PlayerChatWhen: WhenAlways, LeaderChatWhen: WhenAlways,
		PrivateTalk: TalkByInvite, PrivateTalkWhen: WhenAlways,
	}})
	must(t, tb, "H", command{"type": "setSeats", "count": 5})
	if err := tb.Enter("c", "Person c"); err != nil {
		t.Fatal(err)
	}
	must(t, tb, "c", command{"type": "sit", "seat": 3})
	seats := tb.ViewFor("H").Seats // a, b, free, c, free
	if len(seats) != 5 || seats[0] != "a" || seats[1] != "b" || seats[3] != "c" {
		t.Fatalf("seats %q", seats)
	}
	free := seats[2]
	for id, want := range map[string][]string{"a": {"b"}, "b": {"a"}, "c": nil} {
		if n := tb.ViewFor(id).Neighbors; !slices.Equal(n, want) {
			t.Errorf("neighbors of %s are %q, want %q", id, n, want)
		}
	}
	must(t, tb, "a", command{"type": "sendChat", "target": "b", "text": "Hello"})
	fails(t, tb, "b", command{"type": "sendChat", "target": "c", "text": "Over the empty seat"})
	fails(t, tb, "c", command{"type": "sendChat", "target": "a", "text": "Over the empty seat"})
	fails(t, tb, "b", command{"type": "sendChat", "target": free, "text": "Anybody there?"})
	must(t, tb, "c", command{"type": "sendChat", "target": "H", "text": "The game master is always there"})

	// Without a game master, empty seats in the lobby count the same.
	must(t, tb, "H", command{"type": "pick", "game": "plain"})
	must(t, tb, "H", command{"type": "setComm", "comm": Comm{
		PlayerChat: ChatNeighbors, PlayerChatWhen: WhenAlways, LeaderChatWhen: WhenAlways,
		PrivateTalk: TalkByInvite, PrivateTalkWhen: WhenAlways,
	}})
	for id, want := range map[string][]string{"H": {"a"}, "a": {"H", "b"}, "c": nil} {
		if n := tb.ViewFor(id).Neighbors; !slices.Equal(n, want) {
			t.Errorf("plain: neighbors of %s are %q, want %q", id, n, want)
		}
	}
	// Once the game runs, nobody is left out: the empty seats are gone.
	must(t, tb, "H", command{"type": "start"})
	if n := tb.ViewFor("c").Neighbors; !slices.Equal(n, []string{"b", "H"}) {
		t.Errorf("running: neighbors of c are %q", n)
	}
}
