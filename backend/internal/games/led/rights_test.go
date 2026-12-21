package led

import (
	"encoding/json"
	"slices"
	"testing"
	"time"

	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
)

// The page only offers what the server says is possible, so both have to agree.
func TestMayVoteAgreesWithTheRules(t *testing.T) {
	g, _ := newBotCGame(t)
	must(t, g, "L", Command{Type: "setAlive", Target: "p4", On: false}) // has one vote left
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "setGhostVotes", Target: "p5", Count: 0})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})

	check := func(what string, want map[string]bool) {
		t.Helper()
		for id, may := range want {
			if got := g.ViewFor(id).Game.MayVote; got != may {
				t.Errorf("%s: %s may vote = %v, want %v", what, id, got, may)
			}
			err := g.Apply(id, Command{Type: "raiseHand", On: true})
			if (err == nil) != may {
				t.Errorf("%s: %s raises a hand: %v, want %v", what, id, err, may)
			}
			_ = g.Apply(id, Command{Type: "raiseHand", On: false})
		}
	}
	if g.ViewFor("p1").Game.MayVote {
		t.Error("p1 may vote although there is no vote")
	}
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	check("default", map[string]bool{"p1": true, "p4": true, "p5": false})
	must(t, g, "L", Command{Type: "setPlayerVote", Target: "p5", FreeVote: ptrBool(true)})
	must(t, g, "L", Command{Type: "setPlayerVote", Target: "p1", NeedsVoteToken: ptrBool(true)})
	check("exceptions", map[string]bool{"p1": false, "p2": true, "p5": true})
	must(t, g, "L", Command{Type: "setVotePolicy", VotePolicy: &VotePolicy{AliveCannotVote: true}})
	check("only the dead", map[string]bool{"p2": false, "p4": true, "p5": true})
	must(t, g, "L", Command{Type: "setVotePolicy", VotePolicy: &VotePolicy{}})

	// The seat after the nominee is counted first.
	countNext(t, g)
	check("counted", map[string]bool{"p3": false, "p4": true})
	if g.ViewFor("L").Game.MayVote {
		t.Error("leaders never vote")
	}
}

