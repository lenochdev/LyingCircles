package led

import (
	"encoding/json"
	"errors"
	"slices"
	"strings"
	"testing"
	"time"

	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
)

// fixture is a table with the game that is played on it.
type fixture struct {
	*table.Table
	*Game
}

// views is everything a person gets to see.
type views struct {
	table.View
	Game View
}

func (f fixture) Apply(actor string, c any) error {
	raw, err := json.Marshal(c)
	if err != nil {
		return err
	}
	return f.Table.Apply(actor, raw)
}

// Join seats somebody. In the lobby they get a seat of their own, so that no
// seat is left empty, which would need a role.
func (f fixture) Join(id, name string) error {
	if f.Stage() == table.Lobby {
		if err := f.Apply("L", map[string]any{"type": "setSeats", "count": len(f.Players()) + 1}); err != nil {
			return err
		}
	}
	return f.Table.Join(id, name)
}

func (f fixture) ViewFor(id string) views {
	v := f.Table.ViewFor(id)
	return views{v, v.Game.(View)}
}

func (f fixture) space(id string) string { return f.Person(id).Space }

func (v views) spaceOf(id string) string {
	for _, p := range v.People {
		if p.ID == id {
			return p.Space
		}
	}
	return "?"
}

func (v views) json() string {
	v.View.Game = v.Game
	raw, _ := json.Marshal(v.View)
	return string(raw)
}

// swap is a command of the table.
type swap struct {
	Type   string `json:"type"`
	Target string `json:"target"`
	Other  string `json:"other"`
}

func newTable(t *testing.T) fixture {
	t.Helper()
	var kinds []*table.Kind
	for _, set := range roleset.Builtin() {
		kinds = append(kinds, Kind(set))
	}
	tb, err := table.New(kinds, "L", "Leitung", func(string) bool { return true })
	if err != nil {
		t.Fatal(err)
	}
	f := fixture{tb, tb.Game().(*Game)}
	// Empty seats would need roles; Join adds seats as people come.
	must(t, f, "L", map[string]any{"type": "setSeats", "count": 0})
	return f
}

// newGame returns a started game with players p1..p5 in their first night.
func newGame(t *testing.T) fixture {
	t.Helper()
	g := newTable(t)
	ids := joinPlayers(t, g, 5)
	byHandRoles(t, g, "L", ids, "kartografin", "sternbilddeuterin", "doppelbelichtung", "souffleuse", "vakuum")
	begin(t, g, "L")
	return g
}

// countNext counts the next seat at once, as when its time is up.
func countNext(t *testing.T, g fixture) {
	t.Helper()
	if err := g.Game.stepVote(); err != nil {
		t.Fatal(err)
	}
}

// houseRules changes the house rules, which may be during the game for some.
func houseRules(t *testing.T, g fixture, change func(*roleset.Rules)) {
	t.Helper()
	r := g.rules
	change(&r)
	must(t, g, "L", Command{Type: "setRules", Rules: &r})
}

// accept lets the nomination that waits for the game masters stand.
func accept(t *testing.T, g fixture) {
	t.Helper()
	must(t, g, "L", Command{Type: "judgeNomination", On: true})
}

// joinPlayers seats p1, p2 and so on, up to n of them.
func joinPlayers(t *testing.T, g fixture, n int) []string {
	t.Helper()
	ids := make([]string, n)
	for i := range ids {
		ids[i] = "p" + string(rune('1'+i))
		if err := g.Join(ids[i], "Person "+ids[i]); err != nil {
			t.Fatal(err)
		}
	}
	return ids
}

// byHandRoles deals the roles, which is always at random, and then puts each
// on the seat the test wants it on, as game masters may with the modifier for
// it: the first role to the first of ids, and so on.
func byHandRoles(t *testing.T, g fixture, actor string, ids []string, roles ...string) {
	t.Helper()
	must(t, g, actor, Command{Type: "deal", Roles: roles})
	must(t, g, actor, Command{Type: "setModifier", Modifier: byHand, On: true})
	for i, id := range ids {
		must(t, g, actor, Command{Type: "assign", Target: id, Role: roles[i]})
	}
}

// begin hands out the roles and starts the game.
func begin(t *testing.T, g fixture, actor string) {
	t.Helper()
	must(t, g, actor, Command{Type: "handOut"})
	must(t, g, actor, Command{Type: "start"})
}

func must(t *testing.T, g fixture, actor string, c any) {
	t.Helper()
	if err := g.Apply(actor, c); err != nil {
		t.Fatalf("%s %+v: %v", actor, c, err)
	}
}

func fails(t *testing.T, g fixture, actor string, c any) {
	t.Helper()
	if err := g.Apply(actor, c); err == nil {
		t.Fatalf("%s %+v: expected an error", actor, c)
	}
}

func TestPlayersOnlySeeTheirOwnSecrets(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "addMarker", Target: "p1", Text: "geheimer Marker"})
	must(t, g, "L", Command{Type: "whisper", Target: "p1", Text: "nur für p1"})

	for _, phase := range []Phase{Night, Day} {
		if g.phase != phase {
			must(t, g, "L", Command{Type: "nextPhase", From: g.phase})
		}
		raw := g.ViewFor("p2").json()
		for _, secret := range []string{"kartografin", "souffleuse", "vakuum", "doppelbelichtung", "geheimer Marker", "nur für p1", "visits"} {
			if strings.Contains(raw, secret) {
				t.Errorf("%s: view of p2 leaks %q", phase, secret)
			}
		}
		if v := g.ViewFor("p2"); v.Game.Role != "sternbilddeuterin" {
			t.Errorf("p2 should know to be sternbilddeuterin, got %q", v.Game.Role)
		}
	}
	if v := g.ViewFor("L"); v.Game.Players["p3"].Role != "doppelbelichtung" || v.Game.Players["p1"].Markers[0].Text != "geheimer Marker" {
		t.Error("leader must see roles and markers")
	}
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	must(t, g, "L", Command{Type: "unveil"})
	if v := g.ViewFor("p3"); v.Game.Players["p5"].Role != "vakuum" {
		t.Error("roles must be revealed at the end")
	}
}

func TestRolesAreHandedOutOnce(t *testing.T) {
	g := newGame(t)
	own := func(id, want string, side roleset.Side) {
		t.Helper()
		if v := g.ViewFor(id).Game; v.Role != want || v.Side != side {
			t.Errorf("%s sees %q (%s), want %q (%s)", id, v.Role, v.Side, want, side)
		}
	}
	noted := func(id, role, given string) {
		t.Helper()
		if v := g.ViewFor("L").Game.Players[id]; v.Role != role || v.Given != given {
			t.Errorf("the leader sees %s as %q with %q given, want %q and %q", id, v.Role, v.Given, role, given)
		}
	}
	own("p1", "kartografin", roleset.Good)
	noted("p3", "doppelbelichtung", "doppelbelichtung")

	// Changes of the leader do not reach the player, whatever the phase is.
	must(t, g, "L", Command{Type: "assign", Target: "p1", Role: "vakuum"})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	own("p1", "kartografin", roleset.Good)
	noted("p1", "vakuum", "kartografin")

	// Changes of the player do not reach anybody else.
	must(t, g, "p1", Command{Type: "setOwnRole", Role: "chronist"})
	own("p1", "chronist", roleset.Good)
	noted("p1", "vakuum", "kartografin")
	for _, id := range []string{"L", "p2"} {
		if strings.Contains(g.ViewFor(id).json(), "chronist") {
			t.Errorf("%s learns what p1 has noted", id)
		}
	}
	must(t, g, "p1", Command{Type: "setOwnRole", Role: "souffleuse"})
	own("p1", "souffleuse", roleset.Evil)
	must(t, g, "p1", Command{Type: "setOwnRole"})
	own("p1", "", "")
	fails(t, g, "p1", Command{Type: "setOwnRole", Role: "unbekannt"})
	fails(t, g, "L", Command{Type: "setOwnRole", Role: "chronist"})

	// The end reveals what the leader has noted. The next game starts afresh.
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	must(t, g, "L", Command{Type: "unveil"})
	if role := g.ViewFor("p2").Game.Players["p1"].Role; role != "vakuum" {
		t.Errorf("p1 is revealed as %q", role)
	}
	must(t, g, "L", Command{Type: "reset"})
	own("p1", "", "")
	fails(t, g, "p1", Command{Type: "setOwnRole", Role: "chronist"})
}

func TestOtherHouseRulesKeepTheChatSettings(t *testing.T) {
	g := newTable(t)
	comm := g.Comm()
	comm.PlayerChat = table.ChatAnyone
	g.SetDefaultComm(comm)
	rules := g.ViewFor("L").Game.Rules
	rules.Reveal = !rules.Reveal
	must(t, g, "L", Command{Type: "setRules", Rules: &rules})
	if g.Comm() != comm {
		t.Errorf("comm = %+v, want %+v", g.Comm(), comm)
	}
	rules.Talks = !rules.Talks
	must(t, g, "L", Command{Type: "setRules", Rules: &rules})
	if g.Comm() == comm {
		t.Error("without rooms for talks, the settings should follow")
	}
}

