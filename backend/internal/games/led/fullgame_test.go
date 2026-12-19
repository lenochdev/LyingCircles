package led

import (
	"slices"
	"strings"
	"testing"

	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
)

// These tests play whole games as a game master would lead them, from the
// lobby over several days and nights to the reveal and the next game, and
// check on the way that nobody learns more than they should.

// talk lets the game master speak with a player alone and leave again.
func talk(t *testing.T, g fixture, id, message string) {
	t.Helper()
	must(t, g, "L", map[string]any{"type": "inviteTalk", "target": id})
	must(t, g, id, map[string]any{"type": "acceptTalk", "target": "L"})
	if message != "" {
		must(t, g, "L", Command{Type: "whisper", Target: id, Text: message})
	}
	must(t, g, "L", map[string]any{"type": "leaveTalk"})
}

// knows reports whether the view of id mentions any of the words.
func knows(g fixture, id string, words ...string) string {
	raw := g.ViewFor(id).json()
	for _, w := range words {
		if strings.Contains(raw, `"`+w+`"`) {
			return w
		}
	}
	return ""
}

func TestAFullGameOfTroubleBrewing(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", Command{Type: "setRoleset", Set: []byte(testBotCScript)})
	ids := []string{"p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"}
	for _, id := range ids {
		if err := g.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	// Five townsfolk, one outsider, one minion, one demon. The drunk thinks
	// they are the monk; the demon gets three good roles to bluff with.
	roles := []string{"washerwoman", "empath", "fortuneteller", "undertaker", "slayer", "drunk", "poisoner", "imp"}
	must(t, g, "L", Command{Type: "deal", Roles: roles})
	for i, id := range ids {
		must(t, g, "L", Command{Type: "assign", Target: id, Role: roles[i]})
	}
	must(t, g, "L", Command{Type: "assign", Target: "p6", Role: "drunk", Shown: "monk"})
	must(t, g, "L", Command{Type: "setBluffs", Roles: []string{"chef", "mayor", "virgin"}})
	must(t, g, "L", Command{Type: "addMarker", Target: "p2", Role: "fortuneteller", Text: "Red herring"})
	must(t, g, "L", Command{Type: "start"})

	evil := []string{"imp", "poisoner", "drunk", "Red herring", "chef"}
	for _, id := range []string{"p1", "p2", "p6"} {
		if w := knows(g, id, evil...); w != "" {
			t.Fatalf("%s knows %q at the start", id, w)
		}
	}
	if r := g.ViewFor("p6").Game.Role; r != "monk" {
		t.Fatalf("the drunk believes to be %q", r)
	}
	if g.ViewFor("p8").Game.Role != "imp" || g.ViewFor("p7").Game.Role != "poisoner" {
		t.Fatal("the evil team knows its roles")
	}

	// First night: the minion and the demon learn of each other, the demon
	// its bluffs; the others get their information. Nobody notices whom the
	// game master speaks with.
	quiet := g.ViewFor("p1").json()
	talk(t, g, "p7", "Your demon is Person p8.")
	talk(t, g, "p8", "Your minion is Person p7. Not in play: chef, mayor, virgin.")
	must(t, g, "L", Command{Type: "addMarker", Target: "p2", Role: "poisoner", Text: "Poisoned"})
	if g.ViewFor("p1").json() != quiet {
		t.Fatal("p1 notices what happens at night")
	}
	talk(t, g, "p1", "Person p4 or Person p5 is the undertaker.")
	talk(t, g, "p2", "0")
	talk(t, g, "p3", "")
	if m := g.ViewFor("p8").Game.Messages; len(m) == 0 || !strings.Contains(m[len(m)-1].Text, "chef") {
		t.Fatalf("the demon must have read its bluffs: %+v", m)
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Night})

	// Day 1: private talks, a raised hand, two nominations and an execution.
	must(t, g, "p1", map[string]any{"type": "inviteTalk", "target": "p2"})
	must(t, g, "p2", map[string]any{"type": "acceptTalk", "target": "p1"})
	must(t, g, "p1", map[string]any{"type": "sendTalk", "text": "I am the washerwoman."})
	if c := g.ViewFor("p2").TalkChat; len(c) != 1 {
		t.Fatalf("p2 must read the talk: %+v", c)
	}
	must(t, g, "p2", map[string]any{"type": "leaveTalk"})
	must(t, g, "p3", map[string]any{"type": "hand", "on": true})
	must(t, g, "L", Command{Type: "openNominations", On: true})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p7"})
	for _, id := range []string{"p1", "p2", "p3", "p4", "p5"} {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "startVote", Seconds: 3})
	for range ids {
		must(t, g, "L", Command{Type: "stepVote"})
	}
	if n := g.ViewFor("p8").Game.Nominations[0]; n.Open || n.Votes != 5 || n.Needed != 4 {
		t.Fatalf("first vote: %+v", n)
	}
	must(t, g, "L", Command{Type: "nominate", By: "p7", Target: "p3"})
	must(t, g, "p7", Command{Type: "raiseHand", On: true})
	must(t, g, "p8", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "closeVote"})
	if c := g.ViewFor("p1").Game.Candidate; c != "p7" {
		t.Fatalf("candidate = %q", c)
	}
	must(t, g, "L", Command{Type: "execute"})
	if p := g.ViewFor("p1").Game.Players["p7"]; p.Alive || p.GhostVotes != 1 || p.Role != "" {
		t.Fatalf("the executed poisoner: %+v", p)
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Day})

	// Night 2: the demon kills the slayer, which nobody sees before dawn.
	talk(t, g, "p8", "")
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	if !g.ViewFor("p1").Game.Players["p5"].Alive {
		t.Fatal("the death must wait for the morning")
	}
	talk(t, g, "p4", "Person p7 was the poisoner.")
	must(t, g, "L", Command{Type: "removeMarker", Target: "p2", Role: "poisoner", Text: "Poisoned"})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if g.ViewFor("p1").Game.Players["p5"].Alive {
		t.Fatal("in the morning p5 is dead")
	}

	// Day 2: the dead slayer spends their ghost vote, the demon is executed.
	must(t, g, "L", Command{Type: "nominate", By: "p2", Target: "p8"})
	for _, id := range []string{"p1", "p2", "p3", "p4", "p5", "p6"} {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	if g.ViewFor("p1").Game.Candidate != "p8" {
		t.Fatalf("candidate = %q", g.ViewFor("p1").Game.Candidate)
	}
	if g.ViewFor("p5").Game.Players["p5"].GhostVotes != 0 || g.ViewFor("p7").Game.Players["p7"].GhostVotes != 1 {
		t.Fatal("p5 has spent their ghost vote, p7 still has one")
	}
	must(t, g, "L", Command{Type: "execute"})
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})

	// The reveal: one role after another, then the winner.
	if v := g.ViewFor("p1").Game; v.Winner != "" || knows(g, "p1", "imp") != "" {
		t.Fatalf("the reveal must come first: %+v", v)
	}
	must(t, g, "L", Command{Type: "unveil", Target: "p8"})
	must(t, g, "L", Command{Type: "unveil"})
	v := g.ViewFor("p1").Game
	if v.Winner != roleset.Good || v.Players["p6"].Role != "drunk" || len(v.Bluffs) != 3 {
		t.Fatalf("after the reveal: %+v", v)
	}

	// The next game starts afresh with the same people.
	must(t, g, "L", map[string]any{"type": "reset"})
	if w := knows(g, "p1", "imp", "drunk", "washerwoman"); w != "" {
		t.Fatalf("after the reset p1 still knows %q", w)
	}
	must(t, g, "L", Command{Type: "deal", Roles: roles})
	must(t, g, "L", Command{Type: "start"})
	if g.Stage() != table.Running || g.ViewFor("p1").Game.Role == "" {
		t.Fatal("the second game must start with new roles")
	}
}

