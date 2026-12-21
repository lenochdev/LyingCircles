package led

import (
	"encoding/json"
	"maps"
	"os"
	"slices"
	"strings"
	"testing"
	"time"

	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
)

// testScript is a role set with many roles, in the spirit of the observatory,
// with travellers allowed and votes around the circle.
const testScript = `{
	"id": "testdorf", "name": "Testdorf", "author": "Tests",
	"specialRules": ["Test-Hausregel"],
	"rules": {"vote": "nominations", "ghostVote": true, "talks": true, "travellers": true, "clockwise": true,
		"voteSeconds": 3, "bluffs": true, "nominateDead": true},
	"sides": {"good": "Gut", "evil": "Böse"},
	"impairments": [{"en": "Poisoned", "de": "Vergiftet"}, {"en": "Drunk", "de": "Betrunken"}],
	"groups": [
		{"id": "buerger", "name": "Bürger", "side": "good"},
		{"id": "aussen", "name": "Außenstehende", "side": "good"},
		{"id": "helfer", "name": "Helfer", "side": "evil"},
		{"id": "anfuehrung", "name": "Anführung", "side": "evil"}
	],
	"setup": {
		"5": {"buerger": 3, "aussen": 0, "helfer": 1, "anfuehrung": 1},
		"6": {"buerger": 3, "aussen": 1, "helfer": 1, "anfuehrung": 1},
		"7": {"buerger": 4, "aussen": 1, "helfer": 1, "anfuehrung": 1},
		"8": {"buerger": 5, "aussen": 1, "helfer": 1, "anfuehrung": 1}
	},
	"roles": [
		{"id": "zeugin", "name": "Zeugin", "group": "buerger", "ability": "Erfahre zwei Personen.", "firstNight": 30,
			"firstNightReminder": "Zeige zwei Personen und eine Rolle.", "reminders": ["Zeugin", "Falsch"]},
		{"id": "leserin", "name": "Leserin", "group": "buerger", "ability": "Erfahre eine Rolle.", "firstNight": 31},
		{"id": "ermittler", "name": "Ermittler", "group": "buerger", "ability": "Erfahre einen Helfer.", "firstNight": 32},
		{"id": "koch", "name": "Koch", "group": "buerger", "ability": "Erfahre eine Zahl.", "firstNight": 33},
		{"id": "spuerer", "name": "Spürer", "group": "buerger", "ability": "Erfahre jede Nacht etwas.", "firstNight": 34, "otherNights": 34},
		{"id": "wahrsager", "name": "Wahrsager", "group": "buerger", "ability": "Frage jede Nacht.", "firstNight": 35, "otherNights": 35},
		{"id": "totengraeber", "name": "Totengräber", "group": "buerger", "ability": "Erfahre eine Rolle der Toten.", "otherNights": 36},
		{"id": "waechter", "name": "Wächter", "group": "buerger", "ability": "Schütze jede Nacht.", "otherNights": 12},
		{"id": "bote", "name": "Bote", "group": "buerger", "ability": "Erfahre im Tod eine Rolle.", "otherNights": 37},
		{"id": "unschuld", "name": "Unschuld", "group": "buerger", "ability": "Wer dich nominiert, fällt."},
		{"id": "schuetze", "name": "Schütze", "group": "buerger", "ability": "Schieße einmal."},
		{"id": "soldat", "name": "Soldat", "group": "buerger", "ability": "Du bist sicher."},
		{"id": "vorsteher", "name": "Vorsteher", "group": "buerger", "ability": "Du entscheidest am Ende."},
		{"id": "kopfgeld", "name": "Kopfgeldjäger", "group": "buerger", "ability": "Erfahre eine böse Person."},
		{"id": "diener", "name": "Diener", "group": "aussen", "ability": "Stimme nur mit deinem Herrn."},
		{"id": "traeumer", "name": "Träumer", "group": "aussen", "ability": "Du glaubst, jemand anderes zu sein."},
		{"id": "einsiedler", "name": "Einsiedler", "group": "aussen", "ability": "Du wirkst vielleicht böse."},
		{"id": "heilige", "name": "Heilige", "group": "aussen", "ability": "Wirst du hingerichtet, verliert Gut."},
		{"id": "wirrkopf", "name": "Wirrkopf", "group": "aussen", "ability": "Du glaubst, die Anführung zu sein."},
		{"id": "giftmischer", "name": "Giftmischer", "group": "helfer", "ability": "Vergifte jede Nacht.", "firstNight": 20, "otherNights": 20, "reminders": [{"en": "Poisoned", "de": "Vergiftet"}]},
		{"id": "spion", "name": "Spion", "group": "helfer", "ability": "Sieh die Notizen.", "firstNight": 40, "otherNights": 40},
		{"id": "erbin", "name": "Erbin", "group": "helfer", "ability": "Werde die Anführung."},
		{"id": "graf", "name": "Graf", "group": "helfer", "ability": "Mehr Außenstehende."},
		{"id": "puppe", "name": "Puppe", "group": "helfer", "ability": "Du glaubst, gut zu sein."},
		{"id": "anfuehrer", "name": "Anführer", "group": "anfuehrung", "ability": "Wähle jede Nacht eine Person.", "otherNights": 25}
	]
}`

