package council

import (
	"fmt"
	"slices"
	"strings"
	"sync"
	"testing"

	"lyingcircles.com/internal/games/gametest"
	"lyingcircles.com/internal/table"
)

type command map[string]any

var (
	must  = gametest.Must
	fails = gametest.Fails
)

// secrets makes sure that nobody knows more than they should.
func secrets(t *testing.T, tb *table.Table, g *Game) gametest.Check {
	return func(p *table.Person, view table.View, raw string) {
		v := view.Game.(View)
		me := g.player(p.ID)
		if n := len(g.pile) + len(g.dropped) + len(g.hand) + g.light + g.fog; n != lightCards+fogCards {
			t.Fatalf("there are %d decrees", n)
		}
		if tb.Stage() == table.Ended {
			if len(v.Known) != len(g.players)-1 && me != nil || v.Winner == "" {
				t.Fatalf("the end must reveal everything: %s", raw)
			}
			return
		}
		if me == nil {
			want := 0
			if tb.SeesAll(p) {
				want = len(g.players)
			}
			if len(v.Known) != want || v.Role != "" || v.Hand != nil || v.Next != nil || v.Vote != nil || v.Checked != nil {
				t.Fatalf("%s in the gallery sees %s", p.ID, raw)
			}
			return
		}
		small := len(g.players) <= 6
		for _, o := range g.players {
			role, known := v.Known[o.id]
			want := o != me && o.role != Pilot && (me.role == Smuggler || me.role == Crow && small)
			if known != want || known && role != o.role {
				t.Fatalf("%s (%s) knows %q of %s: %s", me.id, me.role, role, o.id, raw)
			}
			if f, ok := v.Checked[o.id]; ok && f != o.role.faction() {
				t.Fatalf("wrong faction for %s", o.id)
			}
		}
		if me.role == Pilot && (strings.Contains(raw, `"crow"`) || strings.Contains(raw, `"smuggler"`)) {
			t.Fatalf("a pilot learns roles: %s", raw)
		}
		holds := me == g.chair && g.phase == Discard || me == g.office && (g.phase == Enact || g.phase == Veto)
		if holds != (v.Hand != nil) {
			t.Fatalf("%s in %s has the hand %v", me.id, g.phase, v.Hand)
		}
		if peeks := me == g.chair && g.phase == Use && g.power == Peek; peeks != (v.Next != nil) {
			t.Fatalf("%s sees the pile: %s", me.id, raw)
		}
		if g.phase == Vote {
			if yes, voted := g.votes[me.id]; voted != (v.Vote != nil) || voted && *v.Vote != yes {
				t.Fatalf("%s sees a wrong vote: %s", me.id, raw)
			}
		}
	}
}

func TestRandomGames(t *testing.T) {
	var mu sync.Mutex
	reasons := map[Reason]int{}
	t.Cleanup(func() { // after all sizes
		if len(reasons) != 4 {
			t.Errorf("not every ending happened: %v", reasons)
		}
	})
	gametest.Sizes(t, Kind(), func(t *testing.T, n int) {
		tb := gametest.New(t, Kind(), n)
		g := tb.Game().(*Game)
		for range 200 / n {
			gametest.Play(t, tb, []string{"nominate", "vote", "discard", "enact", "veto", "answer", "use", "nonsense"}, secrets(t, tb, g))
			mu.Lock()
			reasons[g.reason]++
			mu.Unlock()
			crow := g.players[slices.IndexFunc(g.players, func(p *player) bool { return p.role == Crow })]
			right := map[Reason]bool{
				ByLight:    g.winner == Pilots && g.light == lightToWin,
				ByFog:      g.winner == Smugglers && g.fog == fogToWin,
				ByCrow:     g.winner == Smugglers && g.fog >= crowFrom && g.office == crow,
				ByExpelled: g.winner == Pilots && crow.out,
			}
			if !right[g.reason] {
				t.Fatalf("%s win by %s with %d light and %d fog", g.winner, g.reason, g.light, g.fog)
			}
			must(t, tb, "p0", command{"type": "reset"})
		}
	})
}

func TestRoles(t *testing.T) {
	for n := Kind().Min; n <= Kind().Max; n++ {
		evil := smugglers[n] + 1
		if good := n - evil; smugglers[n] == 0 || good <= evil || good > evil+3 {
			t.Errorf("%d players: %d against %d", n, good, evil)
		}
	}
}

// start returns a game of n in which p0 is the first chair and p1 the crow.
// p2 and whoever else is needed are smugglers. All decrees are fog.
func start(t *testing.T, n int) (*table.Table, *Game) {
	t.Helper()
	tb := gametest.New(t, Kind(), n)
	g := tb.Game().(*Game)
	must(t, tb, "p0", command{"type": "start"})
	for i, p := range g.players {
		switch {
		case i == 1:
			p.role = Crow
		case i >= 2 && i < 2+smugglers[n]:
			p.role = Smuggler
		default:
			p.role = Pilot
		}
	}
	g.seat = n - 1
	for i := range g.pile {
		g.pile[i] = Fog
	}
	g.nextTurn()
	return tb, g
}

