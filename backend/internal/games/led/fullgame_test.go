package led

import (
	"fmt"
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
	talkBy(t, g, "L", id, message)
}

// talkBy is talk for one of several game masters.
func talkBy(t *testing.T, g fixture, leader, id, message string) {
	t.Helper()
	must(t, g, leader, map[string]any{"type": "inviteTalk", "target": id})
	must(t, g, id, map[string]any{"type": "acceptTalk", "target": leader})
	if message != "" {
		must(t, g, leader, Command{Type: "whisper", Target: id, Text: message})
	}
	must(t, g, leader, map[string]any{"type": "leaveTalk"})
}

// ballotVotes lets players vote in a ballot, given as "voter>target".
func ballotVotes(t *testing.T, g fixture, votes ...string) {
	t.Helper()
	for _, v := range votes {
		from, to, _ := strings.Cut(v, ">")
		must(t, g, from, Command{Type: "cast", Target: to})
	}
}

// dealt deals the roles and returns who got which, as the game master sees it.
func dealt(t *testing.T, g fixture, roles []string) map[string][]string {
	t.Helper()
	must(t, g, "L", Command{Type: "deal", Roles: roles})
	return holders(g)
}

// holders tells who has which role, as the game masters see it.
func holders(g fixture) map[string][]string {
	who := map[string][]string{}
	for id, p := range g.ViewFor("L").Game.Players {
		who[p.Role] = append(who[p.Role], id)
	}
	for _, ids := range who {
		slices.Sort(ids)
	}
	return who
}