// testCatalog is the catalog of the server in the tests: travellers and
// global roles that the test script does not have.
const testCatalog = `{
	"id": "testkatalog", "name": "Testkatalog", "sides": {"good": "Gut", "evil": "Böse"},
	"groups": [
		{"id": "reisende", "name": "Reisende", "kind": "traveller"},
		{"id": "tisch", "name": "Tischrollen", "kind": "global"}
	],
	"roles": [
		{"id": "revolverheld", "name": "Revolverheld", "group": "reisende", "ability": "Schieße nach einer Abstimmung.", "otherNights": 5},
		{"id": "suendenbock", "name": "Sündenbock", "group": "reisende", "ability": "Du gehst für andere."},
		{"id": "waage", "name": "Waage", "group": "tisch", "ability": "Eine Rolle mehr oder weniger."},
		{"id": "nebel", "name": "Nebel", "group": "tisch", "ability": "Niemand kennt Rolle und Seite.", "modifiers": ["hideRoles", "hideSides"]},
		{"id": "gaertner", "name": "Gärtner", "group": "tisch", "ability": "Die Spielleitung verteilt die Rollen.", "modifiers": ["byHand"]},
		{"id": "spiegel", "name": "Spiegel", "group": "tisch", "ability": "Rollen gibt es mehrfach.", "modifiers": ["repeatRoles"]}
	]
}`

func TestMain(m *testing.M) {
	if err := roleset.MergeCatalog([]byte(testCatalog)); err != nil {
		panic(err)
	}
	os.Exit(m.Run())
}

func newScriptGame(t *testing.T) (fixture, *time.Time) {
	t.Helper()
	return scriptGame(t, testScript)
}

// withRoles is testScript with more roles, given as JSON objects.
func withRoles(roles ...string) string {
	last := strings.LastIndex(testScript, "\n\t]")
	return testScript[:last] + ",\n\t\t" + strings.Join(roles, ",\n\t\t") + testScript[last:]
}

// scriptGame starts a game of the script with p1..p5 in their first night.
func scriptGame(t *testing.T, script string) (fixture, *time.Time) {
	t.Helper()
	g := newTable(t)
	now := time.Date(2026, 6, 1, 20, 0, 0, 0, time.UTC)
	g.Game.now = func() time.Time { return now }

	must(t, g, "L", Command{Type: "setRoleset", Set: json.RawMessage(script)})

	ids := joinPlayers(t, g, 5)
	byHandRoles(t, g, "L", ids, "zeugin", "spuerer", "traeumer", "giftmischer", "anfuehrer")
	must(t, g, "L", Command{Type: "setBluffs", Roles: []string{"waechter", "schuetze", "vorsteher"}})
	begin(t, g, "L")
	return g, &now
}

