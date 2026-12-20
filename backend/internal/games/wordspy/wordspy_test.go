package wordspy

import (
	"slices"
	"strings"
	"testing"

	"lyingcircles.com/internal/games/gametest"
	"lyingcircles.com/internal/table"
	"lyingcircles.com/internal/text"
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
		if tb.Stage() == table.Ended || tb.SeesAll(p) {
			if v.Word != g.word || len(v.AllSpies) != v.Spies {
				t.Fatalf("the end and spectators must reveal everything: %s", raw)
			}
			return
		}
		if me == nil {
			// Visitors may take over a seat, even that of a spy.
			if v.Spy || strings.Contains(raw, g.word.En) || v.AllSpies != nil || v.Options != nil || v.Vote != "" {
				t.Fatalf("the visitor %s sees too much: %s", p.ID, raw)
			}
			return
		}
		if v.Spy != me.spy || me.spy == !v.Word.IsZero() {
			t.Fatalf("%s: spy %v sees %s", p.ID, me.spy, raw)
		}
		guessing := g.phase == Guess && g.caught == me
		if me.spy && !guessing && (strings.Contains(raw, g.word.En) || strings.Contains(raw, g.word.De)) {
			t.Fatalf("the spy %s learns the word %s: %s", p.ID, g.word, raw)
		}
		if v.AllSpies != nil || guessing != (v.Options != nil) || g.phase == Vote && v.Vote != g.ballot[p.ID] {
			t.Fatalf("%s sees too much: %s", p.ID, raw)
		}
		for id, spy := range v.Out {
			if o := g.player(id); !o.out || o.spy != spy {
				t.Fatalf("wrong news about %s: %s", id, raw)
			}
		}
	}
}

func TestRandomGames(t *testing.T) {
	gametest.Sizes(t, Kind(), func(t *testing.T, n int) {
		tb := gametest.New(t, Kind(), n)
		g := tb.Game().(*Game)
		for range 100 / n {
			gametest.Play(t, tb, []string{"done", "cast", "guess", "setTopic", "nonsense"}, secrets(t, tb, g))
			if g.winner != GroupWins && g.winner != SpiesWin {
				t.Fatalf("winner %q", g.winner)
			}
			must(t, tb, "p0", command{"type": "reset"})
		}
	})
}

// start returns a running game of four. The spy is p1 and p0 begins.
func start(t *testing.T) (*table.Table, *Game) {
	t.Helper()
	tb := gametest.New(t, Kind(), 4)
	g := tb.Game().(*Game)
	must(t, tb, "p0", command{"type": "setTopic", "topic": "food"})
	must(t, tb, "p0", command{"type": "start"})
	for i, p := range g.players {
		p.spy = i == 1
	}
	g.first, g.round = 0, 0
	g.nextRound()
	return tb, g
}

func hints(t *testing.T, tb *table.Table, ids ...string) {
	t.Helper()
	for _, id := range ids {
		must(t, tb, id, command{"type": "done"})
	}
}

func vote(t *testing.T, tb *table.Table, votes ...string) {
	t.Helper()
	for _, v := range votes {
		from, to, _ := strings.Cut(v, ">")
		must(t, tb, from, command{"type": "cast", "target": to})
	}
}