func TestRolesStayHiddenInLobby(t *testing.T) {
	g := newTable(t)
	_ = g.Join("p1", "Ada")
	must(t, g, "L", Command{Type: "deal", Roles: []string{"vakuum"}})
	if v := g.ViewFor("p1"); v.Game.Role != "" {
		t.Error("role must not be visible before the start")
	}
}

func TestRolesCanBeHandedOutBeforeTheStart(t *testing.T) {
	g := newTable(t)
	joinPlayers(t, g, 3)
	sees := func(id, role string, side roleset.Side, dealt int) {
		t.Helper()
		if v := g.ViewFor(id).Game; v.Role != role || v.Side != side || v.Dealt != dealt {
			t.Errorf("%s sees %q (%s), dealt %d times; want %q (%s), %d times", id, v.Role, v.Side, v.Dealt, role, side, dealt)
		}
	}
	modifiers := func(want ...string) {
		t.Helper()
		for _, id := range []string{"L", "p1", "v"} {
			if m := g.ViewFor(id).Game.Modifiers; !slices.Equal(m, want) {
				t.Errorf("%s sees the modifiers %q, want %q", id, m, want)
			}
		}
	}
	if err := g.Enter("v", "Vera"); err != nil {
		t.Fatal(err)
	}
	roles := []string{"kartografin", "sternbilddeuterin", "vakuum"}

	// Chance decides first. Only game masters hand out, once everybody has a
	// role, and before that the game cannot start.
	fails(t, g, "L", Command{Type: "handOut"})
	fails(t, g, "L", Command{Type: "assign", Target: "p1", Role: "kartografin"})
	must(t, g, "L", Command{Type: "deal", Roles: roles})
	fails(t, g, "L", Command{Type: "start"})
	fails(t, g, "p1", Command{Type: "handOut"})
	must(t, g, "L", Command{Type: "handOut"})
	who := holders(g)
	good := who["kartografin"][0]
	sees(good, "kartografin", roleset.Good, 1)
	if pv := g.ViewFor("L").Game.Players[good]; !pv.Handed || pv.Dealt != 1 {
		t.Error("the game master should see who has their role, and when they get it")
	}
	if raw := g.ViewFor(good).json(); strings.Contains(raw, "sternbilddeuterin") || strings.Contains(raw, "vakuum") || strings.Contains(raw, "handed") {
		t.Error("a player learns about the others")
	}

	// Without the modifier for it, game masters change nothing about who has
	// which role or side.
	fails(t, g, "L", Command{Type: "assign", Target: good, Role: "souffleuse"})
	fails(t, g, "L", Command{Type: "setSide", Target: good, Side: roleset.Evil})
	must(t, g, "L", Command{Type: "setSide", Target: good, Side: roleset.Good})
	fails(t, g, "p1", Command{Type: "setModifier", Modifier: byHand, On: true})
	fails(t, g, "L", Command{Type: "setModifier", Modifier: "luck", On: true})
	modifiers()

	// Switched on, everybody sees it. What changes afterwards stays with the
	// game masters until they hand out again, and keeps the modifier on.
	must(t, g, "L", Command{Type: "setModifier", Modifier: byHand, On: true})
	modifiers(byHand)
	must(t, g, "L", Command{Type: "assign", Target: good, Role: "souffleuse"})
	sees(good, "kartografin", roleset.Good, 1)
	if !g.ViewFor("L").Game.ChangedByHand || g.ViewFor(good).Game.ChangedByHand {
		t.Error("only the game masters should know that a role was changed by hand")
	}
	fails(t, g, "L", Command{Type: "setModifier", Modifier: byHand})
	must(t, g, "L", Command{Type: "handOut"})
	sees(good, "souffleuse", roleset.Evil, 2)

	// Dealt again, the roles handed out are taken back, and the modifier may go.
	must(t, g, "L", Command{Type: "deal", Roles: roles})
	sees(good, "", "", 2)
	must(t, g, "L", Command{Type: "setModifier", Modifier: byHand})
	modifiers()

	// Whoever comes later needs a role handed out too. The modifier stays in
	// sight during the game.
	if err := g.Join("p4", "Person p4"); err != nil {
		t.Fatal(err)
	}
	fails(t, g, "L", Command{Type: "handOut"})
	must(t, g, "L", Command{Type: "deal", Roles: append(roles, "chronist")})
	fails(t, g, "L", Command{Type: "start"})
	must(t, g, "L", Command{Type: "setModifier", Modifier: byHand, On: true})
	begin(t, g, "L")
	if v := g.ViewFor("p4").Game; v.Role == "" || v.Dealt != 1 {
		t.Errorf("p4 sees %q, dealt %d times", v.Role, v.Dealt)
	}
	modifiers(byHand)
	fails(t, g, "L", Command{Type: "handOut"})
	fails(t, g, "L", Command{Type: "setModifier", Modifier: byHand})
}

func TestNightChangesBecomePublicInTheMorning(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "setAlive", Target: "p2", On: false})
	must(t, g, "L", swap{Type: "swapSeats", Target: "p1", Other: "p5"})
	must(t, g, "L", map[string]any{"type": "inviteTalk", "target": "p1"})
	must(t, g, "p1", map[string]any{"type": "acceptTalk", "target": "L"})

	v := g.ViewFor("p3")
	if !v.Game.Players["p2"].Alive || v.Seats[0] != "p1" || v.Game.VotesNeeded != 0 {
		t.Error("night changes must be hidden from players")
	}
	for _, p := range v.People {
		if p.Away || p.Space != "" && p.ID != "p3" {
			t.Errorf("players must not learn who is woken at night: %+v", p)
		}
	}
	if v := g.ViewFor("p1"); v.spaceOf("L") != v.You.Space {
		t.Error("p1 must see the leader in the talk")
	}

	must(t, g, "L", Command{Type: "nextPhase", From: g.phase})
	v = g.ViewFor("p3")
	if v.Game.Players["p2"].Alive || v.Seats[0] != "p5" {
		t.Error("night changes must be public in the morning")
	}
}