func TestSidesBluffsGlobalRolesAndMarkers(t *testing.T) {
	g, _ := newScriptGame(t)

	// Bluffs are secret to players and visible to leader.
	if v := g.ViewFor("L"); len(v.Game.Bluffs) != 3 {
		t.Fatalf("leader bluffs = %v", v.Game.Bluffs)
	}
	if raw := g.ViewFor("p1").json(); strings.Contains(raw, "waechter") || strings.Contains(raw, `"bluffs":[`) {
		t.Fatalf("bluffs leaked to player: %s", raw)
	}

	// Structured markers with role icon reference stay secret to players.
	must(t, g, "L", Command{Type: "addMarker", Target: "p1", Role: "giftmischer", Text: "Vergiftet"})
	if m := g.ViewFor("L").Game.Players["p1"].Markers; len(m) != 1 || m[0].Role != "giftmischer" || m[0].Text != "Vergiftet" {
		t.Fatalf("markers = %+v", m)
	}
	if strings.Contains(g.ViewFor("p1").json(), "Vergiftet") {
		t.Fatal("marker leaked to player")
	}
	must(t, g, "L", Command{Type: "removeMarker", Target: "p1", Role: "giftmischer", Text: "Vergiftet"})
	if len(g.ViewFor("L").Game.Players["p1"].Markers) != 0 {
		t.Fatal("marker not removed")
	}

	// A good player turned evil -> that stays with the leader, who has to
	// tell the player. The player can then note it, and others do not learn it.
	must(t, g, "L", Command{Type: "setSide", Target: "p1", Side: roleset.Evil})
	if v := g.ViewFor("p1").Game; v.Role != "zeugin" || v.Side != roleset.Good {
		t.Errorf("p1 was told about being turned: role=%q side=%q", v.Role, v.Side)
	}
	must(t, g, "p1", Command{Type: "setOwnRole", Role: "zeugin", Side: roleset.Evil})
	if v := g.ViewFor("p1").Game; v.Role != "zeugin" || v.Side != roleset.Evil {
		t.Errorf("turned p1 sees role=%q side=%q", v.Role, v.Side)
	}
	if v := g.ViewFor("p3").Game.Players["p1"]; v.Side != "" || v.Role != "" {
		t.Errorf("other player saw p1 secrets: %+v", v)
	}

	// Adding a global role from the catalog by day adds it to Content() and
	// makes it public to all.
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	content := func(id string) *roleset.Set { return g.Game.Content(g.Person(id)).(*roleset.Set) }
	before := content("p1")
	if before.Role("waage") != nil {
		t.Fatal("this test needs a global role that is not in the set")
	}
	must(t, g, "L", Command{Type: "addGlobal", Role: "waage"})
	if content("p1") == before || content("p1").Role("waage") == nil || content("L").Role("waage") == nil {
		t.Error("adding a global role from the catalog must replace Content for everybody")
	}
	if !slices.Contains(g.ViewFor("p1").Game.Globals, "waage") {
		t.Errorf("p1 does not see the global roles: %v", g.ViewFor("p1").Game.Globals)
	}
	fails(t, g, "L", Command{Type: "assign", Target: "p1", Role: "waage"})
	must(t, g, "L", Command{Type: "removeGlobal", Role: "waage"})
	if len(g.ViewFor("p1").Game.Globals) != 0 {
		t.Error("global role not removed")
	}

	// At game end, true alignments are revealed to everyone, but the bluffs
	// of the game masters stay theirs.
	must(t, g, "L", Command{Type: "end", Side: roleset.Evil})
	must(t, g, "L", Command{Type: "unveil"})
	endView := g.ViewFor("p1").Game
	if len(endView.Bluffs) != 0 || endView.Players["p1"].Side != roleset.Evil || endView.Players["p2"].Role != "spuerer" {
		t.Errorf("end view incomplete: %+v", endView)
	}
}

