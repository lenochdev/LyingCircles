package council

import (
	"encoding/json"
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

// A whole game of seven: a failed election, every power that seven players
// get, and the crow expelled in the end.
func TestAFullGame(t *testing.T) {
	tb, g := start(t, 7)
	check := secrets(t, tb, g)
	// All decrees in a known order, three for each government.
	L, F := Light, Fog
	g.pile = []Decree{L, F, F, F, F, F, F, F, L, F, F, F, F, L, L, L, L}
	checkAll(t, tb, check)
	if v := view(tb, "p1"); len(v.Known) != 0 {
		t.Fatalf("with seven, the crow does not know the smugglers: %v", v.Known)
	}
	if v := view(tb, "p2"); v.Known["p1"] != Crow || v.Known["p3"] != Smuggler {
		t.Fatalf("smugglers know each other and the crow: %v", v.Known)
	}

	// 1: a smuggler in office enacts light to look honest.
	if g.chair.id != "p0" {
		t.Fatalf("chair %s", g.chair.id)
	}
	elect(t, tb, g, "p3", true)
	must(t, tb, "p0", command{"type": "discard", "index": 1})
	if v := view(tb, "p3"); len(v.Hand) != 2 || view(tb, "p0").Hand != nil {
		t.Fatal("the office gets the other two")
	}
	must(t, tb, "p3", command{"type": "enact", "index": 0})

	// 2: the crow proposes a smuggler, the council refuses.
	elect(t, tb, g, "p2", false)
	if g.failed != 1 || g.light != 1 {
		t.Fatalf("failed %d", g.failed)
	}

	// 3: the crow in office is no win yet, without three fog decrees.
	elect(t, tb, g, "p1", true)
	must(t, tb, "p2", command{"type": "discard", "index": 0})
	must(t, tb, "p1", command{"type": "enact", "index": 0})
	if g.fog != 1 || g.failed != 0 || g.phase != Nominate {
		t.Fatalf("fog %d, phase %s", g.fog, g.phase)
	}

	// 4: the second fog decree lets the chair check somebody.
	fails(t, tb, "p3", command{"type": "nominate", "target": "p1"}) // was in office
	elect(t, tb, g, "p4", true)
	must(t, tb, "p3", command{"type": "discard", "index": 2})
	must(t, tb, "p4", command{"type": "enact", "index": 0})
	if g.phase != Use || g.power != Check {
		t.Fatalf("power %s", g.power)
	}
	must(t, tb, "p3", command{"type": "use", "target": "p4"})
	if view(tb, "p3").Checked["p4"] != Pilots {
		t.Fatal("the chair learns the faction")
	}

	// 5: the third lets the chair appoint the next one.
	elect(t, tb, g, "p5", true)
	must(t, tb, "p4", command{"type": "discard", "index": 0})
	must(t, tb, "p5", command{"type": "enact", "index": 0})
	if g.power != Appoint {
		t.Fatalf("power %s", g.power)
	}
	must(t, tb, "p4", command{"type": "use", "target": "p6"})
	checkAll(t, tb, check)

	// 6: the appointed chair; a smuggler in office enacts fog, which lets the
	// chair expel somebody: the crow.
	if g.chair.id != "p6" {
		t.Fatalf("the appointed chair is %s", g.chair.id)
	}
	fails(t, tb, "p6", command{"type": "nominate", "target": "p5"}) // was in office
	elect(t, tb, g, "p3", true)
	must(t, tb, "p6", command{"type": "discard", "index": 1})
	must(t, tb, "p3", command{"type": "enact", "index": 0})
	if g.fog != 4 || g.power != Expel {
		t.Fatalf("fog %d, power %s", g.fog, g.power)
	}
	must(t, tb, "p6", command{"type": "use", "target": "p1"})
	if g.winner != Pilots || g.reason != ByExpelled || tb.Stage() != table.Ended {
		t.Fatalf("winner %s by %s", g.winner, g.reason)
	}
	checkAll(t, tb, check)
	if v := view(tb, "p4"); len(v.Known) != 6 || len(v.Turns) != 6 {
		t.Fatalf("at the end everybody sees everything: %+v", v)
	}

	// The next game deals new roles.
	must(t, tb, "p0", command{"type": "reset"})
	must(t, tb, "p0", command{"type": "start"})
	roles := map[Role]int{}
	for _, p := range g.players {
		roles[p.role]++
	}
	if roles[Crow] != 1 || roles[Smuggler] != 2 || roles[Pilot] != 4 || g.light+g.fog != 0 || len(g.pile) != 17 {
		t.Fatalf("the second game: %v", roles)
	}
	checkAll(t, tb, check)
}