// Only game masters nominate, on behalf of the players who still may today.
func TestNominators(t *testing.T) {
	g, _ := newBotCGame(t)
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	if n := g.ViewFor("L").Game.Nominators; n != nil {
		t.Errorf("at night nominators = %v", n)
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	check := func(what string, want ...string) {
		t.Helper()
		if got := g.ViewFor("L").Game.Nominators; !slices.Equal(got, want) {
			t.Errorf("%s: nominators = %v, want %v", what, got, want)
		}
	}
	check("day", "p1", "p2", "p3", "p4")
	if g.ViewFor("p1").Game.Nominators != nil {
		t.Error("players learn who may nominate")
	}
	fails(t, g, "p1", Command{Type: "nominate", Target: "p2"})
	fails(t, g, "L", Command{Type: "nominate", By: "p5", Target: "p2"})
	must(t, g, "L", Command{Type: "setPlayerVote", Target: "p5", MaxNominations: ptrInt(1)})
	check("exception", "p1", "p2", "p3", "p4", "p5")
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	must(t, g, "L", Command{Type: "closeVote"})
	check("after the vote", "p2", "p3", "p4", "p5")
	fails(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p3"})
	fails(t, g, "L", Command{Type: "nominate", By: "p3", Target: "p2"})
}

// Clocks of different computers differ, so the page gets the time left.
func TestClockTellsTheTimeLeft(t *testing.T) {
	g, now := newBotCGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	must(t, g, "L", Command{Type: "startVote", Seconds: 3})
	// During the countdown, the first seat has all its time still.
	if left := g.ViewFor("p1").Game.Nominations[0].Left; left != 3000 {
		t.Errorf("left during the countdown = %d, want 3000", left)
	}
	*now = now.Add(countdown + time.Second)
	if left := g.ViewFor("p1").Game.Nominations[0].Left; left != 2000 {
		t.Errorf("left = %d, want 2000", left)
	}
	must(t, g, "L", Command{Type: "pauseVote"})
	if left := g.ViewFor("p1").Game.Nominations[0].Left; left != 0 {
		t.Errorf("left while paused = %d, want 0", left)
	}
}

func TestQuestionsDoNotBanish(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", map[string]any{"type": "pick", "game": "werwoelfe"})
	g.Game = g.Table.Game().(*Game)
	joinPlayers(t, g, 6)
	must(t, g, "L", Command{Type: "deal", Roles: []string{"werwolf", "werwolf", "seherin", "dorfbewohner", "dorfbewohner", "dorfbewohner"}})
	begin(t, g, "L")
	must(t, g, "L", Command{Type: "nextPhase", From: Night})

	ask := func(c Command, choice string) {
		t.Helper()
		c.Type = "openPoll"
		must(t, g, "L", c)
		must(t, g, "p1", Command{Type: "cast", Target: choice})
		must(t, g, "L", Command{Type: "closeVote"})
	}
	ask(Command{Text: "Wer führt das Dorf an?"}, "p3")
	if got := g.candidate(); got != "" {
		t.Errorf("a question banishes %q", got)
	}
	ask(Command{}, "p2")
	ask(Command{Text: "Noch eine Runde?", Options: []string{"Ja", "Nein"}}, "Ja")
	if got := g.ViewFor("p1").Game.Candidate; got != "p2" {
		t.Errorf("candidate = %q, want p2", got)
	}
	must(t, g, "L", Command{Type: "setCandidate", Target: ""})
	if v := g.ViewFor("L").Game; v.Candidate != "" || !v.CandidateSet {
		t.Errorf("overruled: %q %v", v.Candidate, v.CandidateSet)
	}
	if g.ViewFor("p1").Game.CandidateSet {
		t.Error("only leaders know that the votes were overruled")
	}
}

func TestTravellersAppearInTheMorning(t *testing.T) {
	g, _ := newBotCGame(t)
	must(t, g, "L", Command{Type: "setTraveller", Target: "p1", On: true})
	if p := g.ViewFor("p2").Game.Players["p1"]; p.Traveller || p.Role != "" {
		t.Errorf("known at night: %+v", p)
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if p := g.ViewFor("p2").Game.Players["p1"]; !p.Traveller || p.Role == "" {
		t.Errorf("unknown in the morning: %+v", p)
	}
}

func TestNightNewcomerAndSwapAndLobbySpectatorDoNotLeak(t *testing.T) {
	// Lobby spectator must not see dealt roles before Start.
	g, _ := newBotCGame(t)
	tb := newTable(t)
	if err := tb.Join("p1", "Ada"); err != nil {
		t.Fatal(err)
	}
	if err := tb.Enter("s", "Spec"); err != nil {
		t.Fatal(err)
	}
	must(t, tb, "L", Command{Type: "letSee", Target: "s", On: true})
	must(t, tb, "L", Command{Type: "deal", Roles: []string{"vakuum"}})
	if role := tb.ViewFor("s").Game.Players["p1"].Role; role != "" {
		t.Errorf("lobby spectator saw role %q", role)
	}
	// Non-traveller newcomer assigned at night must not leak their role during the night.
	if err := g.Join("p6", "New"); err != nil {
		t.Fatal(err)
	}
	must(t, g, "L", Command{Type: "setTraveller", Target: "p6", On: false})
	must(t, g, "L", Command{Type: "assign", Target: "p6", Role: "imp", Side: roleset.Evil})
	if role := g.ViewFor("p2").Game.Players["p6"].Role; role != "" {
		t.Errorf("night non-traveller newcomer leaked role %q", role)
	}
	// Joining mid-vote must be blocked.
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	if g.CanJoin() {
		t.Error("CanJoin must be false while a vote is open")
	}
	must(t, g, "p1", Command{Type: "raiseHand", On: true})
	must(t, g, "p3", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "closeVote"})
	// Night seat swap must not leak through NominationView.Hands order.
	must(t, g, "L", Command{Type: "nextPhase", From: Day})
	before := slices.Clone(g.ViewFor("p2").Game.Nominations[0].Hands)
	must(t, g, "L", map[string]any{"type": "swapSeats", "target": "p1", "other": "p3"})
	after := g.ViewFor("p2").Game.Nominations[0].Hands
	if !slices.Equal(before, after) {
		t.Errorf("hands order changed after night swap: %v -> %v", before, after)
	}
}

// What the game masters change about the table becomes public in the morning, like everything else
// the game masters change at night: nobody notices that anything happens.
func TestTheTableStaysAsItWasAtDusk(t *testing.T) {
	g, _ := newBotCGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "addMarker", Target: "p1", Text: "Seen by all", Public: true})
	must(t, g, "L", Command{Type: "nextPhase", From: Day})

	quiet := g.ViewFor("p2").json()
	set, err := json.Marshal(g.Game.Content(g.Person("p2")))
	if err != nil {
		t.Fatal(err)
	}
	must(t, g, "L", Command{Type: "addMarker", Target: "p3", Text: "New", Public: true})
	must(t, g, "L", Command{Type: "removeMarker", Target: "p1", Text: "Seen by all"})
	must(t, g, "L", Command{Type: "setVotePolicy", VotePolicy: &VotePolicy{Blind: true}})
	must(t, g, "L", Command{Type: "setTalksLocked", On: true})
	must(t, g, "L", Command{Type: "addFabled", Role: "sentinel"})
	if after := g.ViewFor("p2").json(); after != quiet {
		t.Errorf("p2 notices what happens at night:\n%s\n%s", quiet, after)
	}
	if after, _ := json.Marshal(g.Game.Content(g.Person("p2"))); string(after) != string(set) {
		t.Error("p2 learns about the new Fabled at night")
	}
	if v := g.ViewFor("L").Game; !v.VotePolicy.Blind || !v.TalksLocked || !slices.Contains(v.Fabled, "sentinel") {
		t.Errorf("the game master must see the changes: %+v", v)
	}

	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	v := g.ViewFor("p2").Game
	if !v.VotePolicy.Blind || !v.TalksLocked || !slices.Contains(v.Fabled, "sentinel") ||
		len(v.Players["p1"].Markers) != 0 || len(v.Players["p3"].Markers) != 1 {
		t.Errorf("in the morning everybody must see the changes: %+v", v)
	}
}

