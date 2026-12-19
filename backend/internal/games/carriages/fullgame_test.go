package carriages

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

// exchange lets both leaders send the given people over.
func exchange(t *testing.T, tb *table.Table, g *Game, front, rear []string) {
	t.Helper()
	if g.phase != Exchange {
		t.Fatalf("phase %s", g.phase)
	}
	must(t, tb, g.cars[0].leader, command{"type": "choose", "targets": front})
	must(t, tb, g.cars[1].leader, command{"type": "choose", "targets": rear})
}

func inside(g *Game, id string) []string {
	var ids []string
	for _, p := range g.inside(g.cars[slices.IndexFunc(g.cars[:], func(c *car) bool { return c.id == id })]) {
		ids = append(ids, p.ID)
	}
	slices.Sort(ids)
	return ids
}

// A whole game of eleven: four rounds, a stowaway and three compartments.
func TestAFullGame(t *testing.T) {
	tb := gametest.New(t, Kind(), 11)
	g := tb.Game().(*Game)
	check := secrets(t, tb, g)
	must(t, tb, "p0", command{"type": "start"})
	if len(g.plan.minutes) != 4 || !slices.Equal(g.plan.hostages, []int{2, 2, 1, 1}) {
		t.Fatalf("plan for eleven: %+v", g.plan)
	}
	roles := map[Role]int{}
	for _, p := range g.players {
		roles[p.card.Role]++
	}
	if roles[Courier] != 1 || roles[Igniter] != 1 || roles[Stowaway] != 1 || roles[Member] != 8 {
		t.Fatalf("cards for eleven: %v", roles)
	}

	// Make it a known game: p0 carries, p1 ignites, p2 stows away; the even
	// ones start in front, the odd ones in the rear.
	for i, p := range g.players {
		switch i {
		case 0:
			p.card = Card{Escort, Courier}
		case 1:
			p.card = Card{Sparks, Igniter}
		case 2:
			p.card = Card{Nobody, Stowaway}
		default:
			p.card = Card{[]Team{Escort, Sparks}[i%2], Member}
		}
		p.car = g.cars[i%2]
		tb.Put(p.Person, p.car.id)
	}
	checkAll(t, tb, check)

	// Round 1: two meet in a compartment and trade their cards; each carriage
	// elects its leader; everybody is ready early.
	must(t, tb, "p0", command{"type": "move", "space": "front-2"})
	must(t, tb, "p4", command{"type": "move", "space": "front-2"})
	fails(t, tb, "p2", command{"type": "show", "target": "p0"}) // not in the compartment
	must(t, tb, "p0", command{"type": "show", "target": "p4"})
	must(t, tb, "p4", command{"type": "offer", "target": "p0", "full": true, "on": true})
	must(t, tb, "p0", command{"type": "offer", "target": "p4", "full": true, "on": true})
	if view(tb, "p4").Cards["p0"].Role != Courier || view(tb, "p0").Cards["p4"].Role != Member {
		t.Fatal("the trade shows both cards")
	}
	checkAll(t, tb, check)
	for _, id := range []string{"p0", "p2", "p4", "p10"} {
		must(t, tb, id, command{"type": "vote", "target": "p4"})
	}
	for _, id := range []string{"p1", "p3", "p9"} {
		must(t, tb, id, command{"type": "vote", "target": "p1"})
	}
	if v := view(tb, "p6"); v.Leaders["front"] != "p4" || v.Leaders["rear"] != "p1" || v.Votes["p1"] != "" {
		t.Fatalf("leaders %v, votes %v", v.Leaders, v.Votes)
	}
	for _, p := range g.players {
		must(t, tb, p.ID, command{"type": "ready", "on": true})
	}
	if tb.Person("p0").Space != "front" {
		t.Fatal("the exchange brings everybody out of the compartments")
	}
	fails(t, tb, "p0", command{"type": "move", "space": "front-1"})
	exchange(t, tb, g, []string{"p6", "p8"}, []string{"p5", "p7"})

	// Round 2: courier and stowaway go to the rear.
	if g.round != 2 || g.hostages() != 2 {
		t.Fatalf("round %d", g.round)
	}
	g.Expire() // the clock runs out
	exchange(t, tb, g, []string{"p0", "p2"}, []string{"p3", "p9"})
	checkAll(t, tb, check)

	// Rounds 3 and 4: one each.
	g.Expire()
	exchange(t, tb, g, []string{"p10"}, []string{"p6"})
	g.Expire()
	exchange(t, tb, g, []string{"p5"}, []string{"p8"})
	if tb.Stage() != table.Ended {
		t.Fatal("after four rounds the game is over")
	}
	if rear := inside(g, "rear"); !slices.Equal(rear, []string{"p0", "p1", "p10", "p2", "p5"}) {
		t.Fatalf("rear: %v", rear)
	}
	if g.winner != Sparks || !g.stowaway {
		t.Fatalf("courier and igniter end together, with the stowaway: %s %v", g.winner, g.stowaway)
	}
	checkAll(t, tb, check)
	if v := view(tb, "v"); len(v.Cards) != 11 || len(v.Swaps) != 4 || v.Winner != Sparks {
		t.Fatalf("at the end everybody sees everything: %+v", v)
	}

	// The next game deals new cards on the platform.
	must(t, tb, "p0", command{"type": "reset"})
	if tb.Person("p3").Space != table.Hall {
		t.Fatal("back on the platform")
	}
	must(t, tb, "p0", command{"type": "start"})
	if g.round != 1 || len(g.swaps) != 0 || g.winner != "" {
		t.Fatal("the second game starts afresh")
	}
	checkAll(t, tb, check)
}
