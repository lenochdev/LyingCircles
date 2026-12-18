package table

import "testing"

func TestPlayersNoteWhomTheyTakeSomebodyFor(t *testing.T) {
	tb := plainTable(t)
	fails(t, tb, "a", command{"type": "note", "target": "b", "role": "spy"}) // not before the game
	must(t, tb, "H", command{"type": "start"})

	must(t, tb, "a", command{"type": "note", "target": "b", "role": "spy"})
	must(t, tb, "a", command{"type": "note", "target": "a", "role": "escort:courier"})
	if notes := tb.ViewFor("a").You.Notes; notes["b"] != "spy" || notes["a"] != "escort:courier" {
		t.Errorf("notes of a: %v", notes)
	}
	for _, id := range []string{"b", "H", "v"} {
		if notes := tb.ViewFor(id).You.Notes; notes != nil {
			t.Errorf("%s sees notes: %v", id, notes)
		}
	}
	fails(t, tb, "a", command{"type": "note", "target": "b", "role": "<b>spy</b>"})
	fails(t, tb, "a", command{"type": "note", "target": "v", "role": "spy"}) // not in the game
	fails(t, tb, "v", command{"type": "note", "target": "b", "role": "spy"}) // the gallery takes none

	must(t, tb, "a", command{"type": "note", "target": "b", "role": ""})
	if notes := tb.ViewFor("a").You.Notes; notes["b"] != "" || notes["a"] == "" {
		t.Errorf("a must have forgotten b only: %v", notes)
	}

	// The notes stay with the seat, for whoever takes it over.
	must(t, tb, "a", command{"type": "stand"})
	must(t, tb, "v", command{"type": "takeOver", "target": "a"})
	if notes := tb.ViewFor("a").You.Notes; notes["a"] != "escort:courier" {
		t.Errorf("notes of the seat: %v", notes)
	}

	tb.End()
	must(t, tb, "H", command{"type": "reset"})
	if notes := tb.ViewFor("a").You.Notes; notes != nil {
		t.Errorf("notes outlast the game: %v", notes)
	}
}

func TestLeadersTakeNoNotes(t *testing.T) {
	tb := newTable(t) // H leads
	must(t, tb, "H", command{"type": "setSeats", "count": 5})
	for _, id := range []string{"c", "d", "e"} {
		if err := tb.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	must(t, tb, "H", command{"type": "start"})
	fails(t, tb, "H", command{"type": "note", "target": "a", "role": "spy"})
	must(t, tb, "b", command{"type": "note", "target": "a", "role": "spy"})
}