// elect lets the current chair propose somebody and everybody vote the same.
func elect(t *testing.T, tb *table.Table, g *Game, office string, yes bool) {
	t.Helper()
	must(t, tb, g.chair.id, command{"type": "nominate", "target": office})
	for _, p := range g.players {
		if !p.out {
			must(t, tb, p.id, command{"type": "vote", "on": yes})
		}
	}
}

// govern lets an elected pair enact the first decree.
func govern(t *testing.T, tb *table.Table, g *Game, office string) {
	t.Helper()
	elect(t, tb, g, office, true)
	must(t, tb, g.chair.id, command{"type": "discard", "index": 0})
	must(t, tb, office, command{"type": "enact", "index": 0})
}

func view(tb *table.Table, id string) View { return tb.ViewFor(id).Game.(View) }

func TestElection(t *testing.T) {
	tb, g := start(t, 7)
	fails(t, tb, "p1", command{"type": "nominate", "target": "p2"})
	fails(t, tb, "p0", command{"type": "nominate", "target": "p0"})
	must(t, tb, "p0", command{"type": "nominate", "target": "p3"})
	for i := range 6 {
		must(t, tb, fmt.Sprintf("p%d", i), command{"type": "vote", "on": i < 3})
	}
	must(t, tb, "p0", command{"type": "vote", "on": false}) // minds can change
	if v := view(tb, "p1"); len(v.Voters) != 6 || len(v.Turns) != 0 || *v.Vote != true {
		t.Errorf("p1 sees %+v", v)
	}
	must(t, tb, "p6", command{"type": "vote", "on": true})
	if last := g.turn(); last.Passed || len(last.Yes) != 3 || g.failed != 1 || g.chair.id != "p1" {
		t.Errorf("after the vote: %+v, chair %s", last, g.chair.id)
	}

	// The chair discards one in secret, the office chooses from the rest.
	elect(t, tb, g, "p3", true)
	fails(t, tb, "p3", command{"type": "enact", "index": 0})
	fails(t, tb, "p1", command{"type": "discard", "index": 3})
	must(t, tb, "p1", command{"type": "discard", "index": 0})
	fails(t, tb, "p3", command{"type": "veto"}) // too early
	must(t, tb, "p3", command{"type": "enact", "index": 1})
	if g.fog != 1 || g.failed != 0 || g.chair.id != "p2" {
		t.Errorf("fog %d, failed %d, chair %s", g.fog, g.failed, g.chair.id)
	}
	fails(t, tb, "p2", command{"type": "nominate", "target": "p1"})
	fails(t, tb, "p2", command{"type": "nominate", "target": "p3"})
	if v := view(tb, "p0"); !slices.Equal(v.Barred, []string{"p1", "p2", "p3"}) {
		t.Errorf("barred: %v", v.Barred)
	}
}

func TestThreeFailedElectionsForceADecree(t *testing.T) {
	tb, g := start(t, 7)
	govern(t, tb, g, "p3")
	for range maxFailed {
		elect(t, tb, g, "p6", false)
	}
	// The second fog decree would bring a power, but not when it is forced.
	if g.fog != 2 || g.failed != 0 || !g.turn().Forced || g.phase != Nominate || g.last[1] != nil {
		t.Errorf("fog %d, failed %d, %+v", g.fog, g.failed, g.turn())
	}
}

func TestPowers(t *testing.T) {
	tb, g := start(t, 7)
	govern(t, tb, g, "p3") // p0
	govern(t, tb, g, "p4") // p1
	if g.power != Check || g.phase != Use {
		t.Fatalf("power %q", g.power)
	}
	fails(t, tb, "p4", command{"type": "use", "target": "p2"})
	fails(t, tb, "p1", command{"type": "use", "target": "p1"})
	must(t, tb, "p1", command{"type": "use", "target": "p2"})
	if f := view(tb, "p1").Checked["p2"]; f != Smugglers || len(view(tb, "p0").Checked) != 0 {
		t.Errorf("p1 learned %q", f)
	}

	govern(t, tb, g, "p5") // p2
	if g.power != Appoint {
		t.Fatalf("power %q", g.power)
	}
	must(t, tb, "p2", command{"type": "use", "target": "p6"})
	if g.chair.id != "p6" {
		t.Errorf("chair %s", g.chair.id)
	}
	govern(t, tb, g, "p4")
	must(t, tb, "p6", command{"type": "use", "target": "p0"})
	if v := view(tb, "p3"); !slices.Equal(v.Out, []string{"p0"}) || strings.Contains(fmt.Sprint(v.Known), "pilot") {
		t.Errorf("p3 sees %+v", v)
	}
	if g.chair.id != "p3" {
		t.Errorf("after an appointed chair it goes on with %s", g.chair.id)
	}
	fails(t, tb, "p3", command{"type": "nominate", "target": "p0"})
	must(t, tb, "p3", command{"type": "nominate", "target": "p5"})
	fails(t, tb, "p0", command{"type": "vote", "on": true})
}

