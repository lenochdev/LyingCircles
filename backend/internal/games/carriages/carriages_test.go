package carriages

import (
	"slices"
	"strings"
	"testing"
	"time"

	"lyingcircles.com/internal/games/gametest"
	"lyingcircles.com/internal/table"
)

type command map[string]any

var (
	must  = gametest.Must
	fails = gametest.Fails
)

// secrets makes sure that nobody knows more than they were shown.
func secrets(t *testing.T, tb *table.Table, g *Game) gametest.Check {
	return func(p *table.Person, view table.View, raw string) {
		v := view.Game.(View)
		me := g.player(p.ID)
		if tb.Stage() == table.Ended || tb.SeesAll(p) {
			if len(v.Cards) != len(g.players) || tb.Stage() == table.Ended && v.Winner == "" {
				t.Fatalf("the end and spectators must reveal everything: %s", raw)
			}
			return
		}
		if me == nil {
			for _, role := range []Role{Courier, Igniter, Stowaway} {
				if v.Card != nil || len(v.Cards) > 0 || len(v.Votes) > 0 || strings.Contains(raw, `"`+string(role)+`"`) {
					t.Fatalf("the visitor %s sees too much: %s", p.ID, raw)
				}
			}
			if p.Space != table.Hall {
				t.Fatalf("the visitor %s must stay on the platform, not %q", p.ID, p.Space)
			}
			for _, o := range view.People {
				if g.player(o.ID) != nil && o.Space != "" {
					t.Fatalf("the visitor %s knows the compartment of %s: %s", p.ID, o.ID, raw)
				}
			}
			return
		}
		sizes := map[*car]int{}
		for _, o := range g.players {
			sizes[o.car]++
			if o.Space != o.car.id && !strings.HasPrefix(o.Space, o.car.id+"-") {
				t.Fatalf("%s is in %s but belongs to %s", o.ID, o.Space, o.car.id)
			}
			card, known := v.Cards[o.ID]
			if want := me.seen[o.ID]; known != (want != 0) || card.Role != "" && want != full {
				t.Fatalf("%s knows %+v of %s: %s", me.ID, card, o.ID, raw)
			}
			if _, offered := v.Offers[o.ID]; offered && o.offers[me.ID] == 0 {
				t.Fatalf("wrong offer: %s", raw)
			}
		}
		if d := sizes[g.cars[0]] - sizes[g.cars[1]]; d < -1 || d > 1 {
			t.Fatalf("carriages have %v people", sizes)
		}
		for _, o := range view.People {
			if g.player(o.ID) == nil {
				if o.Space != "" && o.Space != p.Space {
					t.Fatalf("%s knows where %s in the gallery is: %s", me.ID, o.ID, raw)
				}
				continue
			}
			if o.Space != "" && g.player(o.ID).car != me.car {
				t.Fatalf("%s knows the compartment of %s: %s", me.ID, o.ID, raw)
			}
		}
		for voter := range v.Votes {
			if g.player(voter).car != me.car {
				t.Fatalf("%s sees votes of the other carriage: %s", me.ID, raw)
			}
		}
		for _, role := range []Role{Courier, Igniter, Stowaway} {
			known := me.card.Role == role
			for id, l := range me.seen {
				known = known || l == full && g.player(id).card.Role == role
			}
			if !known && strings.Contains(raw, `"`+string(role)+`"`) {
				t.Fatalf("%s learns who is %s: %s", me.ID, role, raw)
			}
		}
	}
}

func TestRandomGames(t *testing.T) {
	gametest.Sizes(t, Kind(), func(t *testing.T, n int) {
		tb := gametest.New(t, Kind(), n)
		g := tb.Game().(*Game)
		for range 100 / n {
			gametest.Play(t, tb, []string{"move", "ready", "vote", "show", "offer", "choose", "setPace", "nonsense"}, secrets(t, tb, g))
			where := map[Role]*car{}
			for _, p := range g.players {
				where[p.card.Role] = p.car
			}
			if together := where[Courier] == where[Igniter]; together != (g.winner == Sparks) || len(g.swaps) != len(g.plan.minutes) {
				t.Fatalf("winner %s after %d exchanges", g.winner, len(g.swaps))
			}
			if g.stowaway != (n%2 == 1 && where[Stowaway] == where[Courier]) {
				t.Fatal("wrong result for the stowaway")
			}
			must(t, tb, "p0", command{"type": "reset"})
			if !g.Deadline().IsZero() || tb.Person("p0").Space != table.Hall {
				t.Fatal("the lobby must not have a clock")
			}
		}
	})
}