func TestVoteAndBanish(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "nextPhase", From: g.phase})
	fails(t, g, "p1", Command{Type: "nominate", Target: "p2"}) // only game masters nominate

	// A hand that is up when the vote begins stays up in it, as a vote.
	must(t, g, "p3", map[string]any{"type": "hand", "on": true})

	// 4 glow, so 2 votes are enough; p5 spends the afterglow.
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	if g.ViewFor("p1").People[3].Hand != 0 || !slices.Equal(g.ViewFor("L").Game.Nominations[0].Hands, []string{"p3"}) {
		t.Fatalf("the hand of p3 must have become a vote: %+v", g.ViewFor("p1").People)
	}
	must(t, g, "p3", Command{Type: "raiseHand", On: false})
	fails(t, g, "L", Command{Type: "nominate", By: "p3", Target: "p4"})
	fails(t, g, "L", Command{Type: "nextPhase", From: Day})
	must(t, g, "p1", Command{Type: "raiseHand", On: true})
	must(t, g, "p5", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "closeVote"})
	accept(t, g)
	if g.candidate() != "p2" {
		t.Fatalf("candidate = %q", g.candidate())
	}

	// A tie saves everybody, more votes decide.
	must(t, g, "L", Command{Type: "nominate", By: "p3", Target: "p4"})
	fails(t, g, "p5", Command{Type: "raiseHand", On: true})
	must(t, g, "p1", Command{Type: "raiseHand", On: true})
	must(t, g, "p3", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "closeVote"})
	accept(t, g)
	if g.candidate() != "" {
		t.Fatal("a tie must save everybody")
	}
	fails(t, g, "L", Command{Type: "banish"})
	must(t, g, "L", Command{Type: "nominate", By: "p2", Target: "p1"})
	for _, p := range []string{"p2", "p3", "p4"} {
		must(t, g, p, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	accept(t, g)
	must(t, g, "L", Command{Type: "banish"})
	if p := g.player("p1"); p.alive || p.ghostVotes != 1 {
		t.Error("p1 must be extinguished with one vote left")
	}
}

// A nomination needs half of the living, and one vote more than the last one
// the game masters accepted. They accept or reject each one that could send
// somebody away before the day goes on; as many votes as the last accepted
// one make a tie, and a tie saves everybody.
func TestTheGameMastersAcceptNominations(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	vote := func(by, target string, hands ...string) NominationView {
		t.Helper()
		must(t, g, "L", Command{Type: "nominate", By: by, Target: target})
		for _, id := range hands {
			must(t, g, id, Command{Type: "raiseHand", On: true})
		}
		must(t, g, "L", Command{Type: "closeVote"})
		n := g.ViewFor("p5").Game.Nominations
		return n[len(n)-1]
	}
	needed := func() int { return g.ViewFor("p5").Game.VotesNeeded }
	if needed() != 3 {
		t.Fatalf("half of 5, rounded up, is 3, not %d", needed())
	}

	// Too few votes need no verdict, and there is nothing to reject.
	if n := vote("p1", "p2", "p1", "p2"); n.Verdict != "" || n.Needed != 3 {
		t.Fatalf("2 of 3: %+v", n)
	}
	fails(t, g, "L", Command{Type: "judgeNomination", On: false})

	// Enough wait for one, and nothing goes on until then.
	if n := vote("p2", "p3", "p1", "p2", "p4"); n.Verdict != "judging" {
		t.Fatalf("3 of 3: %+v", n)
	}
	for _, c := range []Command{
		{Type: "nominate", By: "p3", Target: "p4"},
		{Type: "banish"},
		{Type: "nextPhase", From: Day},
	} {
		if err := g.Apply("L", c); !errors.Is(err, errJudgeFirst) {
			t.Errorf("%s while a verdict is due: %v", c.Type, err)
		}
	}
	fails(t, g, "p1", Command{Type: "judgeNomination", On: true}) // game masters only

	// Rejected, it does not count.
	must(t, g, "L", Command{Type: "judgeNomination", On: false})
	if v := g.ViewFor("p5").Game; v.Candidate != "" || v.VotesNeeded != 3 || v.Nominations[0].Verdict != "rejected" {
		t.Fatalf("after rejecting: %+v", v)
	}

	// Accepted, it puts p4 on the block, and the next needs one vote more.
	vote("p3", "p4", "p1", "p2", "p3", "p5")
	accept(t, g)
	if v := g.ViewFor("p5").Game; v.Candidate != "p4" || v.VotesNeeded != 5 {
		t.Fatalf("after accepting 4 votes: candidate %q, needed %d", v.Candidate, v.VotesNeeded)
	}

	// As many votes are a tie and save everybody.
	if n := vote("p4", "p5", "p1", "p2", "p3", "p4"); n.Needed != 5 || n.Verdict != "judging" {
		t.Fatalf("a tie waits for a verdict as well: %+v", n)
	}
	accept(t, g)
	if v := g.ViewFor("p5").Game; v.Candidate != "" || !v.Tied || v.VotesNeeded != 5 {
		t.Fatalf("after the tie: candidate %q, tied %v, needed %d", v.Candidate, v.Tied, v.VotesNeeded)
	}
	fails(t, g, "L", Command{Type: "banish"})
	must(t, g, "L", Command{Type: "nextPhase", From: Day})
}

// The game masters may accept a nomination with too few votes anyway, the
// last one of the day, until the next begins.
func TestTooFewVotesCanBeAcceptedAnyway(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	must(t, g, "p1", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "closeVote"})
	must(t, g, "L", Command{Type: "nominate", By: "p2", Target: "p3"})
	must(t, g, "L", Command{Type: "closeVote"})
	must(t, g, "L", Command{Type: "judgeNomination", On: true}) // none at all
	v := g.ViewFor("L").Game
	if v.Nominations[1].Verdict != "accepted" || v.Candidate != "p3" {
		t.Fatalf("p3 must be on the block: %+v", v)
	}
	if v.Nominations[0].Verdict != "" {
		t.Error("only the last one of the day")
	}
	fails(t, g, "L", Command{Type: "judgeNomination", On: true}) // already accepted
	// One vote beats it now, if it reaches half of the living.
	if v.VotesNeeded != 3 {
		t.Errorf("the next needs %d", v.VotesNeeded)
	}
}

// Accepted anyway, a nomination with fewer votes puts its target on the block
// instead of whoever was there.
func TestAcceptedAnywayGoesOnTheBlock(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	for _, id := range []string{"p1", "p3", "p4"} {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	must(t, g, "L", Command{Type: "judgeNomination", On: true})
	if c := g.ViewFor("L").Game.Candidate; c != "p2" {
		t.Fatalf("candidate = %q, want p2", c)
	}
	must(t, g, "L", Command{Type: "nominate", By: "p2", Target: "p3"})
	must(t, g, "p1", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "closeVote"})
	must(t, g, "L", Command{Type: "judgeNomination", On: true})
	if c := g.ViewFor("p1").Game.Candidate; c != "p3" {
		t.Fatalf("accepted anyway, p3 must be on the block, not %q", c)
	}
}

// From a nomination until the game masters have decided on it, nobody begins a
// private talk, the game masters neither.
func TestNoTalksDuringANomination(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	fails(t, g, "L", map[string]any{"type": "inviteTalk", "target": "p1"})
	fails(t, g, "p1", map[string]any{"type": "inviteTalk", "target": "L"})
	if g.ViewFor("p1").Allowed.PrivateTalk {
		t.Error("talks are not allowed during a nomination")
	}
	for _, id := range []string{"p1", "p3", "p4"} {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	fails(t, g, "L", map[string]any{"type": "inviteTalk", "target": "p1"}) // still to decide
	must(t, g, "L", Command{Type: "judgeNomination", On: false})
	must(t, g, "L", map[string]any{"type": "inviteTalk", "target": "p1"})
}

// The tokens and marks of the players stay after the end, also in the lobby,
// where they can still set them, until the last game is cleared.
func TestNotesStayUntilTheLastGameIsCleared(t *testing.T) {
	g := newGame(t)
	must(t, g, "p1", map[string]any{"type": "note", "target": "p2", "role": "vakuum"})
	must(t, g, "p1", map[string]any{"type": "mark", "target": "p3", "text": "Hm", "on": true})
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	must(t, g, "L", Command{Type: "reset"})
	you := g.ViewFor("p1").You
	if you.Notes["p2"] != "vakuum" || len(you.Marks["p3"]) != 1 {
		t.Fatalf("the notes must stay in the lobby: %+v", you)
	}
	must(t, g, "p1", map[string]any{"type": "mark", "target": "p2", "text": "Danach", "on": true})
	must(t, g, "L", Command{Type: "resetGame"})
	if you := g.ViewFor("p1").You; you.Notes != nil || you.Marks != nil {
		t.Fatalf("clearing the last game clears the notes: %+v", you)
	}
	// Set in the lobby before the start, they go into the game.
	must(t, g, "p1", map[string]any{"type": "note", "target": "p2", "role": "vakuum"})
	must(t, g, "L", Command{Type: "deal", Roles: []string{"kartografin", "sternbilddeuterin", "doppelbelichtung", "souffleuse", "vakuum"}})
	must(t, g, "L", Command{Type: "handOut"})
	must(t, g, "L", map[string]any{"type": "start"})
	if g.ViewFor("p1").You.Notes["p2"] != "vakuum" {
		t.Error("notes from before the start stay in the game")
	}
}

// Killed in the night, a player stays alive for everybody but the game masters,
// also in the morning, until the game masters show it.
func TestKilledInTheNightShowsWhenTheGameMastersSaySo(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "setKilled", Target: "p2", On: true})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if p := g.ViewFor("p1").Game.Players["p2"]; !p.Alive || p.Killed {
		t.Fatalf("players must not see it in the morning: %+v", p)
	}
	if p := g.ViewFor("L").Game.Players["p2"]; !p.Alive || !p.Killed {
		t.Fatalf("the game masters see the mark: %+v", p)
	}
	must(t, g, "L", Command{Type: "setAlive", Target: "p2", On: false})
	if p := g.ViewFor("p1").Game.Players["p2"]; p.Alive {
		t.Fatal("shown, everybody sees p2 dead")
	}
	if g.ViewFor("L").Game.Players["p2"].Killed {
		t.Error("the mark has done its part")
	}
	// Only the living can be killed, and the mark can go again.
	must(t, g, "L", Command{Type: "setKilled", Target: "p2", On: true})
	must(t, g, "L", Command{Type: "setKilled", Target: "p3", On: true})
	must(t, g, "L", Command{Type: "setKilled", Target: "p3", On: false})
	if v := g.ViewFor("L").Game; v.Players["p2"].Killed || v.Players["p3"].Killed {
		t.Error("no mark on the dead, none taken back")
	}
}

// Counted, a nomination can still be called off or begun again until the game
// masters have decided on it, and the votes of the dead come back.
func TestCountedNominationCanBeUndone(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	ghost := func() int { return g.ViewFor("L").Game.Players["p5"].GhostVotes }
	if ghost() != 1 {
		t.Fatalf("p5 has %d votes, want 1", ghost())
	}
	vote := func(ids ...string) {
		t.Helper()
		must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
		for _, id := range ids {
			must(t, g, id, Command{Type: "raiseHand", On: true})
		}
		must(t, g, "L", Command{Type: "closeVote"})
	}
	// Enough votes, waiting for a verdict: called off.
	vote("p1", "p3", "p5")
	if g.judging() == nil || ghost() != 0 {
		t.Fatalf("the vote must wait for a verdict and use up the vote of p5: %d", ghost())
	}
	must(t, g, "L", Command{Type: "cancelVote"})
	if len(g.ViewFor("L").Game.Nominations) != 0 || ghost() != 1 {
		t.Fatalf("called off, nothing stays and p5 votes again: %d", ghost())
	}
	// Too few votes: begun again, by the same about the same.
	vote("p5")
	must(t, g, "L", Command{Type: "restartVote"})
	v := g.ViewFor("L").Game
	if n := v.Nominations; len(n) != 1 || !n[0].Open || n[0].By != "p1" || n[0].Target != "p2" || n[0].Votes != 0 {
		t.Fatalf("begun again: %+v", n)
	}
	if ghost() != 1 {
		t.Error("p5 votes again")
	}
	// Going on, it begins again too, but decided it stays.
	must(t, g, "p3", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "restartVote"})
	if g.vote() == nil || len(g.vote().hands) != 0 {
		t.Error("begun again from the start")
	}
	for _, id := range []string{"p1", "p3", "p4"} {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	must(t, g, "L", Command{Type: "judgeNomination", On: true})
	fails(t, g, "L", Command{Type: "cancelVote"})
	fails(t, g, "L", Command{Type: "restartVote"})
}

