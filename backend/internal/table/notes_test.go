package table

import (
	"strings"
	"testing"
)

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

	// About the game master, players take notes like about anybody.
	must(t, tb, "b", command{"type": "note", "target": "H", "role": "atheist"})
	must(t, tb, "b", command{"type": "mark", "target": "H", "text": "Breaks the rules?", "on": true})
	you := tb.ViewFor("b").You
	if you.Notes["H"] != "atheist" || len(you.Marks["H"]) != 1 {
		t.Errorf("notes of b about the game master: %v %v", you.Notes, you.Marks)
	}
}

func TestPlayersPutMarksForThemselves(t *testing.T) {
	tb := plainTable(t)
	fails(t, tb, "a", command{"type": "mark", "target": "b", "text": "lied", "on": true}) // not before the game
	must(t, tb, "H", command{"type": "start"})

	must(t, tb, "a", command{"type": "mark", "target": "b", "text": " lied ", "on": true})
	must(t, tb, "a", command{"type": "mark", "target": "b", "role": "seer", "text": "checked", "on": true})
	if marks := tb.ViewFor("a").You.Marks["b"]; len(marks) != 2 || marks[0] != (Mark{Text: "lied"}) ||
		marks[1] != (Mark{Role: "seer", Text: "checked"}) {
		t.Errorf("marks of a: %v", marks)
	}
	for _, id := range []string{"b", "H", "v"} {
		if marks := tb.ViewFor(id).You.Marks; marks != nil {
			t.Errorf("%s sees marks: %v", id, marks)
		}
	}
	fails(t, tb, "a", command{"type": "mark", "target": "b", "text": " ", "on": true})
	fails(t, tb, "a", command{"type": "mark", "target": "b", "text": strings.Repeat("x", 41), "on": true})
	fails(t, tb, "a", command{"type": "mark", "target": "b", "role": "<b>", "text": "x", "on": true})
	fails(t, tb, "v", command{"type": "mark", "target": "b", "text": "x", "on": true}) // the gallery puts none
	fails(t, tb, "a", command{"type": "mark", "target": "b", "text": "never put"})

	must(t, tb, "a", command{"type": "mark", "target": "b", "text": "lied"})
	if marks := tb.ViewFor("a").You.Marks["b"]; len(marks) != 1 || marks[0].Text != "checked" {
		t.Errorf("a must have taken away one mark: %v", marks)
	}
	for range 11 {
		must(t, tb, "a", command{"type": "mark", "target": "a", "text": "x", "on": true})
	}
	must(t, tb, "a", command{"type": "mark", "target": "a", "text": "x", "on": true})
	fails(t, tb, "a", command{"type": "mark", "target": "a", "text": "x", "on": true}) // twelve at most

	// The marks stay with the seat, for whoever takes it over.
	must(t, tb, "a", command{"type": "stand"})
	must(t, tb, "v", command{"type": "takeOver", "target": "a"})
	if marks := tb.ViewFor("a").You.Marks["b"]; len(marks) != 1 {
		t.Errorf("marks of the seat: %v", marks)
	}

	tb.End()
	must(t, tb, "H", command{"type": "reset"})
	if marks := tb.ViewFor("a").You.Marks; marks != nil {
		t.Errorf("marks outlast the game: %v", marks)
	}
}