func TestAFullGameOfWerewolves(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", map[string]string{"type": "pick", "game": "werwoelfe"})
	g.Game = g.Table.Game().(*Game)
	ids := []string{"p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"}
	roles := []string{"werwolf", "werwolf", "seherin", "heilerin", "jaegerin", "dorfbewohner", "dorfbewohner", "dorfbewohner"}
	for i, id := range ids {
		if err := g.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
		must(t, g, "L", Command{Type: "assign", Target: id, Role: roles[i]})
	}
	must(t, g, "L", Command{Type: "start"})
	if w := knows(g, "p3", "werwolf"); w != "" {
		t.Fatal("the seer must not know the wolves")
	}

	// Night 1: the pack wakes in its den and picks the victim; the seer and
	// the healer are spoken with alone.
	quiet := g.ViewFor("p6").json()
	must(t, g, "L", Command{Type: "wake", Group: "rudel"})
	if g.space("p1") != g.space("p2") || g.space("p1") == table.Hall {
		t.Fatal("the pack must be together in its den")
	}
	if g.ViewFor("p6").json() != quiet {
		t.Fatal("the village notices the pack")
	}
	must(t, g, "L", Command{Type: "setAlive", Target: "p6", On: false})
	must(t, g, "L", Command{Type: "sleep", Group: "rudel"})
	talk(t, g, "p3", "Person p1 is a werewolf.")
	talk(t, g, "p4", "")
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if p := g.ViewFor("p8").Game.Players["p6"]; p.Alive || p.Role != "dorfbewohner" {
		t.Fatalf("in the morning the victim is out and revealed: %+v", p)
	}
	if !slices.Contains(g.ViewFor("p1").Game.Allies, "p2") {
		t.Fatal("the wolves know each other")
	}

	// Day 1: everybody votes at the same time; the wolf goes.
	must(t, g, "L", Command{Type: "openPoll"})
	votes := map[string]string{"p1": "p3", "p2": "p3", "p3": "p1", "p4": "p1", "p5": "p1", "p7": "p1", "p8": "p1"}
	for id, target := range votes {
		must(t, g, id, Command{Type: "cast", Target: target})
	}
	fails(t, g, "p6", Command{Type: "cast", Target: "p1"}) // out
	must(t, g, "L", Command{Type: "closeVote"})
	if c := g.ViewFor("p3").Game.Candidate; c != "p1" {
		t.Fatalf("candidate = %q", c)
	}
	must(t, g, "L", Command{Type: "execute"})
	if p := g.ViewFor("p3").Game.Players["p1"]; p.Alive || p.Role != "werwolf" {
		t.Fatalf("the banished wolf is revealed: %+v", p)
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Day})

	// Night 2: the last wolf takes the hunter, who takes the wolf along.
	must(t, g, "L", Command{Type: "wake", Group: "rudel"})
	if g.space("p1") != table.Hall {
		t.Fatal("the dead wolf sleeps")
	}
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "sleep", Group: "rudel"})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "setAlive", Target: "p2", On: false})
	if p := g.ViewFor("p3").Game.Players["p2"]; p.Alive || p.Role != "werwolf" {
		t.Fatalf("the hunter's shot: %+v", p)
	}
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	must(t, g, "L", Command{Type: "unveil"})
	if v := g.ViewFor("p3").Game; v.Winner != roleset.Good || v.Players["p4"].Role != "heilerin" {
		t.Fatalf("after the reveal: %+v", v)
	}
	must(t, g, "L", map[string]any{"type": "reset"})
	if g.Stage() != table.Lobby {
		t.Fatal("back in the lobby")
	}
}