func TestCancelledVoteDoesNotCount(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: g.phase})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	must(t, g, "L", Command{Type: "cancelVote"})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
}

func TestSpaces(t *testing.T) {
	g := newGame(t)
	fails(t, g, "p1", Command{Type: "move", Space: table.Hall}) // night
	must(t, g, "L", Command{Type: "nextPhase", From: g.phase})

	// Side rooms have no locks: whoever wants to be alone starts a private talk.
	must(t, g, "p1", Command{Type: "move", Space: "room-1"})
	fails(t, g, "p1", Command{Type: "lock", Space: "room-1", On: true})
	fails(t, g, "L", Command{Type: "lock", Space: "room-1", On: true})
	must(t, g, "p2", Command{Type: "move", Space: "room-1"})
	must(t, g, "p2", Command{Type: "move", Space: table.Hall})
	fails(t, g, "p2", Command{Type: "move", Space: table.ChamberPrefix + "p1"})
	if v := g.ViewFor("L"); len(v.Game.Visits["room-1"]) != 2 {
		t.Error("leader must see the visits of the day")
	}

	// Calling everybody together asks p1 back, and the gong sounds for all.
	calls := g.ViewFor("p3").Calls
	must(t, g, "L", Command{Type: "gather"})
	if g.space("p1") != "room-1" || !g.Called("p1") {
		t.Error("p1 must be asked back, not pulled out")
	}
	must(t, g, "p1", Command{Type: "move", Space: table.Hall})
	if g.Called("p1") {
		t.Error("p1 has come back")
	}
	must(t, g, "L", Command{Type: "gather"})
	if g.ViewFor("p3").Calls != calls+2 {
		t.Errorf("the gong must sound for everybody each time, also with all there: %d calls", g.ViewFor("p3").Calls-calls)
	}
	// During a vote nobody goes to a side room.
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	fails(t, g, "p2", Command{Type: "move", Space: "room-1"})
	must(t, g, "L", Command{Type: "cancelVote"})
	must(t, g, "p2", Command{Type: "move", Space: "room-1"})
}

// The game masters show their notes to a player, or a role to everybody, only
// if the house rules let them, which they can say during the game as well.
// Nothing else of the house rules changes then.
func TestShowingNotesAndRolesTakesHouseRules(t *testing.T) {
	g := newGame(t)
	fails(t, g, "L", Command{Type: "setSeesNotes", Target: "p2", On: true})
	fails(t, g, "L", Command{Type: "setRevealed", Target: "p2", On: true})
	houseRules(t, g, func(r *roleset.Rules) { r.ShowNotes, r.ShowRoles = true, true })
	must(t, g, "L", Command{Type: "setSeesNotes", Target: "p2", On: true})
	must(t, g, "L", Command{Type: "setRevealed", Target: "p2", On: true})
	r := g.rules
	r.Talks = !r.Talks
	fails(t, g, "L", Command{Type: "setRules", Rules: &r})
	// Switched off again, they can still be taken back.
	houseRules(t, g, func(r *roleset.Rules) { r.ShowNotes, r.ShowRoles = false, false })
	must(t, g, "L", Command{Type: "setSeesNotes", Target: "p2", On: false})
	must(t, g, "L", Command{Type: "setRevealed", Target: "p2", On: false})
}

func TestPlayersCannotUseLeaderCommands(t *testing.T) {
	g := newGame(t)
	for _, c := range []string{"kick", "promote", "demote", "setComm", "setRoleset", "swapSeats", "deal", "assign", "setSide",
		"setBluffs", "addGlobal", "removeGlobal", "setSeesNotes", "setRevealed", "setTraveller",
		"setVotePolicy", "setPlayerVote", "setCandidate", "judgeNomination", "setTalksLocked",
		"start", "nextPhase",
		"setAlive", "setKilled", "setGhostVotes", "setVoteWeight", "addMarker", "removeMarker",
		"startVote", "pauseVote", "closeVote", "cancelVote", "restartVote",
		"banish", "execute", "exile", "removeTraveller",
		"gather", "end", "reset"} {
		if err := g.Apply("p1", Command{Type: c, Target: "p1"}); err != table.ErrLeaderOnly {
			t.Errorf("%s: got %v", c, err)
		}
	}
}

// Nobody sends anybody else to another room, not even the game masters.
func TestNobodyMovesOthers(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: g.phase})
	fails(t, g, "L", Command{Type: "movePlayer", Target: "p1", Space: "room-1"})
	if g.space("p1") != table.Hall {
		t.Errorf("p1 is in %s", g.space("p1"))
	}
}

func TestSecondLeader(t *testing.T) {
	g := newGame(t)
	fails(t, g, "L", Command{Type: "promote", Target: "p1"}) // would reveal everything
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	must(t, g, "L", Command{Type: "reset"})

	fails(t, g, "L", Command{Type: "demote", Target: "L"}) // somebody has to lead
	must(t, g, "L", Command{Type: "promote", Target: "p1"})
	fails(t, g, "L", Command{Type: "promote", Target: "p2"})
	// The seat p1 has left would need a role.
	must(t, g, "L", Command{Type: "setSeats", Count: 4})
	roles := []string{"sternbilddeuterin", "doppelbelichtung", "souffleuse", "vakuum"}
	must(t, g, "p1", Command{Type: "deal", Roles: roles})
	begin(t, g, "p1")

	v := g.ViewFor("p1")
	if !v.You.Leads || v.Game.Role != "" || len(v.People) != 6 || len(v.Seats) != 4 || v.Game.Players[v.Seats[0]].Role == "" {
		t.Errorf("p1 must see the game as a leader: %+v", v)
	}
	fails(t, g, "L", Command{Type: "demote", Target: "p1"})

	// Each leader talks with somebody else; nobody learns about the other talk.
	must(t, g, "L", map[string]any{"type": "inviteTalk", "target": "p2"})
	must(t, g, "p2", map[string]any{"type": "acceptTalk", "target": "L"})
	must(t, g, "p1", map[string]any{"type": "inviteTalk", "target": "p3"})
	must(t, g, "p3", map[string]any{"type": "acceptTalk", "target": "p1"})
	if v := g.ViewFor("p2"); v.spaceOf("L") != v.You.Space || v.spaceOf("p1") != "" {
		t.Errorf("p2 must only see the leader in the own talk: %+v", v.People)
	}
	must(t, g, "p1", Command{Type: "whisper", Target: "p3", Text: "Hallo"})
	if m := g.ViewFor("p3").Game.Messages; len(m) != 1 || m[0].From != "p1" {
		t.Errorf("messages of p3: %+v", m)
	}

	// Both end their talks and the night at the same moment, which must not
	// skip the day.
	must(t, g, "L", map[string]any{"type": "leaveTalk"})
	must(t, g, "p1", map[string]any{"type": "leaveTalk"})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "p1", Command{Type: "nextPhase", From: Night})
	if g.phase != Day || g.round != 1 {
		t.Errorf("phase %s %d", g.phase, g.round)
	}
	for _, id := range []string{"L", "p1", "p2", "p3", "p4", "p5"} {
		if g.space(id) != table.Hall {
			t.Errorf("%s is in %s in the morning", id, g.space(id))
		}
	}
}

func TestFormerLeaderDoesNotKnowTheRoles(t *testing.T) {
	g := newTable(t)
	_ = g.Join("p1", "Ada")
	_ = g.Join("p2", "Bela")
	must(t, g, "L", Command{Type: "promote", Target: "p1"})
	must(t, g, "L", Command{Type: "setSeats", Count: 1})
	must(t, g, "L", Command{Type: "deal", Roles: []string{"vakuum"}})
	must(t, g, "p1", Command{Type: "demote", Target: "L"})
	if v := g.ViewFor("L"); v.You.Leads || !slices.Contains(v.Seats, "L") {
		t.Errorf("L must be a player: %+v", v)
	}
	fails(t, g, "L", Command{Type: "start"})
	for _, p := range g.players() {
		if p.role != "" {
			t.Errorf("%s still has the role %s", p.ID, p.role)
		}
	}
}