func TestVeto(t *testing.T) {
	tb, g := start(t, 7)
	g.fog = vetoFrom
	elect(t, tb, g, "p3", true)
	must(t, tb, "p0", command{"type": "discard", "index": 0})
	must(t, tb, "p3", command{"type": "veto"})
	fails(t, tb, "p3", command{"type": "enact", "index": 0})
	must(t, tb, "p0", command{"type": "answer", "on": false})
	fails(t, tb, "p3", command{"type": "veto"})
	if v := view(tb, "p3"); v.CanVeto || len(v.Hand) != 2 {
		t.Errorf("p3 sees %+v", v)
	}
	g.refused = false
	must(t, tb, "p3", command{"type": "veto"})
	must(t, tb, "p0", command{"type": "answer", "on": true})
	if g.failed != 1 || g.fog != vetoFrom || !g.turn().Vetoed || g.chair.id != "p1" {
		t.Errorf("failed %d, fog %d, chair %s", g.failed, g.fog, g.chair.id)
	}
}

func TestCrow(t *testing.T) {
	tb, g := start(t, 7)
	g.fog = crowFrom
	elect(t, tb, g, "p1", true)
	if g.winner != Smugglers || g.reason != ByCrow {
		t.Errorf("%s by %s", g.winner, g.reason)
	}

	tb, g = start(t, 7)
	g.fog = crowFrom
	govern(t, tb, g, "p3")
	must(t, tb, "p0", command{"type": "use", "target": "p1"})
	if g.winner != Pilots || g.reason != ByExpelled {
		t.Errorf("%s by %s", g.winner, g.reason)
	}
}

func TestWhoKnowsWhom(t *testing.T) {
	for n, want := range map[int]int{6: 1, 7: 0} {
		tb, _ := start(t, n)
		if got := len(view(tb, "p1").Known); got != want {
			t.Errorf("with %d players the crow knows %d", n, got)
		}
		if got := len(view(tb, "p2").Known); got != smugglers[n] {
			t.Errorf("with %d players a smuggler knows %d", n, got)
		}
	}
}

func TestPeek(t *testing.T) {
	tb, g := start(t, 5)
	g.fog = 2
	govern(t, tb, g, "p3")
	if v := view(tb, "p0"); len(v.Next) != drawn || view(tb, "p3").Next != nil {
		t.Errorf("p0 sees %v", v.Next)
	}
	must(t, tb, "p0", command{"type": "use"})
	if g.chair.id != "p1" {
		t.Errorf("chair %s", g.chair.id)
	}
}

func TestVetoChaosReshufflesBeforeFlipping(t *testing.T) {
	for _, pileLen := range []int{3, 4, 5} {
		tb, g := start(t, 7)
		g.fog = vetoFrom
		g.light = 1
		g.failed = maxFailed - 1
		g.pile = make([]Decree, pileLen)
		for i := range g.pile {
			g.pile[i] = Light
		}
		g.dropped = []Decree{Fog, Light, Fog, Light, Fog}
		elect(t, tb, g, "p3", true)
		must(t, tb, "p0", command{"type": "discard", "index": 0})
		must(t, tb, "p3", command{"type": "veto"})
		must(t, tb, "p0", command{"type": "answer", "on": true})
		if g.failed != 0 || !g.turn().Vetoed || !g.turn().Forced || g.turn().Decree == "" {
			t.Errorf("pileLen=%d: failed=%d turn=%+v", pileLen, g.failed, g.turn())
		}
		if tb.Stage() == table.Running && len(g.pile) < drawn {
			t.Errorf("pileLen=%d: pile shrunk to %d", pileLen, len(g.pile))
		}
	}
}

// Hosts may allow chats and talks only in free time: while the chair proposes
// somebody, not while the council votes or the two in charge choose a decree.
func TestFreeTime(t *testing.T) {
	tb := gametest.New(t, Kind(), 7)
	must(t, tb, "p0", command{"type": "setComm", "comm": map[string]any{
		"playerChat": "anyone", "playerChatWhen": "free", "leaderChatWhen": "never",
		"privateTalk": "invite", "privateTalkWhen": "free",
	}})
	must(t, tb, "p0", command{"type": "start"})
	g := tb.Game().(*Game)
	free := func(want bool) {
		t.Helper()
		if a := tb.ViewFor("p1").Allowed; a.PlayerChat != want || a.PrivateTalk != want {
			t.Errorf("in phase %s: %+v", g.phase, a)
		}
	}
	free(true)
	office := g.players[(slices.Index(g.players, g.chair)+1)%len(g.players)].id
	must(t, tb, g.chair.id, command{"type": "nominate", "target": office})
	free(false)
	for _, p := range g.players {
		must(t, tb, p.id, command{"type": "vote", "on": true})
	}
	free(false)
	must(t, tb, g.chair.id, command{"type": "discard", "index": 0})
	free(false)
	must(t, tb, office, command{"type": "enact", "index": 0})
	if g.phase == Nominate {
		free(true)
	}
}
