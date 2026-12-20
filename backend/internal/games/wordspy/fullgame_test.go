package wordspy

import (
	"encoding/json"
	"slices"
	"testing"

	"lyingcircles.com/internal/games/gametest"
	"lyingcircles.com/internal/table"
)

// checkAll runs the check for everybody, players and gallery alike.
func checkAll(t *testing.T, tb *table.Table, check gametest.Check) {
	t.Helper()
	for _, p := range tb.Everybody() {
		v := tb.ViewFor(p.ID)
		raw, err := json.Marshal(v)
		if err != nil {
			t.Fatal(err)
		}
		check(p, v, string(raw))
	}
}

// A whole game of eight with two spies, over four rounds, and the next one.
func TestAFullGame(t *testing.T) {
	tb := gametest.New(t, Kind(), 8)
	g := tb.Game().(*Game)
	check := secrets(t, tb, g)
	must(t, tb, "p0", command{"type": "setTopic", "topic": "animals"})
	must(t, tb, "p0", command{"type": "start"})
	if n := len(slices.DeleteFunc(slices.Clone(g.players), func(p *player) bool { return !p.spy })); n != 2 {
		t.Fatalf("eight players need two spies, not %d", n)
	}
	// Make it a known game: p2 and p5 are the spies, p0 begins.
	for i, p := range g.players {
		p.spy = i == 2 || i == 5
	}
	g.first, g.round = 0, 0
	g.nextRound()
	first := g.word
	checkAll(t, tb, check)
	if v := view(tb, "p2"); !v.Spy || !v.Word.IsZero() || v.Theme.IsZero() || v.AllSpies != nil {
		t.Fatalf("a spy knows the theme but neither the word nor the other spy: %+v", v)
	}

	// Round 1: everybody gives a hint in turn, then an innocent goes.
	fails(t, tb, "p1", command{"type": "done"})
	hints(t, tb, "p0", "p1", "p2", "p3", "p4", "p5", "p6", "p7")
	checkAll(t, tb, check)
	vote(t, tb, "p0>p3", "p1>p3", "p2>p3", "p3>p2", "p4>p3", "p5>p3", "p6>p2", "p7>p1")
	if v := view(tb, "p6"); v.Out["p3"] || len(v.Out) != 1 || g.round != 2 {
		t.Fatalf("after round 1: %+v", v)
	}

	// Round 2: the next one begins; a spy is caught but guesses wrong.
	hints(t, tb, "p1", "p2", "p4", "p5", "p6", "p7", "p0")
	vote(t, tb, "p0>p2", "p1>p2", "p2>p1", "p4>p2", "p5>p1", "p6>p2", "p7>p2")
	if g.phase != Guess || view(tb, "p2").Options == nil || view(tb, "p1").Options != nil {
		t.Fatal("only the caught spy chooses")
	}
	checkAll(t, tb, check)
	wrong := (slices.Index(g.options, g.word) + 1) % guessOptions
	ruledOut := g.options[wrong]
	must(t, tb, "p2", command{"type": "guess", "index": wrong})
	if v := view(tb, "p0"); !v.Out["p2"] || g.round != 3 || tb.Stage() != table.Running {
		t.Fatalf("one spy is left: %+v", v)
	}

	// Round 3 ends in a tie, round 4 catches the other spy.
	hints(t, tb, "p4", "p5", "p6", "p7", "p0", "p1")
	vote(t, tb, "p0>p5", "p1>p5", "p4>p6", "p5>p6", "p6>p1", "p7>p4")
	if g.round != 4 || g.results[len(g.results)-1].Out != "" {
		t.Fatal("a tie only costs a round")
	}
	hints(t, tb, "p5", "p6", "p7", "p0", "p1", "p4")
	vote(t, tb, "p0>p5", "p1>p5", "p4>p5", "p5>p0", "p6>p5", "p7>p5")
	if v := view(tb, "p5"); len(v.Options) != guessOptions-1 || slices.Contains(v.Options, ruledOut) || !slices.Contains(v.Options, g.word) {
		t.Fatalf("the second spy chooses without %s: %v", ruledOut, v.Options)
	}
	must(t, tb, "p5", command{"type": "guess", "index": (slices.Index(g.options, g.word) + 2) % len(g.options)})
	if g.winner != GroupWins || tb.Stage() != table.Ended {
		t.Fatalf("the group wins: %q", g.winner)
	}
	checkAll(t, tb, check)
	if v := view(tb, "v"); v.Word != first || !slices.Equal(v.AllSpies, []string{"p2", "p5"}) || len(v.Results) != 4 {
		t.Fatalf("at the end everybody sees everything: %+v", v)
	}

	// The next game takes another word.
	must(t, tb, "p0", command{"type": "reset"})
	must(t, tb, "p0", command{"type": "start"})
	if g.word == first || g.round != 1 || len(g.results) != 0 {
		t.Fatalf("the second game: word %s, round %d", g.word, g.round)
	}
	checkAll(t, tb, check)
}

func view(tb *table.Table, id string) View { return tb.ViewFor(id).Game.(View) }