func TestJoinAndReset(t *testing.T) {
	g := newGame(t)
	if err := g.Join("p6", "Neu"); err != table.ErrRunning {
		t.Errorf("join while running: %v", err)
	}
	must(t, g, "L", Command{Type: "end", Side: roleset.Evil})
	must(t, g, "L", Command{Type: "reset"})
	if err := g.Join("p6", "  person   P1 "); err != table.ErrNameTaken {
		t.Errorf("duplicate name: %v", err)
	}
	if err := g.Join("p6", "Neu"); err != nil {
		t.Error(err)
	}
	if !strings.Contains(g.ViewFor("p1").json(), "kartografin") {
		t.Error("the last game must stay on view in the lobby")
	}
	fails(t, g, "p1", Command{Type: "resetGame"})
	must(t, g, "L", Command{Type: "resetGame"})
	if strings.Contains(g.ViewFor("p1").json(), "kartografin") {
		t.Error("roles must be cleared when the game masters reset the game")
	}
	fails(t, g, "L", Command{Type: "resetGame"})
}

// In the lobby the last game stays on view as at its end, until the game
// masters clear it, deal again or load another set. Meanwhile only what is
// for the next game can change, and the game masters can still set roles and
// reminders on the last one, as players can their tokens and marks.
func TestTheLastGameStaysOnViewInTheLobby(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "setAlive", Target: "p2", On: false})
	must(t, g, "L", Command{Type: "addMarker", Target: "p3", Role: "kartografin", Text: "Gesehen", Public: true})
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	must(t, g, "L", Command{Type: "reset"})
	v := g.ViewFor("p1").Game
	if !v.Aftermath || v.Winner != roleset.Good || v.Players["p2"].Alive || v.Players["p4"].Role != "souffleuse" || len(v.Players["p3"].Markers) != 1 {
		t.Fatalf("the end must stay on view: %+v", v)
	}
	if err := g.Start(); err == nil {
		t.Error("the last game must be cleared before the next")
	}
	byHand := g.changedByHand
	must(t, g, "L", Command{Type: "assign", Target: "p1", Role: "vakuum"})
	must(t, g, "L", Command{Type: "addMarker", Target: "p1", Text: "Danach"})
	if v := g.ViewFor("L").Game; v.Players["p1"].Role != "vakuum" || len(v.Players["p1"].Markers) != 1 || g.changedByHand != byHand {
		t.Fatalf("the last game must take roles and reminders without a deal by hand: %+v", v.Players["p1"])
	}
	fails(t, g, "L", Command{Type: "handOut"})
	fails(t, g, "p1", Command{Type: "setOwnRole", Role: "vakuum"})
	r := g.rules
	r.Talks = !r.Talks
	must(t, g, "L", Command{Type: "setRules", Rules: &r})
	must(t, g, "L", Command{Type: "deal", Roles: []string{"kartografin", "sternbilddeuterin", "doppelbelichtung", "souffleuse", "vakuum"}})
	if v := g.ViewFor("p1").Game; v.Aftermath || v.Winner != "" || !v.Players["p2"].Alive || v.Players["p4"].Role != "" {
		t.Fatalf("dealing again must clear the last game: %+v", v)
	}
}

// newHunt returns a started vampire game in its first night. The clan is p1
// and p2, p3 is the seer, p4 to p6 have no ability.
func newHunt(t *testing.T) fixture {
	t.Helper()
	g := newTable(t)
	must(t, g, "L", map[string]string{"type": "pick", "game": "vampire"})
	g.Game = g.Table.Game().(*Game)
	ids := joinPlayers(t, g, 6)
	byHandRoles(t, g, "L", ids, "vampir", "vampir", "seherin", "dorfbewohner", "dorfbewohner", "dorfbewohner")
	begin(t, g, "L")
	return g
}