func TestSpyIsCaught(t *testing.T) {
	tb, g := start(t)
	if g.theme.En != "Food" {
		t.Errorf("theme %s", g.theme)
	}
	fails(t, tb, "p1", command{"type": "done"})
	fails(t, tb, "p0", command{"type": "cast", "target": "p1"})
	hints(t, tb, "p0", "p1", "p2", "p3")
	fails(t, tb, "p0", command{"type": "cast", "target": "p0"})

	// A tie costs nothing but another round, which somebody else begins.
	vote(t, tb, "p0>p1", "p1>p0", "p2>p1", "p3>p0")
	if g.round != 2 || g.Waiting()[0] != "p1" || len(g.results) != 1 || g.results[0].Out != "" {
		t.Fatalf("after a tie: round %d, waiting for %v", g.round, g.Waiting())
	}
	hints(t, tb, "p1", "p2", "p3", "p0")
	vote(t, tb, "p0>p2", "p0>", "p1>p0", "p2>p1", "p3>p1")
	if g.phase != Vote {
		t.Fatal("p0 has taken the vote back, so it is not over")
	}
	vote(t, tb, "p0>p1")
	if g.phase != Guess || g.caught.id != "p1" {
		t.Fatalf("phase %s", g.phase)
	}
	fails(t, tb, "p0", command{"type": "guess", "index": 0})
	fails(t, tb, "p1", command{"type": "guess", "index": guessOptions})
	if len(g.options) != guessOptions || !slices.Contains(g.options, g.word) {
		t.Errorf("options %v for %s", g.options, g.word)
	}
	wrong := (slices.Index(g.options, g.word) + 1) % guessOptions
	must(t, tb, "p1", command{"type": "guess", "index": wrong})
	if g.winner != GroupWins || tb.Stage() != table.Ended {
		t.Errorf("winner %q", g.winner)
	}
}

func TestSpyGuessesTheWord(t *testing.T) {
	tb, g := start(t)
	hints(t, tb, "p0", "p1", "p2", "p3")
	vote(t, tb, "p0>p1", "p1>p0", "p2>p1", "p3>p1")
	must(t, tb, "p1", command{"type": "guess", "index": slices.Index(g.options, g.word)})
	if g.winner != SpiesWin {
		t.Errorf("winner %q", g.winner)
	}
}

func TestInnocentsGo(t *testing.T) {
	tb, g := start(t)
	hints(t, tb, "p0", "p1", "p2", "p3")
	vote(t, tb, "p0>p2", "p1>p2", "p2>p0", "p3>p2")
	if !slices.Equal(g.Waiting(), []string{"p1"}) || g.round != 2 {
		t.Fatalf("waiting for %v in round %d", g.Waiting(), g.round)
	}
	hints(t, tb, "p1", "p3", "p0") // p2 is out
	fails(t, tb, "p2", command{"type": "cast", "target": "p1"})
	fails(t, tb, "p0", command{"type": "cast", "target": "p2"})
	vote(t, tb, "p0>p3", "p1>p3", "p3>p1")
	if g.winner != SpiesWin {
		t.Error("one spy against one other wins")
	}
}

func TestTopics(t *testing.T) {
	seen := map[string]bool{}
	ids := map[string]bool{}
	for _, topic := range topics {
		if topic.ID == "" || ids[topic.ID] || topic.Name.En == "" || topic.Name.De == "" {
			t.Errorf("topic %q needs a new id and a name in every language", topic.ID)
		}
		ids[topic.ID] = true
		if len(topic.Words) < guessOptions {
			t.Errorf("%s has only %d words", topic.ID, len(topic.Words))
		}
		for _, w := range topic.Words {
			if w.En == "" || w.De == "" {
				t.Errorf("%s needs every language", w)
			}
			for _, s := range []string{"en:" + w.En, "de:" + w.De} {
				if seen[s] {
					t.Errorf("%s is there twice", s)
				}
				seen[s] = true
			}
		}
	}
	tb := gametest.New(t, Kind(), 3)
	g := tb.Game().(*Game)
	fails(t, tb, "p1", command{"type": "setTopic", "topic": "food"})
	fails(t, tb, "p0", command{"type": "setTopic", "topic": "nonsense"})
	must(t, tb, "p0", command{"type": "setTopic", "topic": "food"})
	had := map[text.Text]bool{}
	for range topics[0].Words {
		g.pickWord()
		had[g.word] = true
	}
	if len(had) != len(topics[0].Words) {
		t.Errorf("only %d different words in a row", len(had))
	}
	g.pickWord() // starts over
}

// Hosts may allow chats and talks only in free time, which is while people give
// hints, not while they vote or a spy guesses.
func TestFreeTime(t *testing.T) {
	tb := gametest.New(t, Kind(), 4)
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
	for g.phase == Hints {
		must(t, tb, g.queue[0].id, command{"type": "done"})
	}
	free(false)
}