func TestTravellersJoinMidGameAndAreExiled(t *testing.T) {
	g, _ := newScriptGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})

	if !g.Joinable() || !g.ViewFor("p1").Joinable {
		t.Fatal("a room with travellers must be joinable while running")
	}
	if err := g.Join("p6", "Reisende"); err != nil {
		t.Fatalf("mid-game traveller join failed: %v", err)
	}
	// Assign a traveller from the catalog as Evil.
	must(t, g, "L", Command{Type: "assign", Target: "p6", Role: "revolverheld", Side: roleset.Evil})

	// Other players see the Traveller's role publicly, but NOT their alignment.
	p1View := g.ViewFor("p1").Game.Players["p6"]
	if !p1View.Traveller || p1View.Role != "revolverheld" || p1View.Side != "" {
		t.Fatalf("public traveller view wrong: %+v", p1View)
	}
	// The Traveller sees their own evil alignment.
	if p6View := g.ViewFor("p6").Game; p6View.Role != "revolverheld" || p6View.Side != roleset.Evil {
		t.Fatalf("traveller own view wrong: %+v", p6View)
	}

	// Only the first role is handed out, later changes stay with the leader.
	must(t, g, "L", Command{Type: "assign", Target: "p6", Role: "suendenbock", Side: roleset.Good})
	for _, id := range []string{"p1", "p6"} {
		if role := g.ViewFor(id).Game.Players["p6"].Role; role != "revolverheld" {
			t.Errorf("%s sees the traveller as %q", id, role)
		}
	}
	if v := g.ViewFor("p6").Game; v.Role != "revolverheld" || v.Side != roleset.Evil {
		t.Errorf("traveller was told about the change: %+v", v)
	}
	// Nobody learns either when the leader notes a traveller for somebody else.
	before := g.ViewFor("p4").json()
	must(t, g, "L", Command{Type: "assign", Target: "p4", Role: "suendenbock"})
	if after := g.ViewFor("p4").json(); after != before {
		t.Errorf("p4 was told about the change:\n%s\n%s", before, after)
	}

	// Kill p5 and spend their ghost vote (0 left).
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "setGhostVotes", Target: "p5", Count: 0})
	// Give p1 a vote weight of 3 to verify exile ignores vote weights.
	must(t, g, "L", Command{Type: "setVoteWeight", Target: "p1", Weight: 3})

	// Even dead p5 with 0 ghost votes can call for an exile AND vote without spending ghost votes!
	must(t, g, "p5", Command{Type: "callExile", Target: "p6"})
	must(t, g, "p5", Command{Type: "raiseHand", On: true})
	must(t, g, "p1", Command{Type: "raiseHand", On: true})
	must(t, g, "p2", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "closeVote"})

	nom := g.ViewFor("p1").Game.Nominations[0]
	// 6 total players -> exileNeeded = 3; 3 raised hands (weight ignored -> 3, not 5!).
	if !nom.Exile || nom.Needed != 3 || nom.Votes != 3 {
		t.Fatalf("exile nomination = %+v", nom)
	}
	if g.candidate() != "" {
		t.Fatalf("exile must not set execution candidate, got %q", g.candidate())
	}
	// Exile the traveller and then remove them from the running game.
	must(t, g, "L", Command{Type: "exile", Target: "p6"})
	if pv := g.ViewFor("p1").Game.Players["p6"]; pv.Alive || !pv.Exiled || pv.GhostVotes != 1 {
		t.Fatalf("exiled traveller state = %+v", pv)
	}
	name := g.Player("p6").Name
	must(t, g, "L", Command{Type: "removeTraveller", Target: "p6"})
	if got := g.ViewFor("p1").Game.Left["p6"]; got != name {
		t.Errorf("name of the traveller who left = %q, want %q", got, name)
	}
	if g.Player("p6") != nil {
		t.Fatal("removed traveller still at table")
	}
}