func TestClanWakesUpInSecret(t *testing.T) {
	g := newHunt(t)
	fails(t, g, "p1", Command{Type: "wake", Group: "clan"})
	fails(t, g, "L", Command{Type: "wake", Group: "begabte"})
	quiet := g.ViewFor("p3").json()
	must(t, g, "L", Command{Type: "wake", Group: "clan"})
	if g.ViewFor("p3").json() != quiet {
		t.Error("the view of p3 must not change when the clan wakes up")
	}
	for _, id := range []string{"L", "p1", "p2"} {
		if g.space(id) != "den-clan" {
			t.Errorf("%s is in %s", id, g.space(id))
		}
	}
	v := g.ViewFor("p1")
	if v.spaceOf("p2") != "den-clan" || v.spaceOf("L") != "den-clan" || v.spaceOf("p3") != "" || len(v.Game.Allies) != 1 {
		t.Errorf("p1 must see the clan and nobody else: %s", v.json())
	}
	for _, id := range []string{"p3", "p4"} {
		v := g.ViewFor(id)
		if strings.Contains(v.json(), "den-") || strings.Contains(v.json(), "Höhle") || v.spaceOf("p1") != "" || v.spaceOf("L") != "" {
			t.Errorf("%s learns about the clan: %s", id, v.json())
		}
		fails(t, g, id, Command{Type: "move", Space: "den-clan"})
	}

	must(t, g, "L", Command{Type: "sleep", Group: "clan"})
	if g.space("p1") != table.Hall || g.space("L") != table.Hall {
		t.Error("everybody must go back to the hall")
	}

	// Out of the game means out of the clan, and no den by day.
	must(t, g, "L", Command{Type: "setAlive", Target: "p2", On: false})
	must(t, g, "L", Command{Type: "wake", Group: "clan"})
	if g.space("p2") == "den-clan" {
		t.Error("p2 must not wake up any more")
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	fails(t, g, "L", Command{Type: "wake", Group: "clan"})
	fails(t, g, "p1", Command{Type: "move", Space: "den-clan"})
	if g.space("p1") != table.Hall {
		t.Error("the clan must be at the square in the morning")
	}
}

func TestBallot(t *testing.T) {
	g := newHunt(t)
	fails(t, g, "L", Command{Type: "openPoll"}) // night
	must(t, g, "L", Command{Type: "setAlive", Target: "p6", On: false})
	if g.ViewFor("p4").Game.Players["p6"].Role != "" {
		t.Error("nobody must learn at night who is out")
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if r := g.ViewFor("p4").Game.Players["p6"].Role; r != "dorfbewohner" {
		t.Errorf("the role of p6 must be revealed, got %q", r)
	}
	fails(t, g, "p3", Command{Type: "cast", Target: "p1"})
	must(t, g, "L", Command{Type: "openPoll"})
	fails(t, g, "p6", Command{Type: "cast", Target: "p1"}) // no ghost votes here
	fails(t, g, "p3", Command{Type: "cast", Target: "p6"})
	fails(t, g, "L", Command{Type: "cast", Target: "p1"})
	fails(t, g, "L", Command{Type: "nextPhase", From: Day})

	must(t, g, "p3", Command{Type: "cast", Target: "p1"})
	must(t, g, "p1", Command{Type: "cast", Target: "p3"})
	for _, id := range []string{"p3", "L"} {
		poll := g.ViewFor(id).Game.Polls[0]
		if len(poll.Voters) != 2 || poll.Votes["p1"] != "" || id == "L" && len(poll.Votes) != 0 {
			t.Errorf("%s sees votes before they are counted: %+v", id, poll)
		}
	}
	must(t, g, "L", Command{Type: "closeVote"})
	if g.candidate() != "" {
		t.Error("a tie must have no winner")
	}
	fails(t, g, "L", Command{Type: "banish"})

	must(t, g, "L", Command{Type: "openPoll"})
	must(t, g, "p3", Command{Type: "cast", Target: "p4"})
	must(t, g, "p3", Command{Type: "cast"}) // takes it back
	must(t, g, "p4", Command{Type: "cast", Target: "p1"})
	must(t, g, "p5", Command{Type: "cast", Target: "p1"})
	must(t, g, "p2", Command{Type: "cast", Target: "p5"})
	must(t, g, "L", Command{Type: "closeVote"})
	if v := g.ViewFor("p5").Game; v.Candidate != "p1" || v.Polls[1].Votes["p2"] != "p5" {
		t.Errorf("after counting everybody sees the votes: %+v", v)
	}
	must(t, g, "L", Command{Type: "banish"})
	if p := g.ViewFor("p5").Game.Players["p1"]; p.Alive || p.Role != "vampir" || p.GhostVotes != 0 {
		t.Errorf("p1 is %+v", p)
	}
}

func TestHouseRules(t *testing.T) {
	g := newHunt(t)
	fails(t, g, "L", Command{Type: "setRules", Rules: &roleset.Rules{}})
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	must(t, g, "L", Command{Type: "reset"})
	if n := len(g.ViewFor("p1").Spaces); n != 1 {
		t.Errorf("there are %d spaces without private talks", n)
	}
	fails(t, g, "p1", Command{Type: "setRules", Rules: &roleset.Rules{}})
	must(t, g, "L", Command{Type: "setRules", Rules: &roleset.Rules{Vote: "other", GhostVote: true, Talks: true}})
	if r := g.ViewFor("p1").Game.Rules; r.Vote != roleset.Ballot || !r.GhostVote || r.Reveal {
		t.Errorf("rules: %+v", r)
	}
	if *g.set.Rules == g.rules {
		t.Error("house rules of one room must not change the set for others")
	}
	must(t, g, "p1", Command{Type: "move", Space: "room-1"})

	// The same role several times, but not more often than the set allows.
	fails(t, g, "L", Command{Type: "deal", Roles: []string{"seherin", "seherin", "vampir", "dorfbewohner", "dorfbewohner", "dorfbewohner"}})
	must(t, g, "L", Command{Type: "deal", Roles: []string{"seherin", "vampir", "vampir", "dorfbewohner", "dorfbewohner", "dorfbewohner"}})
	begin(t, g, "L")
	must(t, g, "L", Command{Type: "setAlive", Target: "p6", On: false})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if g.ViewFor("p1").Game.Players["p6"].Role != "" {
		t.Error("the role of p6 must stay secret")
	}
	must(t, g, "L", Command{Type: "openPoll"})
	must(t, g, "p6", Command{Type: "cast", Target: "p1"})
	must(t, g, "L", Command{Type: "closeVote"})
	must(t, g, "L", Command{Type: "openPoll"})
	fails(t, g, "p6", Command{Type: "cast", Target: "p1"}) // used up
}

func TestUncountedBallotStaysSecret(t *testing.T) {
	g := newHunt(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "openPoll"})
	must(t, g, "p3", Command{Type: "cast", Target: "p1"})
	must(t, g, "L", Command{Type: "end", Side: roleset.Evil})
	must(t, g, "L", Command{Type: "unveil"})
	if v := g.ViewFor("p1").Game; len(v.Polls) != 0 || v.Players["p3"].Role != "seherin" {
		t.Errorf("at the end: %+v", v)
	}
}

// Everybody reads the names of the spaces and the errors in their own language.
func TestBilingual(t *testing.T) {
	g := newTable(t)
	v := g.ViewFor("L")
	if len(v.Spaces) < 2 {
		t.Fatalf("spaces: %+v", v.Spaces)
	}
	for _, s := range v.Spaces {
		// A message of the catalog, or a word of the set in English and German.
		if s.Name.Key == "" && (s.Name.En == "" || s.Name.De == "") {
			t.Errorf("space %s is called %#v", s.ID, s.Name)
		}
	}
	err := g.Apply("L", Command{Type: "setRoleset", Set: json.RawMessage(`{"id": "x"}`)})
	if msg, ok := table.RuleText(err); !ok || msg.Key != "server.roleset.needIdAndName" {
		t.Errorf("a broken set gives %v", err)
	}
	err = newGame(t).Apply("L", Command{Type: "setGhostVotes", Target: "p1", Count: 9})
	if msg, ok := table.RuleText(err); !ok || msg.Key != "server.led.ghostVotes" || msg.Args()["max"] != float64(maxGhostVotes) {
		t.Errorf("got %v", err)
	}
}

func TestTheGallerySeesWhatIsPublicOrWhatTheLeadersSee(t *testing.T) {
	g := newGame(t) // first night
	for id, name := range map[string]string{"v": "Visitor", "s": "Spectator"} {
		if err := g.Enter(id, name); err != nil {
			t.Fatal(err)
		}
	}
	fails(t, g, "v", Command{Type: "nominate", Target: "p1"})
	must(t, g, "L", Command{Type: "letSee", Target: "s", On: true})

	visitor, spectator := g.ViewFor("v"), g.ViewFor("s")
	if visitor.You.Leads || spectator.You.Leads || !spectator.You.SeesAll || visitor.You.SeesAll {
		t.Fatal("nobody in the gallery leads, only the spectator sees everything")
	}
	if g.state["v"] != nil || visitor.Game.MayVote || visitor.Game.Role != "" {
		t.Errorf("a visitor does not play: %s", visitor.json())
	}
	for id, p := range visitor.Game.Players {
		if p.Role != "" || p.Side != "" {
			t.Errorf("the visitor knows the role of %s: %s", id, visitor.json())
		}
	}
	for id, p := range spectator.Game.Players {
		if p.Role == "" {
			t.Errorf("the spectator does not know the role of %s", id)
		}
	}
	if visitor.spaceOf("p1") != "" || spectator.spaceOf("p1") != table.Hall {
		t.Error("at night only the spectator knows where everybody is")
	}
}

// At night everybody stays in the hall and can talk, and nobody sees who is
// woken: neither players nor visitors learn who is away. Spectators who see
// everything see whom the game master talks with.
func TestAtNightNobodySeesWhoIsAway(t *testing.T) {
	g := newGame(t) // first night
	for id, name := range map[string]string{"v": "Visitor", "s": "Spectator"} {
		if err := g.Enter(id, name); err != nil {
			t.Fatal(err)
		}
	}
	must(t, g, "L", Command{Type: "letSee", Target: "s", On: true})
	for _, id := range []string{"L", "p1", "p2", "v", "s"} {
		if g.space(id) != table.Hall {
			t.Fatalf("%s spends the night in %q", id, g.space(id))
		}
	}

	// Not a single byte tells the others that somebody is woken.
	before := map[string]string{"p2": g.ViewFor("p2").json(), "v": g.ViewFor("v").json()}
	must(t, g, "L", map[string]any{"type": "inviteTalk", "target": "p1"})
	must(t, g, "p1", map[string]any{"type": "acceptTalk", "target": "L"})
	talk := g.space("L")
	for _, id := range []string{"p2", "v"} {
		if after := g.ViewFor(id).json(); after != before[id] {
			t.Errorf("the view of %s changes when the game master talks with p1:\n%s\n%s", id, before[id], after)
		}
	}
	// Those in the talk keep a silent place in the voice room of the hall.
	for _, id := range []string{"L", "p1"} {
		if v := g.ViewFor(id); v.You.Linger != table.Hall {
			t.Errorf("%s must linger in the hall: %q", id, v.You.Linger)
		}
	}
	if v := g.ViewFor("p2"); v.You.Linger != "" {
		t.Errorf("who is in the hall does not linger: %q", v.You.Linger)
	}
	for _, id := range []string{"p2", "v"} {
		v := g.ViewFor(id)
		for _, p := range v.People {
			if p.Away || p.Space != "" && p.ID != id {
				t.Errorf("%s learns where %s is: %+v", id, p.ID, p)
			}
		}
		if len(v.Talks) != 0 {
			t.Errorf("%s sees talks: %+v", id, v.Talks)
		}
	}
	spectator := g.ViewFor("s")
	if spectator.spaceOf("L") != talk || spectator.spaceOf("p1") != talk || len(spectator.Talks) != 1 {
		t.Errorf("the spectator must see whom the game master talks with: %+v", spectator.Talks)
	}

	// Whoever leaves the talk comes back to the hall.
	must(t, g, "p1", map[string]any{"type": "leaveTalk"})
	if g.space("p1") != table.Hall || g.space("L") != table.Hall {
		t.Fatalf("p1=%q L=%q", g.space("p1"), g.space("L"))
	}

	// By day everybody sees again who is away. Whoever goes keeps the hall
	// all the same, so that coming back takes no new connection.
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "p2", map[string]any{"type": "move", "space": "room-1"})
	if v := g.ViewFor("p2"); v.You.Linger != table.Hall {
		t.Errorf("by day too, p2 must linger in the hall: %q", v.You.Linger)
	}
	for _, p := range g.ViewFor("p3").People {
		if p.ID == "p2" && (!p.Away || p.Space != "room-1") {
			t.Errorf("by day p3 must see that p2 is away: %+v", p)
		}
	}
}

// With the modifiers to hide roles and sides, nobody learns their own role or side. They
// note it themselves once the game master has told them.
func TestNobodyKnowsTheirOwnRole(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", map[string]any{"type": "setModifier", "modifier": roleset.HideRoles, "on": true})
	must(t, g, "L", map[string]any{"type": "setModifier", "modifier": roleset.HideSides, "on": true})
	ids := joinPlayers(t, g, 5)
	byHandRoles(t, g, "L", ids, "kartografin", "sternbilddeuterin", "doppelbelichtung", "souffleuse", "vakuum")
	begin(t, g, "L")
	if v := g.ViewFor("p1").Game; v.Role != "" || v.Side != "" {
		t.Fatalf("p1 knows role %q and side %q", v.Role, v.Side)
	}
	if v := g.ViewFor("L").Game.Players["p1"]; v.Role != "kartografin" {
		t.Error("the game master must still know the role")
	}
	must(t, g, "p1", Command{Type: "setOwnRole", Role: "kartografin", Side: "good"})
	if v := g.ViewFor("p1").Game; v.Role != "kartografin" {
		t.Errorf("p1 must keep the role noted for themselves, not %q", v.Role)
	}
}