// start returns a game in which p0, p1 and p2 are in front and the others in
// the rear. p0 is the courier and p3 the igniter.
func start(t *testing.T) (*table.Table, *Game) {
	t.Helper()
	tb := gametest.New(t, Kind(), 6)
	g := tb.Game().(*Game)
	must(t, tb, "p0", command{"type": "start"})
	cards := []Card{{Escort, Courier}, {Escort, Member}, {Sparks, Member}, {Sparks, Igniter}, {Sparks, Member}, {Escort, Member}}
	for i, p := range g.players {
		p.card, p.car = cards[i], g.cars[i/3]
		tb.Put(p.Person, p.car.id)
	}
	return tb, g
}

func view(tb *table.Table, id string) View { return tb.ViewFor(id).Game.(View) }

func TestCards(t *testing.T) {
	tb, _ := start(t)
	fails(t, tb, "p0", command{"type": "show", "target": "p3"}) // other carriage
	fails(t, tb, "p0", command{"type": "show", "target": "p0"})
	must(t, tb, "p0", command{"type": "show", "target": "p1"})
	if got := view(tb, "p1").Cards["p0"]; got != (Card{Team: Escort}) {
		t.Errorf("p1 sees %+v", got)
	}
	if v := view(tb, "p0"); len(v.Cards) != 0 || v.Shown["p1"] {
		t.Errorf("p0 sees %+v", v)
	}
	must(t, tb, "p0", command{"type": "show", "target": "p1", "full": true})
	must(t, tb, "p0", command{"type": "show", "target": "p1"}) // nobody forgets
	if got := view(tb, "p1").Cards["p0"]; got != (Card{Escort, Courier}) {
		t.Errorf("p1 sees %+v", got)
	}

	// Trades need both, and the same kind.
	must(t, tb, "p1", command{"type": "offer", "target": "p2", "full": true, "on": true})
	must(t, tb, "p2", command{"type": "offer", "target": "p1", "on": true})
	if v := view(tb, "p2"); len(v.Cards) != 0 || !v.Offers["p1"] {
		t.Errorf("p2 sees %+v", v)
	}
	must(t, tb, "p2", command{"type": "offer", "target": "p1", "full": true, "on": true})
	if a, b := view(tb, "p1"), view(tb, "p2"); a.Cards["p2"].Role != Member || b.Cards["p1"].Role != Member || len(a.Offers)+len(b.Offers)+len(a.Offered) != 0 {
		t.Errorf("after the trade: %+v %+v", a, b)
	}

	// Who leaves takes the offer along.
	must(t, tb, "p0", command{"type": "offer", "target": "p2", "on": true})
	must(t, tb, "p0", command{"type": "move", "space": "front-1"})
	fails(t, tb, "p0", command{"type": "show", "target": "p2"})
	if v := view(tb, "p2"); len(v.Offers) != 0 {
		t.Errorf("offers: %v", v.Offers)
	}
}