func TestVotingOnTheDeadAndTheClockwiseClock(t *testing.T) {
	g, now := newScriptGame(t)
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})

	// Dead players can be nominated with nominateDead. Whether they nominate is up
	// to the game masters, see TestNominators.
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p5"})

	// Check clockwise order starting immediately after target p5: [p1, p2, p3, p4, p5].
	nom := g.ViewFor("p1").Game.Nominations[0]
	wantOrder := []string{"p1", "p2", "p3", "p4", "p5"}
	if !slices.Equal(nom.Order, wantOrder) || nom.Locked != 0 || nom.Running {
		t.Fatalf("initial clockwise nom = %+v", nom)
	}

	// Players can raise/lower freely before their seat is locked.
	must(t, g, "p1", Command{Type: "raiseHand", On: true})
	must(t, g, "p3", Command{Type: "raiseHand", On: true})
	must(t, g, "p5", Command{Type: "raiseHand", On: true})

	// Start clockwise clock (3s per seat), after everybody has counted down.
	must(t, g, "L", Command{Type: "startVote"})
	if c := g.ViewFor("p1").Game.Nominations[0].Countdown; c != countdown.Milliseconds() {
		t.Fatalf("countdown = %d", c)
	}
	*now = now.Add(countdown)
	if c := g.ViewFor("p1").Game.Nominations[0].Countdown; c != 0 {
		t.Fatalf("countdown over = %d", c)
	}
	if d := g.Deadline(); d.IsZero() || !d.Equal(now.Add(3*time.Second)) {
		t.Fatalf("deadline = %v, want +3s", d)
	}

	// Advance clock by 3s -> seat 0 (p1) locks!
	*now = now.Add(3 * time.Second)
	g.Expire()
	// Everybody sees the count at the hand that was counted; only the game
	// master sees what the hands not yet counted would come to.
	nom = g.ViewFor("L").Game.Nominations[0]
	if nom.Locked != 1 || nom.Votes != 1 || nom.Expected != 3 || !nom.Open {
		t.Fatalf("after 1st tick: %+v", nom)
	}
	if nom := g.ViewFor("p1").Game.Nominations[0]; nom.Votes != 1 || nom.Expected != 0 || !maps.Equal(nom.Counts, map[string]int{"p1": 1}) {
		t.Fatalf("players see the count of the hands counted, and only that: %+v", nom)
	}
	// p1 is now locked and cannot change their hand; p2 is still unlocked.
	fails(t, g, "p1", Command{Type: "raiseHand", On: false})
	must(t, g, "p2", Command{Type: "raiseHand", On: true})

	// Pause clears deadline; p2 is counted as when its time is up.
	must(t, g, "L", Command{Type: "pauseVote"})
	if !g.Deadline().IsZero() {
		t.Fatal("paused vote must have zero deadline")
	}
	countNext(t, g) // locks p2
	fails(t, g, "p2", Command{Type: "raiseHand", On: false})

	// Resume and expire remaining 3 seats (p3, p4, p5) -> auto-closes vote!
	must(t, g, "L", Command{Type: "startVote", Seconds: 2})
	for range 3 {
		*now = now.Add(2 * time.Second)
		g.Expire()
	}
	nom = g.ViewFor("p1").Game.Nominations[0]
	if nom.Open || nom.Locked != 5 || nom.Votes != 4 {
		t.Fatalf("after final tick: %+v", nom)
	}
	// Dead p5 spent their ghost vote.
	if g.player("p5").ghostVotes != 0 {
		t.Errorf("p5 ghostVotes = %d, want 0", g.player("p5").ghostVotes)
	}
	fails(t, g, "L", Command{Type: "execute"}) // accept or reject first
	accept(t, g)
	if g.candidate() != "p5" {
		t.Fatalf("candidate = %q, want p5", g.candidate())
	}

	// Executing a candidate who is dead already succeeds without error.
	must(t, g, "L", Command{Type: "execute"})
	if !slices.Contains(g.ViewFor("p1").Game.Executed, "p5") {
		t.Errorf("p5 not recorded in Executed: %v", g.ViewFor("p1").Game.Executed)
	}

	// Execute a living player who survives (Fool/Sailor/DA): stays alive, recorded in Executed.
	must(t, g, "L", Command{Type: "execute", Target: "p2", Survives: true})
	if !g.player("p2").alive || !slices.Contains(g.ViewFor("p1").Game.Executed, "p2") {
		t.Errorf("surviving execution failed: alive=%v executed=%v", g.player("p2").alive, g.ViewFor("p1").Game.Executed)
	}

	// Leader can also open a nomination on somebody's behalf, but not of nobody.
	fails(t, g, "L", Command{Type: "nominate", By: "p3", Target: ""})
	must(t, g, "L", Command{Type: "nominate", By: "p3", Target: "p1"})
	// Vote weight test: Thief (-1) + normal (1) = 0 votes.
	must(t, g, "L", Command{Type: "setVoteWeight", Target: "p3", Weight: -1})
	must(t, g, "p3", Command{Type: "raiseHand", On: true})
	must(t, g, "p4", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "closeVote"})
	last := g.ViewFor("L").Game.Nominations[1]
	if last.Target != "p1" || last.Votes != 0 {
		t.Fatalf("weighted vote = %+v", last)
	}
}