func TestTheChatWithTheLeadersFades(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "whisper", Target: "p1", Text: "erste"})
	must(t, g, "p1", Command{Type: "whisper", Text: "zweite"})
	if next := g.Table.NextFade(); next.IsZero() || next.After(time.Now().Add(table.MessageLife)) {
		t.Fatalf("the first message fades at %v", next)
	}
	g.Table.Fade(time.Now().Add(table.MessageLife + time.Second))
	if v := g.ViewFor("p1"); len(v.Game.Messages) != 0 {
		t.Fatalf("the messages must be gone: %+v", v.Game.Messages)
	}
	if !g.Table.NextFade().IsZero() {
		t.Error("nothing left to fade")
	}
}

// Empty seats belong to the game: they get roles, stay when it starts and are
// taken over with their role. Game masters add seats during the game too.
func TestEmptySeatsBelongToTheGame(t *testing.T) {
	g := newTable(t)
	for _, id := range []string{"p1", "p2", "p3"} {
		if err := g.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	must(t, g, "L", Command{Type: "setSeats", Count: 5})
	seats := g.ViewFor("L").Seats
	empty := seats[3]
	if len(seats) != 5 || !g.Person(empty).Free || g.Person(seats[4]).Name != "" {
		t.Fatalf("two empty seats must be free seats: %q", seats)
	}
	fails(t, g, "L", Command{Type: "deal", Roles: []string{"kartografin", "sternbilddeuterin", "vakuum"}})
	must(t, g, "L", Command{Type: "deal", Roles: []string{"kartografin", "sternbilddeuterin", "doppelbelichtung", "souffleuse", "vakuum"}})
	role := g.player(empty).role
	if role == "" {
		t.Fatal("the empty seat must get a role")
	}

	// Whoever sits down there keeps who they are and gets the role.
	if err := g.Enter("v", "Vera"); err != nil {
		t.Fatal(err)
	}
	must(t, g, "v", map[string]any{"type": "sit", "seat": 3})
	if s := g.ViewFor("L").Seats; s[3] != "v" || g.player("v").role != role || g.Person(empty) != nil {
		t.Fatalf("v must sit on the seat with its role: %q, role %q", s, g.player("v").role)
	}
	// Who stands up leaves the seat with its role.
	p1role := g.player("p1").role
	must(t, g, "p1", map[string]any{"type": "stand"})
	if seat := g.Person(g.ViewFor("L").Seats[0]); seat == nil || !seat.Free || seat.Name != "" || g.player(seat.ID).role != p1role {
		t.Fatalf("the seat of p1 must be free with its role: %+v", seat)
	}

	// The seats stay when the game starts, and more come for travellers.
	begin(t, g, "L")
	if s := g.ViewFor("p2").Seats; len(s) != 5 {
		t.Fatalf("all seats must stay: %q", s)
	}
	must(t, g, "L", Command{Type: "setSeats", Count: 6})
	added := g.ViewFor("L").Seats[5]
	if !g.Person(added).Free || !g.player(added).alive || !g.player(added).traveller {
		t.Fatalf("a new seat must be free and for a traveller: %+v", g.Person(added))
	}
	// Seats go with what the game knows of them, as travellers do.
	fails(t, g, "L", Command{Type: "setSeats", Count: 5})
	must(t, g, "L", Command{Type: "removeTraveller", Target: added})
	if s := g.ViewFor("L").Seats; len(s) != 5 || g.Person(added) != nil {
		t.Fatalf("the new seat must be gone: %q", s)
	}
}

func TestKickedPlayersLeaveTheirRole(t *testing.T) {
	g := newTable(t)
	for _, id := range []string{"p1", "p2"} {
		if err := g.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	must(t, g, "L", Command{Type: "deal", Roles: []string{"kartografin", "vakuum"}})
	role := g.player("p1").role
	must(t, g, "L", map[string]any{"type": "kick", "target": "p1"})
	seat := g.Person(g.ViewFor("L").Seats[0])
	if seat == nil || seat.ID == "p1" || !seat.Free || g.player(seat.ID).role != role || g.Person("p1") != nil {
		t.Fatalf("the seat of p1 must be free with its role: %+v", seat)
	}
}

// Markers change how a hand counts, worked out when its seat is counted.
func TestMarkersChangeVotesWhenTheyAreCounted(t *testing.T) {
	g := newGame(t)
	three, negative := 3, -1
	fails(t, g, "L", Command{Type: "addMarker", Text: "3", Votes: &three}) // only on a person
	big := 11
	fails(t, g, "L", Command{Type: "addMarker", Target: "p1", Text: "11", Votes: &big})
	must(t, g, "L", Command{Type: "addMarker", Target: "p1", Text: "3 Stimmen", Votes: &three})
	must(t, g, "L", Command{Type: "addMarker", Target: "p2", Text: "Negativ", Votes: &negative})
	if v := g.ViewFor("p1").Game.Players["p1"]; len(v.Markers) != 0 {
		t.Fatalf("a hidden marker must stay hidden: %+v", v.Markers)
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "nominate", By: "p3", Target: "p4"})
	for _, id := range []string{"p1", "p2", "p3"} {
		must(t, g, id, Command{Type: "raiseHand", On: true})
	}
	if n := g.ViewFor("L").Game.Nominations[0]; n.Expected != 3 {
		t.Fatalf("3 - 1 + 1 = 3, got %+v", n)
	}
	// The count begins after p4: p5, p1, p2, p3, p4. Once p1 is counted, the
	// marker no longer matters; until p2 is, it can still be taken away.
	if o := g.ViewFor("L").Game.Nominations[0].Order; !slices.Equal(o, []string{"p5", "p1", "p2", "p3", "p4"}) {
		t.Fatalf("order = %q", o)
	}
	countNext(t, g)
	countNext(t, g)
	if n := g.ViewFor("L").Game.Nominations[0]; n.Votes != 3 {
		t.Fatalf("p1 must count 3: %+v", n)
	}
	must(t, g, "L", Command{Type: "removeMarker", Target: "p1", Text: "3 Stimmen"})
	must(t, g, "L", Command{Type: "removeMarker", Target: "p2", Text: "Negativ"})
	must(t, g, "L", Command{Type: "closeVote"})
	n := g.ViewFor("p5").Game.Nominations[0]
	if n.Open || n.Votes != 3+1+1 {
		t.Fatalf("result = %+v", n)
	}
}

// After the end the game masters uncover the roles one by one, or all at
// once. Nobody learns who has won before every role is uncovered.
func TestRolesAreUncoveredAfterTheEnd(t *testing.T) {
	g := newGame(t)
	fails(t, g, "L", Command{Type: "unveil"}) // not before the end
	must(t, g, "L", Command{Type: "end", Side: roleset.Evil})
	if g.Stage() != table.Ended {
		t.Fatalf("stage = %s", g.Stage())
	}
	v := g.ViewFor("p3")
	if !v.Game.Unveiling || v.Game.Winner != "" || len(v.Game.Bluffs) != 0 {
		t.Fatalf("nothing may be known yet: %+v", v.Game)
	}
	if raw := v.json(); strings.Contains(raw, "vakuum") || strings.Contains(raw, `"evil"`) {
		t.Fatalf("the view of p3 leaks roles or the winner: %s", raw)
	}
	if v := g.ViewFor("L").Game; v.Winner != roleset.Evil || v.Players["p5"].Role != "vakuum" {
		t.Fatalf("the game master knows everything: %+v", v)
	}

	fails(t, g, "p3", Command{Type: "unveil", Target: "p5"})
	fails(t, g, "L", Command{Type: "unveil", Target: "L"})
	must(t, g, "L", Command{Type: "unveil", Target: "p5"})
	v = g.ViewFor("p3")
	if p5 := v.Game.Players["p5"]; p5.Role != "vakuum" || p5.Side != roleset.Evil || v.Game.Players["p1"].Role != "" {
		t.Fatalf("only p5 is uncovered: %+v", v.Game.Players)
	}
	if !slices.Equal(v.Game.Unveiled, []string{"p5"}) || v.Game.Winner != "" {
		t.Fatalf("unveiled %q, winner %q", v.Game.Unveiled, v.Game.Winner)
	}
	for _, id := range []string{"p1", "p2", "p3"} {
		must(t, g, "L", Command{Type: "unveil", Target: id})
	}
	if g.ViewFor("p3").Game.Winner != "" {
		t.Fatal("p4 is still covered")
	}
	must(t, g, "L", Command{Type: "unveil", Target: "p4"})
	v = g.ViewFor("p3")
	if v.Game.Unveiling || v.Game.Winner != roleset.Evil || len(v.Game.Unveiled) != 0 {
		t.Fatalf("once all are uncovered, the winner is known: %+v", v.Game)
	}
	fails(t, g, "L", Command{Type: "unveil"})

	// In the lobby everything stays uncovered, and the next game starts
	// covered again.
	must(t, g, "L", Command{Type: "reset"})
	if v := g.ViewFor("p3").Game; v.Unveiling || v.Winner != roleset.Evil {
		t.Fatalf("after the reset: %+v", v)
	}
	must(t, g, "L", Command{Type: "resetGame"})
	if v := g.ViewFor("p3").Game; v.Unveiling || v.Winner != "" {
		t.Fatalf("after clearing the last game: %+v", v)
	}
}

// Everybody notes the roles not in play for themselves, if the house rules
// allow it: the game masters one list together, each player their own.
func TestBluffsAreEverybodysOwn(t *testing.T) {
	g := newGame(t)
	if !g.rules.Bluffs {
		t.Fatal("the observatory has bluffs")
	}
	must(t, g, "L", Command{Type: "setBluffs", Roles: []string{"souffleuse", "chronist"}})
	must(t, g, "p1", Command{Type: "setOwnBluffs", Roles: []string{"sternbilddeuterin", "sternbilddeuterin"}})
	fails(t, g, "p1", Command{Type: "setBluffs", Roles: []string{"chronist"}})
	fails(t, g, "L", Command{Type: "setOwnBluffs", Roles: []string{"chronist"}})
	fails(t, g, "p2", Command{Type: "setOwnBluffs", Roles: []string{"gibtsnicht"}})
	if err := g.Enter("v", "Vera"); err != nil {
		t.Fatal(err)
	}
	fails(t, g, "v", Command{Type: "setOwnBluffs", Roles: []string{"chronist"}})

	bluffs := func(id string, want ...string) {
		t.Helper()
		if got := g.ViewFor(id).Game.Bluffs; !slices.Equal(got, want) {
			t.Errorf("%s sees the bluffs %q, want %q", id, got, want)
		}
	}
	bluffs("L", "souffleuse", "chronist")
	bluffs("p1", "sternbilddeuterin")
	bluffs("p2")
	bluffs("v")

	// The notes of the game masters show the bluffs of the game masters.
	houseRules(t, g, func(r *roleset.Rules) { r.ShowNotes = true })
	must(t, g, "L", Command{Type: "setSeesNotes", Target: "p2", On: true})
	if v := g.ViewFor("p2").Game; v.LeaderNotes == nil || !slices.Equal(v.LeaderNotes.Bluffs, []string{"souffleuse", "chronist"}) {
		t.Errorf("p2 sees the notes %+v", v.LeaderNotes)
	}

	// Without the house rule, nobody notes or sees any.
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	must(t, g, "L", Command{Type: "unveil"})
	bluffs("p2")
	bluffs("p1", "sternbilddeuterin")
	must(t, g, "L", Command{Type: "reset"})
	rules := g.rules
	rules.Bluffs = false
	must(t, g, "L", Command{Type: "setRules", Rules: &rules})
	fails(t, g, "L", Command{Type: "setBluffs", Roles: []string{"chronist"}})
	bluffs("L")
}

// A hand that is up to ask for the word when a nomination begins stays up as
// a vote, for whoever may vote; the others keep asking for the word.
func TestRaisedHandsStayUpWhenTheVoteBegins(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "setGhostVotes", Target: "p5", Count: 0})
	for _, id := range []string{"p1", "p5"} {
		must(t, g, id, map[string]any{"type": "hand", "on": true})
	}
	must(t, g, "L", Command{Type: "nominate", By: "p3", Target: "p4"})
	v := g.ViewFor("L")
	if hands := v.Game.Nominations[0].Hands; !slices.Equal(hands, []string{"p1"}) {
		t.Fatalf("hands in the vote = %q, want p1", hands)
	}
	if hand := func(id string) int {
		for _, p := range v.People {
			if p.ID == id {
				return p.Hand
			}
		}
		return -1
	}; hand("p1") != 0 || hand("p5") == 0 {
		t.Errorf("p1 must vote instead of asking for the word, and p5 still ask: %d %d", hand("p1"), hand("p5"))
	}
}