// suggested checks that the roles fit the set's suggestion for their number.
func suggested(t *testing.T, g fixture, roles []string) {
	t.Helper()
	counts := map[string]int{}
	for _, r := range roles {
		counts[g.set.Role(r).Group]++
	}
	want := g.set.Setup[len(roles)]
	for group, n := range want {
		if counts[group] != n {
			t.Fatalf("%d players: %d of %s, the set suggests %v", len(roles), counts[group], group, want)
		}
	}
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

func TestAFullGameWithManyRoles(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", Command{Type: "setRoleset", Set: []byte(testScript)})
	ids := []string{"p1", "p2", "p3", "p4", "p5", "p6", "p7", "p8"}
	for _, id := range ids {
		if err := g.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	// Five citizens, one outsider, one helper, one leader. The dreamer gets the
	// guard, and the game master marks it with a reminder in the notes; the
	// leader gets three good roles to bluff with. The game master puts them
	// in the order above, which everybody sees.
	roles := []string{"zeugin", "spuerer", "wahrsager", "totengraeber", "schuetze", "waechter", "giftmischer", "anfuehrer"}
	byHandRoles(t, g, "L", ids, roles...)
	if v := g.ViewFor("p1").Game; !slices.Contains(v.Modifiers, byHand) {
		t.Fatalf("p1 does not see that roles were set by hand: %v", v.Modifiers)
	}
	must(t, g, "L", Command{Type: "addMarker", Target: "p6", Role: "traeumer", Text: "Is the traeumer"})
	must(t, g, "L", Command{Type: "setBluffs", Roles: []string{"koch", "vorsteher", "unschuld"}})
	must(t, g, "L", Command{Type: "addMarker", Target: "p2", Role: "wahrsager", Text: "Red herring"})
	begin(t, g, "L")

	evil := []string{"anfuehrer", "giftmischer", "traeumer", "Red herring", "koch"}
	for _, id := range []string{"p1", "p2", "p6"} {
		if w := knows(g, id, evil...); w != "" {
			t.Fatalf("%s knows %q at the start", id, w)
		}
	}
	if r := g.ViewFor("p6").Game.Role; r != "waechter" {
		t.Fatalf("the traeumer believes to be %q", r)
	}
	if g.ViewFor("p8").Game.Role != "anfuehrer" || g.ViewFor("p7").Game.Role != "giftmischer" {
		t.Fatal("the evil team knows its roles")
	}

	// First night: the helper and the leader learn of each other, the leader
	// its bluffs; the others get their information. Nobody notices whom the
	// game master speaks with.
	quiet := g.ViewFor("p1").json()
	talk(t, g, "p7", "Your leader is Person p8.")
	talk(t, g, "p8", "Your helper is Person p7. Not in play: koch, vorsteher, unschuld.")
	must(t, g, "L", Command{Type: "addMarker", Target: "p2", Role: "giftmischer", Text: "Poisoned"})
	if g.ViewFor("p1").json() != quiet {
		t.Fatal("p1 notices what happens at night")
	}
	talk(t, g, "p1", "Person p4 or Person p5 is the totengraeber.")
	talk(t, g, "p2", "0")
	talk(t, g, "p3", "")
	if m := g.ViewFor("p8").Game.Messages; len(m) == 0 || !strings.Contains(m[len(m)-1].Text, "koch") {
		t.Fatalf("the leader must have read its bluffs: %+v", m)
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Night})

	// Day 1: private talks, a raised hand, two nominations and an execution.
	must(t, g, "p1", map[string]any{"type": "inviteTalk", "target": "p2"})
	must(t, g, "p2", map[string]any{"type": "acceptTalk", "target": "p1"})
	must(t, g, "p1", map[string]any{"type": "sendTalk", "text": "I am the zeugin."})
	if c := g.ViewFor("p2").TalkChat; len(c) != 1 {
		t.Fatalf("p2 must read the talk: %+v", c)
	}
	must(t, g, "p2", map[string]any{"type": "leaveTalk"})
	must(t, g, "p3", map[string]any{"type": "hand", "on": true})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p7"})
	for _, id := range []string{"p1", "p2", "p3", "p4", "p5"} {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "startVote", Seconds: 3})
	for range ids {
		countNext(t, g)
	}
	if n := g.ViewFor("p8").Game.Nominations[0]; n.Open || n.Votes != 5 || n.Needed != 4 {
		t.Fatalf("first vote: %+v", n)
	}
	accept(t, g)
	if need := g.ViewFor("p8").Game.VotesNeeded; need != 6 {
		t.Fatalf("the next nomination needs one vote more, 6, not %d", need)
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
		t.Fatalf("the executed giftmischer: %+v", p)
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Day})

	// Night 2: the leader kills the schuetze, which nobody sees before dawn.
	talk(t, g, "p8", "")
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	if !g.ViewFor("p1").Game.Players["p5"].Alive {
		t.Fatal("the death must wait for the morning")
	}
	talk(t, g, "p4", "Person p7 was the giftmischer.")
	must(t, g, "L", Command{Type: "removeMarker", Target: "p2", Role: "giftmischer", Text: "Poisoned"})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if g.ViewFor("p1").Game.Players["p5"].Alive {
		t.Fatal("in the morning p5 is dead")
	}

	// Day 2: the dead schuetze spends their ghost vote, the leader is executed.
	must(t, g, "L", Command{Type: "nominate", By: "p2", Target: "p8"})
	for _, id := range []string{"p1", "p2", "p3", "p4", "p5", "p6"} {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	accept(t, g)
	if g.ViewFor("p1").Game.Candidate != "p8" {
		t.Fatalf("candidate = %q", g.ViewFor("p1").Game.Candidate)
	}
	if g.ViewFor("p5").Game.Players["p5"].GhostVotes != 0 || g.ViewFor("p7").Game.Players["p7"].GhostVotes != 1 {
		t.Fatal("p5 has spent their ghost vote, p7 still has one")
	}
	must(t, g, "L", Command{Type: "execute"})
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})

	// The reveal: one role after another, then the winner.
	if v := g.ViewFor("p1").Game; v.Winner != "" || knows(g, "p1", "anfuehrer") != "" {
		t.Fatalf("the reveal must come first: %+v", v)
	}
	must(t, g, "L", Command{Type: "unveil", Target: "p8"})
	must(t, g, "L", Command{Type: "unveil"})
	v := g.ViewFor("p1").Game
	if v.Winner != roleset.Good || v.Players["p6"].Role != "waechter" || len(v.Bluffs) != 0 {
		t.Fatalf("after the reveal: %+v", v)
	}

	// Back in the lobby, the last game stays on view until the next is dealt,
	// which starts afresh with the same people.
	must(t, g, "L", map[string]any{"type": "reset"})
	if w := knows(g, "p1", "anfuehrer", "traeumer", "zeugin"); w == "" {
		t.Fatal("the last game must stay on view in the lobby")
	}
	must(t, g, "L", Command{Type: "deal", Roles: roles})
	if w := knows(g, "p1", "anfuehrer", "traeumer", "zeugin"); w != "" {
		t.Fatalf("after dealing again p1 still knows %q", w)
	}
	begin(t, g, "L")
	if g.Stage() != table.Running || g.ViewFor("p1").Game.Role == "" {
		t.Fatal("the second game must start with new roles")
	}
}