// The house rules set the time per seat before the game as well.
func TestTheTimePerSeatIsSetBeforeTheGame(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", Command{Type: "setVoteSpeed", Seconds: 1.4})
	if s := g.ViewFor("L").Game.Rules.VoteSeconds; s != 1.4 {
		t.Fatalf("time per seat = %v, want 1.4", s)
	}
}

func TestTheTimePerSeatChangesAnyTime(t *testing.T) {
	g, now := newScriptGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	// From 0.4 to 3 seconds, in steps of 0.2.
	for _, s := range []float64{0, 0.2, 1.5, 3.2} {
		fails(t, g, "L", Command{Type: "setVoteSpeed", Seconds: s})
	}
	fails(t, g, "p1", Command{Type: "setVoteSpeed", Seconds: 2})

	// Outside a vote it is for the next ones.
	must(t, g, "L", Command{Type: "setVoteSpeed", Seconds: 0.4})
	must(t, g, "L", Command{Type: "setVoteSpeed", Seconds: 1.6})
	if s := g.ViewFor("p1").Game.Rules.VoteSeconds; s != 1.6 {
		t.Fatalf("time per seat = %v, want 1.6", s)
	}
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	must(t, g, "L", Command{Type: "startVote"})
	*now = now.Add(countdown)
	if d := g.Deadline(); !d.Equal(now.Add(1600 * time.Millisecond)) {
		t.Fatalf("deadline = %v, want +1.6s", d.Sub(*now))
	}

	// During a vote, the seat being counted keeps the time it has had.
	*now = now.Add(time.Second)
	must(t, g, "L", Command{Type: "setVoteSpeed", Seconds: 3})
	if d := g.Deadline(); !d.Equal(now.Add(2 * time.Second)) {
		t.Fatalf("deadline = %v, want +2s", d.Sub(*now))
	}
	must(t, g, "L", Command{Type: "setVoteSpeed", Seconds: 1})
	if d := g.Deadline(); d.After(*now) {
		t.Fatalf("deadline = %v, want it reached", d.Sub(*now))
	}
	g.Expire()
	if n := g.ViewFor("p1").Game.Nominations[0]; n.Locked != 1 || n.Left != 1000 {
		t.Fatalf("after the change: %+v", n)
	}
}

func TestATravellerJoinsAtNight(t *testing.T) {
	g, _ := newScriptGame(t)
	if err := g.Join("p6", "Nachtreisende"); err != nil {
		t.Fatalf("night join failed: %v", err)
	}
	if g.space("p6") != table.Hall {
		t.Errorf("night traveller space = %q", g.space("p6"))
	}
	if v := g.ViewFor("p1"); !slices.Contains(v.Seats, "p6") || !v.Game.Players["p6"].Alive {
		t.Errorf("night traveller missing from seats/dusk: %+v", v)
	}
}