// The game masters look back on who nominated whom, day by day; players keep
// it in mind, and a new game starts without it.
func TestTheLeadersSeeTheVotesOfEveryDay(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	for _, p := range []string{"p3", "p4", "p5"} {
		must(t, g, p, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	accept(t, g)
	must(t, g, "L", Command{Type: "nominate", By: "p3", Target: "p4"})
	if h := g.ViewFor("L").Game.History; len(h) != 1 || len(h[0].Nominations) != 1 {
		t.Fatalf("an open vote is not history yet: %+v", h)
	}
	must(t, g, "L", Command{Type: "cancelVote"})
	must(t, g, "L", Command{Type: "nextPhase", From: Day})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	// Without enough votes there is nothing to judge.
	must(t, g, "L", Command{Type: "nominate", By: "p4", Target: "p1"})
	must(t, g, "L", Command{Type: "closeVote"})

	h := g.ViewFor("L").Game.History
	if len(h) != 2 || h[0].Round != 1 || h[1].Round != 2 {
		t.Fatalf("history = %+v", h)
	}
	if n := h[0].Nominations[0]; n.By != "p1" || n.Target != "p2" || !slices.Equal(n.Hands, []string{"p3", "p4", "p5"}) || n.Verdict != "accepted" {
		t.Errorf("day 1 = %+v", n)
	}
	if n := h[1].Nominations; len(n) != 1 || n[0].By != "p4" || n[0].Target != "p1" {
		t.Errorf("day 2 = %+v", n)
	}
	if g.ViewFor("p1").Game.History != nil {
		t.Error("players keep the nominations in mind")
	}
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	g.Reset()
	if g.ViewFor("L").Game.History == nil {
		t.Error("the votes of the last game stay on view in the lobby")
	}
	must(t, g, "L", Command{Type: "resetGame"})
	if g.ViewFor("L").Game.History != nil {
		t.Error("a new game starts without the votes of the last")
	}
}

// During the game the game masters send somebody who has long been away to the
// gallery, which leaves the seat free with its role, take out free seats, also
// those there from the start, and send people from the gallery out of the room.
func TestGameMastersRemoveSeatsAndPlayers(t *testing.T) {
	g := newGame(t)
	fails(t, g, "p1", map[string]any{"type": "stand", "target": "p3"})
	fails(t, g, "L", map[string]any{"type": "kick", "target": "p3"}) // to the gallery first
	must(t, g, "L", map[string]any{"type": "stand", "target": "p3"})
	seat := g.Person("p3")
	if seat == nil || !seat.Free || g.player("p3").role != "doppelbelichtung" {
		t.Fatalf("the seat must stay free with its role: %+v", seat)
	}
	gallery := g.Gallery()
	if len(gallery) != 1 || gallery[0].Name != "Person p3" {
		t.Fatalf("p3 must watch from the gallery: %+v", gallery)
	}

	// Not during a vote, which counts the seats.
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	fails(t, g, "L", map[string]any{"type": "removeSeat", "target": "p3"})
	must(t, g, "L", Command{Type: "cancelVote"})
	fails(t, g, "L", map[string]any{"type": "removeSeat", "target": "p4"}) // only free seats
	must(t, g, "L", map[string]any{"type": "removeSeat", "target": "p3"})
	if g.Person("p3") != nil || g.player("p3") != nil || len(g.players()) != 4 {
		t.Fatal("the seat must be gone with its role")
	}
	if g.ViewFor("L").Game.Left["p3"] != "Person p3" {
		t.Error("the name stays for what was done")
	}

	must(t, g, "L", map[string]any{"type": "kick", "target": gallery[0].ID})
	if len(g.Gallery()) != 0 {
		t.Error("the gallery must be empty")
	}
}

// The roles picked for the next deal are there for both game masters and the
// spectators to see and talk about, not for the players.
func TestTheRolesPickedForTheDealAreShared(t *testing.T) {
	g := newTable(t)
	joinPlayers(t, g, 5)
	if err := g.Enter("s", "Spectator"); err != nil {
		t.Fatal(err)
	}
	must(t, g, "L", map[string]any{"type": "letSee", "target": "s", "on": true})
	fails(t, g, "p1", Command{Type: "chooseRoles", Roles: []string{"kartografin"}})
	fails(t, g, "L", Command{Type: "chooseRoles", Roles: []string{"kartografin", "kartografin"}})
	fails(t, g, "L", Command{Type: "chooseRoles", Roles: []string{"nobody"}})
	picked := []string{"vakuum", "kartografin", "sternbilddeuterin"}
	must(t, g, "L", Command{Type: "chooseRoles", Roles: picked})
	want := []string{"kartografin", "sternbilddeuterin", "vakuum"}
	for _, id := range []string{"L", "s"} {
		if got := g.ViewFor(id).Game.Choice; !slices.Equal(got, want) {
			t.Errorf("%s sees %v", id, got)
		}
	}
	if got := g.ViewFor("p1").Game.Choice; got != nil {
		t.Errorf("players must not see the choice: %v", got)
	}
	must(t, g, "L", Command{Type: "deal", Roles: []string{"kartografin", "sternbilddeuterin", "doppelbelichtung", "souffleuse", "vakuum"}})
	begin(t, g, "L")
	if got := g.ViewFor("L").Game.Choice; got != nil {
		t.Errorf("only before the game: %v", got)
	}
}