func TestAFullGameOfVampires(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", map[string]string{"type": "pick", "game": "vampire"})
	g.Game = g.Table.Game().(*Game)
	ids := joinPlayers(t, g, 8)
	byHandRoles(t, g, "L", ids, "vampir", "vampir", "seherin", "heilerin", "jaegerin", "dorfbewohner", "dorfbewohner", "dorfbewohner")
	begin(t, g, "L")
	if w := knows(g, "p3", "vampir"); w != "" {
		t.Fatal("the seer must not know the wolves")
	}

	// Night 1: the clan wakes in its den and picks the victim; the seer and
	// the healer are spoken with alone.
	quiet := g.ViewFor("p6").json()
	must(t, g, "L", Command{Type: "wake", Group: "clan"})
	if g.space("p1") != g.space("p2") || g.space("p1") == table.Hall {
		t.Fatal("the clan must be together in its den")
	}
	if g.ViewFor("p6").json() != quiet {
		t.Fatal("the village notices the clan")
	}
	must(t, g, "L", Command{Type: "setAlive", Target: "p6", On: false})
	must(t, g, "L", Command{Type: "sleep", Group: "clan"})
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
	if p := g.ViewFor("p3").Game.Players["p1"]; p.Alive || p.Role != "vampir" {
		t.Fatalf("the banished wolf is revealed: %+v", p)
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Day})

	// Night 2: the last wolf takes the hunter, who takes the wolf along.
	must(t, g, "L", Command{Type: "wake", Group: "clan"})
	if g.space("p1") != table.Hall {
		t.Fatal("the dead wolf sleeps")
	}
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "sleep", Group: "clan"})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "setAlive", Target: "p2", On: false})
	if p := g.ViewFor("p3").Game.Players["p2"]; p.Alive || p.Role != "vampir" {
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

// A typical evening: two game masters, twelve players and somebody watching.
func TestAFullGameOfTheObservatory(t *testing.T) {
	g := newTable(t)
	if err := g.Enter("M", "Mira"); err != nil {
		t.Fatal(err)
	}
	must(t, g, "L", Command{Type: "promote", Target: "M"})
	var ids []string
	for i := range 12 {
		id := fmt.Sprintf("p%02d", i+1)
		if err := g.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
		ids = append(ids, id)
	}
	if err := g.Enter("v", "Visitor"); err != nil {
		t.Fatal(err)
	}
	roles := []string{
		"kartografin", "protokollant", "astronomin", "laternentraegerin", "linsenschleifer", "pendelleserin", "sternbilddeuterin",
		"schuldner", "glasblaeserin",
		"nebelmacherin", "souffleuse",
		"vakuum",
	}
	suggested(t, g, roles)
	// The game master puts them in the order above, so that the story below
	// works out every time: the first is a plain observer.
	byHandRoles(t, g, "L", ids, roles...)
	if v := g.ViewFor("v").Game; !slices.Contains(v.Modifiers, byHand) {
		t.Fatalf("the visitor does not see that roles were set by hand: %v", v.Modifiers)
	}
	who := holders(g)
	void, fog, prompter := who["vakuum"][0], who["nebelmacherin"][0], who["souffleuse"][0]
	astronomer, lantern := who["astronomin"][0], who["laternentraegerin"][0]
	must(t, g, "L", Command{Type: "setBluffs", Roles: []string{"chronist", "bergfuehrerin", "brieftraeger"}})
	begin(t, g, "M")

	secret := []string{"vakuum", "nebelmacherin", "souffleuse", "evil", "chronist"}
	for _, id := range []string{astronomer, "v"} {
		if w := knows(g, id, secret...); w != "" {
			t.Fatalf("%s knows %q at the start", id, w)
		}
	}

	// First night: one game master brings the darkness together, the other
	// tells the observers what they learn. Nobody notices any of it.
	quiet := g.ViewFor(astronomer).json()
	watching := g.ViewFor("v").json()
	talkBy(t, g, "L", void, "Your obscurers: "+fog+", "+prompter+". Not in play: chronist, bergfuehrerin, brieftraeger.")
	talkBy(t, g, "M", who["linsenschleifer"][0], "kartografin, astronomin, chronist")
	talkBy(t, g, "L", fog, "The void: "+void)
	talkBy(t, g, "M", who["pendelleserin"][0], "left")
	talkBy(t, g, "M", who["sternbilddeuterin"][0], "1")
	talkBy(t, g, "L", prompter, "The void: "+void)
	talkBy(t, g, "M", who["schuldner"][0], "You owe "+ids[0])
	if g.ViewFor(astronomer).json() != quiet || g.ViewFor("v").json() != watching {
		t.Fatal("the night is noticed")
	}
	must(t, g, "M", Command{Type: "nextPhase", From: Night})

	// Day 1: people meet in side rooms and talk alone; the game masters see
	// who was where, the players do not.
	must(t, g, astronomer, map[string]any{"type": "move", "space": "room-1"})
	must(t, g, void, map[string]any{"type": "move", "space": "room-1"})
	must(t, g, fog, map[string]any{"type": "move", "space": "room-3"})
	must(t, g, astronomer, map[string]any{"type": "move", "space": table.Hall})
	must(t, g, lantern, map[string]any{"type": "inviteTalk", "target": ids[0]})
	must(t, g, ids[0], map[string]any{"type": "acceptTalk", "target": lantern})
	must(t, g, lantern, map[string]any{"type": "sendTalk", "text": "Do you trust the cartographer?"})
	must(t, g, ids[0], map[string]any{"type": "leaveTalk"})
	if v := g.ViewFor("M").Game.Visits; len(v["room-1"]) != 2 || len(v["room-3"]) != 1 {
		t.Fatalf("visits: %v", v)
	}
	if v := g.ViewFor(astronomer).Game.Visits; v != nil {
		t.Fatal("players must not see who was where")
	}
	must(t, g, ids[4], map[string]any{"type": "hand", "on": true})
	// Everybody stays together now: the gong calls back whoever is away, and
	// they come by themselves.
	must(t, g, "L", Command{Type: "setTalksLocked", On: true})
	if !g.Called(void) || !g.Called(fog) || g.Called(astronomer) {
		t.Fatal("keeping everybody together must call back those in side rooms")
	}
	fails(t, g, void, map[string]any{"type": "move", "space": "room-2"})
	must(t, g, void, map[string]any{"type": "move", "space": table.Hall})
	must(t, g, fog, map[string]any{"type": "move", "space": table.Hall})
	must(t, g, "L", Command{Type: "nominate", By: ids[0], Target: fog})
	for _, id := range ids[:5] {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	must(t, g, "M", Command{Type: "nominate", By: fog, Target: ids[0]})
	for _, id := range ids[:7] {
		if id != ids[0] {
			must(t, g, id, Command{Type: "raiseHand", On: true})
		}
	}
	must(t, g, "M", Command{Type: "closeVote"})
	// The first fell short of half of the 12, so only the second waits for a verdict.
	must(t, g, "M", Command{Type: "judgeNomination", On: true})
	// Only the game masters keep a list of the nominations; the others see the last.
	// The next one would need a vote more than the accepted one.
	if v := g.ViewFor("v").Game; v.VotesNeeded != 7 || len(v.Nominations) != 1 || v.Nominations[0].Votes != 6 || v.Candidate != ids[0] {
		t.Fatalf("after the votes: need %d, %+v, candidate %q", v.VotesNeeded, v.Nominations, v.Candidate)
	}
	if n := g.ViewFor("M").Game.Nominations; len(n) != 2 || n[0].Votes != 5 {
		t.Fatalf("the game masters' list of nominations: %+v", n)
	}
	must(t, g, "L", Command{Type: "execute"})
	if p := g.ViewFor(astronomer).Game.Players[ids[0]]; p.Alive || p.GhostVotes != 1 || p.Role != "" {
		t.Fatalf("the banished person keeps the role secret: %+v", p)
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Day})

	// Night 2: the void takes somebody. The death shows only in the morning.
	must(t, g, "M", Command{Type: "setAlive", Target: astronomer, On: false})
	if v := g.ViewFor(lantern); !v.Game.Players[astronomer].Alive {
		t.Fatal("the night shows before the morning")
	}
	talkBy(t, g, "M", who["protokollant"][0], "yes")
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "setTalksLocked", On: true})
	if v := g.ViewFor(lantern); !v.Game.TalksLocked || v.Game.Players[astronomer].Alive {
		t.Fatal("in the morning everybody stays together and the astronomer is out")
	}

	// Day 2: the game masters keep everybody together; nobody can withdraw, and
	// the dead spend their votes on the void.
	fails(t, g, lantern, map[string]any{"type": "move", "space": "room-2"})
	fails(t, g, lantern, map[string]any{"type": "move", "space": "room-4"})
	must(t, g, "L", Command{Type: "nominate", By: lantern, Target: void})
	hands := []string{ids[0], astronomer, lantern}
	for _, id := range ids {
		if len(hands) < 6 && !slices.Contains(hands, id) && id != void && id != fog && id != prompter {
			hands = append(hands, id)
		}
	}
	for _, id := range hands {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	if n := g.ViewFor(void).Game.Nominations[0]; n.Needed != 5 || n.Verdict != "judging" {
		t.Fatalf("half of the 10 alive is 5: %+v", n)
	}
	accept(t, g)
	if v := g.ViewFor(void).Game; v.VotesNeeded != 7 || v.Candidate != void || v.Players[ids[0]].GhostVotes != 0 {
		t.Fatalf("the void must be the candidate: need %d, candidate %q", v.VotesNeeded, v.Candidate)
	}
	must(t, g, "L", Command{Type: "execute"})
	must(t, g, "M", Command{Type: "end", Side: roleset.Good})

	// The reveal, shared between both game masters.
	if w := knows(g, lantern, secret...); w != "" || g.ViewFor(lantern).Game.Winner != "" {
		t.Fatalf("the reveal gives away %q too early", w)
	}
	must(t, g, "M", Command{Type: "unveil", Target: void})
	if g.ViewFor("v").Game.Players[void].Role != "vakuum" {
		t.Fatal("the visitor sees the uncovered void")
	}
	must(t, g, "L", Command{Type: "unveil"})
	if v := g.ViewFor("v").Game; v.Winner != roleset.Good || v.Players[fog].Side != roleset.Evil {
		t.Fatalf("after the reveal: %+v", v)
	}

	// Another game with the same people.
	must(t, g, "M", map[string]any{"type": "reset"})
	who = dealt(t, g, roles)
	begin(t, g, "L")
	if g.Stage() != table.Running || g.ViewFor(ids[0]).Game.Role == "" || len(who["vakuum"]) != 1 {
		t.Fatal("the second game must start")
	}
}