func TestLedNeighborChatAndPrivateTalks(t *testing.T) {
	g, _ := newScriptGame(t)

	// Default Comm for sets with nominations, as the observatory: neighbor chat always (except in 1-on-1),
	// leader can read neighbor chats, 1-on-1 talks via invite during free day.
	comm := g.ViewFor("p1").Comm
	if comm.PlayerChat != table.ChatNeighbors || comm.PlayerChatWhen != table.WhenAlways ||
		!comm.BlockChatInTalk || !comm.LeaderSeesChat || comm.PrivateTalk != table.TalkByInvite ||
		comm.PrivateTalkWhen != table.WhenFree {
		t.Fatalf("unexpected default comm: %+v", comm)
	}

	// Even at night, direct neighbors can write to each other, and leader can read it.
	must(t, g, "p1", map[string]any{"type": "sendChat", "target": "p2", "text": "Nachtflüstern"})
	fails(t, g, "p1", map[string]any{"type": "sendChat", "target": "p3", "text": "Kein Nachbar"})
	if len(g.ViewFor("L").Chats) != 1 || g.ViewFor("L").Chats[0].Messages[0].Text != "Nachtflüstern" {
		t.Fatalf("leader must see neighbor chat: %+v", g.ViewFor("L").Chats)
	}
	if len(g.ViewFor("p3").Chats) != 0 {
		t.Fatal("other player must not see neighbor chat")
	}

	// Secret night seat swap must NOT leak via neighbors until morning!
	must(t, g, "L", swap{Type: "swapSeats", Target: "p2", Other: "p3"})
	fails(t, g, "p1", map[string]any{"type": "sendChat", "target": "p3", "text": "Darf noch nicht"})

	// Private 1-on-1 talks are blocked at night by default (WhenFree).
	fails(t, g, "p1", map[string]any{"type": "inviteTalk", "target": "p4"})

	// Morning: new seats apply (p1 is now next to p3!), and 1-on-1 talks open!
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "p1", map[string]any{"type": "sendChat", "target": "p3", "text": "Jetzt Nachbar"})
	must(t, g, "p1", map[string]any{"type": "inviteTalk", "target": "p4"})
	must(t, g, "p4", map[string]any{"type": "acceptTalk", "target": "p1"})
	if !strings.HasPrefix(g.space("p1"), table.TalkPrefix) || g.space("p1") != g.space("p4") {
		t.Fatalf("talk spaces wrong: p1=%q p4=%q", g.space("p1"), g.space("p4"))
	}

	// While in 1-on-1 talk, neighbor chat is blocked for p1 and p4, but still works for p2<->p3.
	fails(t, g, "p1", map[string]any{"type": "sendChat", "target": "p3", "text": "Im Gespräch"})
	fails(t, g, "p3", map[string]any{"type": "sendChat", "target": "p1", "text": "Im Gespräch"})
	must(t, g, "p2", map[string]any{"type": "sendChat", "target": "p3", "text": "Wir sind frei"})

	// Keeping everybody together asks everybody back. The talk goes on until they leave it.
	must(t, g, "L", Command{Type: "setTalksLocked", On: true})
	if g.space("p1") == table.Hall || !g.Called("p1") || !g.Called("p4") {
		t.Fatal("setTalksLocked must ask those in a talk back, not end it")
	}
	must(t, g, "p1", map[string]any{"type": "move", "space": table.Hall})
	if g.space("p4") != table.Hall {
		t.Fatal("the talk must end when one is left")
	}
	fails(t, g, "p1", map[string]any{"type": "inviteTalk", "target": "p4"}) // together -> not free
	must(t, g, "p1", map[string]any{"type": "sendChat", "target": "p3", "text": "Zusammen OK"})

	// Players can still start a 1-on-1 talk with the game master meanwhile.
	must(t, g, "p1", map[string]any{"type": "inviteTalk", "target": "L"})
	must(t, g, "L", map[string]any{"type": "acceptTalk", "target": "p1"})
	if g.space("p1") != g.space("L") || !strings.HasPrefix(g.space("p1"), table.TalkPrefix) {
		t.Fatalf("leader 1-on-1 talk failed: p1=%q L=%q", g.space("p1"), g.space("L"))
	}
	// Keeping everybody together again leaves the talk with the game master alone.
	must(t, g, "L", Command{Type: "setTalksLocked", On: false})
	must(t, g, "L", Command{Type: "setTalksLocked", On: true})
	if g.Called("p1") || g.space("p1") != g.space("L") {
		t.Fatal("a talk with the game master must go on while everybody stays together")
	}
}

