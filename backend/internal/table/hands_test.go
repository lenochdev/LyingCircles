package table

import "testing"

// handOrder lists everybody's place among the raised hands, as v sees them.
func handOrder(tb *Table, viewer string) map[string]int {
	hands := map[string]int{}
	for _, p := range tb.ViewFor(viewer).People {
		if p.Hand > 0 {
			hands[p.ID] = p.Hand
		}
	}
	return hands
}

func TestPlayersRaiseTheirHandsInTurn(t *testing.T) {
	tb := plainTable(t) // H plays along, v watches from the gallery
	must(t, tb, "b", command{"type": "hand", "on": true})
	must(t, tb, "H", command{"type": "hand", "on": true})
	must(t, tb, "b", command{"type": "hand", "on": true}) // stays first
	if h := handOrder(tb, "v"); len(h) != 2 || h["b"] != 1 || h["H"] != 2 {
		t.Fatalf("everybody, the gallery too, sees the hands in turn: %v", h)
	}
	fails(t, tb, "v", command{"type": "hand", "on": true}) // the gallery does not speak

	// Nobody lowers the hand of somebody else, not even the host.
	fails(t, tb, "H", command{"type": "lowerHand", "target": "b"})
	must(t, tb, "b", command{"type": "hand", "on": false})
	if h := handOrder(tb, "a"); len(h) != 1 || h["H"] != 1 {
		t.Fatalf("the next one moves up: %v", h)
	}
	must(t, tb, "H", command{"type": "hand", "on": false})
	if h := handOrder(tb, "a"); len(h) != 0 {
		t.Fatalf("all hands must be down: %v", h)
	}

	// Who stands up lowers the hand, and a new game starts without hands.
	must(t, tb, "a", command{"type": "hand", "on": true})
	must(t, tb, "b", command{"type": "hand", "on": true})
	must(t, tb, "a", command{"type": "stand"})
	if h := handOrder(tb, "b"); len(h) != 1 || h["b"] != 1 {
		t.Fatalf("a has stood up: %v", h)
	}
	must(t, tb, "v", command{"type": "sit", "seat": 1})
	must(t, tb, "H", command{"type": "start"})
	if h := handOrder(tb, "b"); len(h) != 0 {
		t.Fatalf("a game starts without hands: %v", h)
	}
}

func TestGameMastersRaiseNoHands(t *testing.T) {
	tb := newTable(t) // led: H leads
	fails(t, tb, "H", command{"type": "hand", "on": true})
	must(t, tb, "a", command{"type": "hand", "on": true})
	fails(t, tb, "H", command{"type": "lowerHand", "target": "a"})
	if h := handOrder(tb, "b"); len(h) != 1 || h["a"] != 1 {
		t.Fatalf("only a lowers the hand: %v", h)
	}
}