func TestAFullGameOfMafia(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", map[string]string{"type": "pick", "game": "mafia"})
	g.Game = g.Table.Game().(*Game)
	for i := range 8 {
		id := fmt.Sprintf("p%d", i+1)
		if err := g.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	roles := []string{"kommissarin", "aerztin", "leibwaechter", "buergerin", "buergerin", "buergerin", "mafioso", "patin"}
	suggested(t, g, roles)
	who := dealt(t, g, roles)
	mob, boss, detective, doctor := who["mafioso"][0], who["patin"][0], who["kommissarin"][0], who["aerztin"][0]
	citizens := who["buergerin"]
	begin(t, g, "L")

	// Night 1: the mafia meets in secret and picks the doctor's patient, so
	// nobody disappears; the detective is fooled by the godmother.
	quiet := g.ViewFor(citizens[0]).json()
	must(t, g, "L", Command{Type: "wake", Group: "mafia"})
	if g.space(mob) != g.space(boss) || g.space(mob) == table.Hall {
		t.Fatal("the mafia must meet in its den")
	}
	must(t, g, "L", Command{Type: "sleep", Group: "mafia"})
	talk(t, g, doctor, "")
	talk(t, g, detective, "Person "+boss+" belongs to the city.")
	if g.ViewFor(citizens[0]).json() != quiet {
		t.Fatal("the city notices the night")
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if v := g.ViewFor(mob).Game; !slices.Contains(v.Allies, boss) {
		t.Fatal("the mafia knows each other")
	}

	// Day 1: talks in side rooms, then a vote that ends in a tie, and a second
	// one that ends the same way. Nobody goes.
	must(t, g, mob, map[string]any{"type": "move", "space": "room-2"})
	must(t, g, citizens[0], map[string]any{"type": "move", "space": "room-2"})
	must(t, g, "L", Command{Type: "openPoll"})
	if !g.Called(mob) || !g.Called(citizens[0]) {
		t.Fatal("the vote must call back those in side rooms")
	}
	must(t, g, mob, map[string]any{"type": "move", "space": table.Hall})
	must(t, g, citizens[0], map[string]any{"type": "move", "space": table.Hall})
	ballotVotes(t, g, mob+">"+citizens[0], boss+">"+citizens[0], citizens[0]+">"+mob, citizens[1]+">"+mob,
		citizens[2]+">"+detective, detective+">"+citizens[2], doctor+">"+citizens[1], who["leibwaechter"][0]+">"+boss)
	must(t, g, "L", Command{Type: "closeVote"})
	if c := g.ViewFor(doctor).Game.Candidate; c != "" {
		t.Fatalf("a tie saves everybody, not %q", c)
	}
	fails(t, g, "L", Command{Type: "execute"})
	must(t, g, "L", Command{Type: "nextPhase", From: Day})

	// Night 2: the mafia takes a citizen.
	must(t, g, "L", Command{Type: "wake", Group: "mafia"})
	must(t, g, "L", Command{Type: "setAlive", Target: citizens[1], On: false})
	must(t, g, "L", Command{Type: "sleep", Group: "mafia"})
	talk(t, g, detective, "Person "+mob+" belongs to the mafia.")
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if p := g.ViewFor(doctor).Game.Players[citizens[1]]; p.Alive || p.Role != "buergerin" {
		t.Fatalf("the victim is out and revealed: %+v", p)
	}

	// Day 2: the mafioso is voted out and revealed; the dead cannot vote.
	must(t, g, "L", Command{Type: "openPoll"})
	fails(t, g, citizens[1], Command{Type: "cast", Target: mob})
	for id := range g.ViewFor("L").Game.Players {
		if id == citizens[1] {
			continue
		}
		target := mob
		if id == mob {
			target = detective
		}
		must(t, g, id, Command{Type: "cast", Target: target})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	must(t, g, "L", Command{Type: "execute"})
	if p := g.ViewFor(doctor).Game.Players[mob]; p.Alive || p.Role != "mafioso" {
		t.Fatalf("the mafioso is out and revealed: %+v", p)
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Day})

	// Night 3 and day 3: the godmother alone, then caught.
	must(t, g, "L", Command{Type: "wake", Group: "mafia"})
	if g.space(mob) != table.Hall || g.space(boss) == table.Hall {
		t.Fatal("only the living meet")
	}
	must(t, g, "L", Command{Type: "setAlive", Target: detective, On: false})
	must(t, g, "L", Command{Type: "sleep", Group: "mafia"})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "openPoll"})
	for _, id := range []string{doctor, who["leibwaechter"][0], citizens[0], citizens[2]} {
		must(t, g, id, Command{Type: "cast", Target: boss})
	}
	must(t, g, boss, Command{Type: "cast", Target: doctor})
	must(t, g, "L", Command{Type: "closeVote"})
	must(t, g, "L", Command{Type: "execute"})
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	must(t, g, "L", Command{Type: "unveil"})
	if v := g.ViewFor(citizens[0]).Game; v.Winner != roleset.Good || v.Players[boss].Role != "patin" {
		t.Fatalf("after the reveal: %+v", v)
	}
	must(t, g, "L", map[string]any{"type": "reset"})
	if g.Stage() != table.Lobby {
		t.Fatal("back in the lobby")
	}
}