// Everybody but the game masters gets the script without the texts meant for
// the game masters, and of the roles added to it only those they see in play.
func TestPlayersOnlyGetTheRolesTheyKnowOf(t *testing.T) {
	g, _ := newBotCGame(t) // first night
	content := func(id string) *roleset.Set { return g.Game.Content(g.Person(id)).(*roleset.Set) }
	raw := func(id string) string {
		b, err := json.Marshal(content(id))
		if err != nil {
			t.Fatal(err)
		}
		return string(b)
	}
	if r := content("p2").Role("washerwoman"); r == nil || !r.FirstNightReminder.IsZero() {
		t.Errorf("a player gets what the game masters read at night: %+v", r)
	}
	if r := content("L").Role("washerwoman"); r == nil || r.FirstNightReminder.IsZero() {
		t.Errorf("the game master must get the whole role: %+v", r)
	}

	// A traveller who comes at night is known in the morning, and only to
	// them before; a traveller noted for somebody else stays with the game
	// masters.
	if err := g.Join("p6", "Reisende"); err != nil {
		t.Fatal(err)
	}
	quiet := raw("p2")
	must(t, g, "L", Command{Type: "assign", Target: "p6", Role: "gunslinger"})
	must(t, g, "L", Command{Type: "assign", Target: "p4", Role: "scapegoat"})
	if raw("p2") != quiet {
		t.Error("p2 learns about travellers at night")
	}
	if content("p6").Role("gunslinger") == nil || content("L").Role("scapegoat") == nil {
		t.Error("the traveller and the game master must know the roles")
	}
	fails(t, g, "p2", Command{Type: "setOwnRole", Role: "scapegoat"})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if p2 := content("p2"); p2.Role("gunslinger") == nil || p2.Role("scapegoat") != nil || p2.Role("washerwoman") == nil {
		t.Error("in the morning p2 must know the traveller, and only that")
	}
	if content("p2") != content("p3") {
		t.Error("those who know the same must get the same, so that it is not sent again")
	}
}