func TestLedCommConfigurableLeaderVisibilityAndWhisper(t *testing.T) {
	g := newTable(t)
	for i := 1; i <= 4; i++ {
		_ = g.Join("p"+string(rune('0'+i)), "P"+string(rune('0'+i)))
	}
	must(t, g, "L", map[string]any{
		"type": "setComm",
		"comm": table.Comm{
			PlayerChat:      table.ChatNeighbors,
			PlayerChatWhen:  table.WhenDay,
			BlockChatInTalk: true,
			LeaderSeesChat:  false,
			LeaderChatWhen:  table.WhenDay,
			PrivateTalk:     table.TalkOff,
			PrivateTalkWhen: table.WhenNever,
		},
	})
	must(t, g, "L", Command{Type: "deal", Roles: []string{"kartografin", "sternbilddeuterin", "souffleuse", "vakuum"}})
	begin(t, g, "L")

	// At night: both neighbor chat and whisper to leader are blocked (WhenDay).
	fails(t, g, "p1", map[string]any{"type": "sendChat", "target": "p2", "text": "Nachts zu"})
	fails(t, g, "p1", Command{Type: "whisper", Text: "Nachts auch zu"})

	// During day: both work, and leader does NOT see neighbor chat because LeaderSeesChat=false.
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "p1", map[string]any{"type": "sendChat", "target": "p2", "text": "Privat"})
	must(t, g, "p1", Command{Type: "whisper", Text: "Hallo Leitung"})
	if len(g.ViewFor("L").Chats) != 0 {
		t.Fatalf("leader must not see chats when LeaderSeesChat=false: %+v", g.ViewFor("L").Chats)
	}
}

// With a role in the set that allows it, the game master can be nominated, but only
// a game master opens that nomination. Executed, the game master does not die;
// what follows is up to them.
func TestARoleLetsPlayersNominateTheGameMaster(t *testing.T) {
	g, _ := newScriptGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	fails(t, g, "L", Command{Type: "nominate", By: "p1", Target: "L"}) // not on this script
	if g.ViewFor("p1").Game.LeadersNominable {
		t.Fatal("without such a role, game masters are not nominable")
	}

	g, _ = scriptGame(t, withRoles(`{"id": "zweifler", "name": "Zweifler", "group": "buerger", "ability": "Die Spielleitung kann nominiert werden.", "leadersNominable": true}`))
	if !g.ViewFor("p1").Game.LeadersNominable {
		t.Fatal("with the role in the set, everybody learns that game masters are nominable")
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	fails(t, g, "p1", Command{Type: "nominate", Target: "L"})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "L"})
	if n := g.ViewFor("p2").Game.Nominations[0]; n.By != "p1" || n.Target != "L" {
		t.Fatalf("nomination = %+v", n)
	}
	for _, id := range []string{"p1", "p2", "p3"} {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	accept(t, g)
	if c := g.ViewFor("p2").Game.Candidate; c != "L" {
		t.Fatalf("candidate = %q, want the game master", c)
	}
	must(t, g, "L", Command{Type: "banish"})
	v := g.ViewFor("p2").Game
	if !slices.Contains(v.Executed, "L") || v.Winner != "" || g.phase != Day {
		t.Errorf("executed %v, winner %q, phase %q", v.Executed, v.Winner, g.phase)
	}
	for _, p := range g.players() {
		if !p.alive {
			t.Errorf("%s died with the game master", p.ID)
		}
	}
}
