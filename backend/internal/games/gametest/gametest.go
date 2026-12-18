// Package gametest plays whole games with random moves, to find games that get
// stuck, break their own rules or give away secrets.
package gametest

import (
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"testing"

	"lyingcircles.com/internal/table"
)

const maxSteps = 20000

// New returns a table with players p0, p1, … who are ready to start. p0 is the
// host. Everybody counts as offline, so that the host can move for them. In the
// gallery, v watches as a visitor and s as a spectator, who sees everything.
func New(t *testing.T, kind *table.Kind, players int) *table.Table {
	t.Helper()
	tb, err := table.New([]*table.Kind{kind}, "p0", "Person 0", func(string) bool { return false })
	if err != nil {
		t.Fatal(err)
	}
	if err := Apply(tb, "p0", map[string]any{"type": "setSeats", "count": players}); err != nil {
		t.Fatal(err)
	}
	for i := 1; i < players; i++ {
		if err := tb.Join(fmt.Sprintf("p%d", i), fmt.Sprintf("Person %d", i)); err != nil {
			t.Fatal(err)
		}
	}
	for id, name := range map[string]string{"v": "Visitor", "s": "Spectator"} {
		if err := tb.Enter(id, name); err != nil {
			t.Fatal(err)
		}
	}
	Must(t, tb, "p0", map[string]any{"type": "letSee", "target": "s", "on": true})
	return tb
}

// Apply runs a command given as any value that encodes to JSON.
func Apply(tb *table.Table, actor string, command any) error {
	raw, err := json.Marshal(command)
	if err != nil {
		return err
	}
	return tb.Apply(actor, raw)
}

func Must(t *testing.T, tb *table.Table, actor string, command any) {
	t.Helper()
	if err := Apply(tb, actor, command); err != nil {
		t.Fatalf("%s %+v: %v", actor, command, err)
	}
}

func Fails(t *testing.T, tb *table.Table, actor string, command any) {
	t.Helper()
	if err := Apply(tb, actor, command); err == nil {
		t.Fatalf("%s %+v: expected an error", actor, command)
	} else if !table.IsRuleError(err) {
		t.Fatalf("%s %+v: %v is not meant for people", actor, command, err)
	}
}

// Check looks at what one person gets to see, also in the form it is sent in.
type Check func(p *table.Person, v table.View, raw string)

// Sizes runs play for every number of players a game allows.
func Sizes(t *testing.T, kind *table.Kind, play func(t *testing.T, players int)) {
	for n := kind.Min; n <= kind.Max; n++ {
		t.Run(fmt.Sprint(n), func(t *testing.T) {
			t.Parallel()
			play(t, n)
		})
	}
}

// Play starts a game and moves at random until it has ended. Before each step
// it checks what everybody sees, also in the gallery. In between random people
// try random commands of the given types, which must never break anything.
func Play(t *testing.T, tb *table.Table, types []string, check Check) {
	t.Helper()
	Must(t, tb, "p0", map[string]string{"type": "start"})
	people := tb.Everybody()
	anybody := func() string { return people[rand.IntN(len(people))].ID }
	for range maxSteps {
		for _, p := range people {
			v := tb.ViewFor(p.ID)
			raw, err := json.Marshal(v)
			if err != nil {
				t.Fatal(err)
			}
			check(p, v, string(raw))
		}
		if tb.Stage() == table.Ended {
			return
		}
		waiting := tb.Game().Waiting()
		// While only the clock runs, people can do a lot.
		if len(types) > 0 && (rand.IntN(3) == 0 || len(waiting) == 0 && rand.IntN(40) > 0) {
			actor := anybody()
			spaces := tb.ViewFor(actor).Spaces
			Apply(tb, actor, map[string]any{
				"type": types[rand.IntN(len(types))], "target": anybody(), "on": rand.IntN(3) > 0,
				"index": rand.IntN(5) - 1, "targets": []string{anybody(), anybody()}[:1+rand.IntN(2)],
				"full": rand.IntN(2) == 0, "space": spaces[rand.IntN(len(spaces))].ID,
			})
			continue
		}
		if len(waiting) > 0 {
			Must(t, tb, "p0", map[string]string{"type": "skip", "target": waiting[rand.IntN(len(waiting))]})
		} else if !tb.Game().Deadline().IsZero() {
			tb.Game().Expire()
		} else {
			t.Fatalf("the game waits for nobody: %+v", tb.ViewFor("p0").Game)
		}
	}
	t.Fatalf("the game does not end: %+v", tb.ViewFor("p0").Game)
}