func TestExchange(t *testing.T) {
	tb, g := start(t)
	fails(t, tb, "p0", command{"type": "move", "space": "rear"})
	fails(t, tb, "p0", command{"type": "move", "space": "rear-1"})
	fails(t, tb, "p0", command{"type": "move", "space": table.ChamberPrefix + "p0"})
	must(t, tb, "p1", command{"type": "move", "space": "front-2"})
	fails(t, tb, "p1", command{"type": "lock", "space": "front-2", "on": true}) // compartments have no locks
	must(t, tb, "p0", command{"type": "move", "space": "front-2"})
	must(t, tb, "p0", command{"type": "move", "space": "front"})

	fails(t, tb, "p0", command{"type": "vote", "target": "p3"})
	must(t, tb, "p0", command{"type": "vote", "target": "p0"})
	must(t, tb, "p1", command{"type": "vote", "target": "p2"})
	if g.cars[0].leader != "p0" {
		t.Error("a tie must not change who leads")
	}
	must(t, tb, "p2", command{"type": "vote", "target": "p2"})
	if v := view(tb, "p3"); v.Leaders["front"] != "p2" || len(v.Votes) != 0 {
		t.Errorf("p3 sees %+v", v)
	}
	fails(t, tb, "p2", command{"type": "choose", "targets": []string{"p0"}})

	for _, p := range g.players {
		must(t, tb, p.ID, command{"type": "ready", "on": true})
	}
	if g.phase != Exchange || tb.Person("p1").Space != "front" || g.cars[1].leader == "" {
		t.Fatalf("phase %s, p1 in %s", g.phase, tb.Person("p1").Space)
	}
	fails(t, tb, "p1", command{"type": "move", "space": "front-2"})
	fails(t, tb, "p1", command{"type": "vote", "target": "p1"})
	fails(t, tb, "p0", command{"type": "choose", "targets": []string{"p1"}})
	for _, wrong := range [][]string{nil, {"p2"}, {"p3"}, {"p0", "p1"}, {"?"}} {
		fails(t, tb, "p2", command{"type": "choose", "targets": wrong})
	}
	must(t, tb, "p2", command{"type": "choose", "targets": []string{"p0"}})
	fails(t, tb, "p2", command{"type": "choose", "targets": []string{"p1"}})
	if tb.Person("p0").Space != "front" || !slices.Equal(g.Waiting(), []string{g.cars[1].leader}) {
		t.Error("nobody leaves before both have chosen")
	}
	must(t, tb, "p0", command{"type": "skip", "target": g.cars[1].leader})
	if tb.Person("p0").Space != "rear" || g.round != 2 || g.cars[0].votes["p0"] != "" {
		t.Errorf("p0 is in %s in round %d", tb.Person("p0").Space, g.round)
	}
}

func TestClock(t *testing.T) {
	tb, g := start(t)
	if left := time.Until(g.Deadline()); left > 4*time.Minute || left < 3*time.Minute {
		t.Errorf("first round: %v", left)
	}
	for range g.plan.minutes {
		g.Expire()
		if left := time.Until(g.Deadline()); g.phase != Exchange || left > exchangeTime {
			t.Fatalf("phase %s with %v left", g.phase, left)
		}
		g.Expire()
	}
	if tb.Stage() != table.Ended || !g.Deadline().IsZero() {
		t.Error("the game must be over")
	}
	must(t, tb, "p0", command{"type": "reset"})
	fails(t, tb, "p1", command{"type": "setPace", "pace": "short"})
	must(t, tb, "p0", command{"type": "setPace", "pace": "short"})
	must(t, tb, "p0", command{"type": "start"})
	if left := time.Until(g.Deadline()); left > 2*time.Minute {
		t.Errorf("a short first round: %v", left)
	}
}

func TestGalleryIsolationNoSpuriousGongAndNoSetComm(t *testing.T) {
	tb := gametest.New(t, Kind(), 6)
	if err := tb.Enter("guest", "Guest"); err != nil {
		t.Fatal(err)
	}
	fails(t, tb, "p0", command{
		"type": "setComm",
		"comm": map[string]any{"playerChat": "anyone", "playerChatWhen": "always", "leaderChatWhen": "never", "privateTalk": "invite", "privateTalkWhen": "always"},
	})
	must(t, tb, "p0", command{"type": "start"})
	if tb.ViewFor("p0").Calls != 0 {
		t.Errorf("start rang the gong %d times", tb.ViewFor("p0").Calls)
	}
	if got := tb.Person("guest").Space; got != table.Hall {
		t.Errorf("visitor space = %q, want %q", got, table.Hall)
	}
	must(t, tb, "p1", command{"type": "stand"})
	watcher := tb.Handovers()[0].To
	if got := tb.Person(watcher).Space; got != table.Hall {
		t.Errorf("stood-up player space = %q, want %q", got, table.Hall)
	}
}

// A round ends early once everybody is ready. Hosts can go on for those who
// are gone, such as a seat that nobody has taken over.
func TestReadyForThoseWhoAreGone(t *testing.T) {
	tb, g := start(t)
	must(t, tb, "p3", command{"type": "stand"})
	for _, p := range g.players {
		if p.ID != "p3" {
			must(t, tb, p.ID, command{"type": "ready", "on": true})
		}
	}
	if g.phase != Talk || !slices.Equal(g.Waiting(), []string{"p3"}) {
		t.Fatalf("phase %s, waiting for %v", g.phase, g.Waiting())
	}
	fails(t, tb, "p1", command{"type": "skip", "target": "p3"})
	must(t, tb, "p0", command{"type": "skip", "target": "p3"})
	if g.phase != Exchange {
		t.Errorf("phase %s", g.phase)
	}
}