// Some things only matter while the game goes on, others only until it is
// over. What is set up before the start stays.
func TestGameMastersChangeWhatMattersNow(t *testing.T) {
	g := newTable(t)
	ids := joinPlayers(t, g, 3)
	byHandRoles(t, g, "L", ids, "kartografin", "teemeister", "vakuum")
	for _, c := range []Command{
		{Type: "setVoteWeight", Target: "p1", Weight: 2},
		{Type: "setPlayerVote", Target: "p1", FreeVote: ptrBool(true)},
		{Type: "setVotePolicy", VotePolicy: &VotePolicy{Blind: true}},
		{Type: "setTalksLocked", On: true},
	} {
		fails(t, g, "L", c)
	}
	must(t, g, "L", Command{Type: "addMarker", Target: "p3", Role: "vakuum", Text: "Setup"})
	must(t, g, "L", Command{Type: "setBluffs", Roles: []string{"souffleuse"}})
	begin(t, g, "L")
	if m := g.ViewFor("L").Game.Players["p3"].Markers; len(m) != 1 || m[0].Text != "Setup" {
		t.Errorf("the reminder from the setup must stay: %+v", m)
	}

	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	for _, c := range []Command{
		{Type: "addMarker", Target: "p1", Text: "Late"},
		{Type: "assign", Target: "p1", Role: "teemeister"},
		{Type: "setSide", Target: "p1", Side: roleset.Evil},
		{Type: "setBluffs", Roles: []string{"chronist"}},
		{Type: "setTraveller", Target: "p1", On: true},
		{Type: "setVoteWeight", Target: "p1", Weight: 2},
		{Type: "setVotePolicy", VotePolicy: &VotePolicy{}},
	} {
		fails(t, g, "L", c)
	}
}

// Whoever may no longer vote takes the hand down, unless their seat has been
// counted already.
func TestLosingTheVoteTakesTheHandDown(t *testing.T) {
	g, _ := newBotCGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	for _, id := range []string{"p3", "p4", "p5"} {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	countNext(t, g) // counts p3
	for _, id := range []string{"p3", "p4"} {
		must(t, g, "L", Command{Type: "setAlive", Target: id, On: false})
		must(t, g, "L", Command{Type: "setGhostVotes", Target: id, Count: 0})
	}
	if hands := g.ViewFor("L").Game.Nominations[0].Hands; !slices.Equal(hands, []string{"p3", "p5"}) {
		t.Errorf("hands = %v, want p3, whose seat was counted, and p5", hands)
	}
	must(t, g, "L", Command{Type: "closeVote"})

	must(t, g, "L", Command{Type: "openPoll", Text: "Who?", Options: []string{"a", "b"}})
	must(t, g, "p5", Command{Type: "cast", Target: "a"})
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "setGhostVotes", Target: "p5", Count: 0})
	if voters := g.ViewFor("L").Game.Polls[0].Voters; len(voters) != 0 {
		t.Errorf("voters = %v", voters)
	}
}

// At dusk everybody comes to the hall at once, so nobody is asked with a gong.
func TestDuskSoundsNoGong(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "p1", Command{Type: "move", Space: "room-1"})
	calls := g.ViewFor("p2").Calls
	must(t, g, "L", Command{Type: "nextPhase", From: Day})
	if g.space("p1") != table.Hall || g.ViewFor("p2").Calls != calls || g.Called("p1") {
		t.Errorf("p1 is in %q, the gong sounded %d times", g.space("p1"), g.ViewFor("p2").Calls-calls)
	}
}

// Counted at once, a vote counts down first if the game master asks for it,
// and the hands can still change until then.
func TestAVoteCountedAtOnceCountsDownFirst(t *testing.T) {
	g, now := newBotCGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	must(t, g, "L", Command{Type: "closeVote", On: true})
	n := g.ViewFor("p3").Game.Nominations[0]
	if !n.Open || n.Countdown != countdown.Milliseconds() {
		t.Fatalf("the vote must count down: %+v", n)
	}
	if d := g.Deadline(); !d.Equal(now.Add(countdown)) {
		t.Fatalf("deadline = %v", d.Sub(*now))
	}
	must(t, g, "p3", Command{Type: "raiseHand", On: true})
	*now = now.Add(countdown)
	g.Expire()
	if n := g.ViewFor("p3").Game.Nominations[0]; n.Open || n.Votes != 1 {
		t.Fatalf("the hand of p3 must count: %+v", n)
	}
}
