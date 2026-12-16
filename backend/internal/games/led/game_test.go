package led

import (
	"encoding/json"
	"strings"
	"testing"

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

func (f fixture) ViewFor(id string) views {
	v := f.Table.ViewFor(id)
	return views{v, v.Game.(View)}
}

func (f fixture) space(id string) string { return f.Person(id).Space }

func (v views) locked(space string) bool {
	for _, s := range v.Spaces {
		if s.ID == space {
			return s.Locked
		}
	}
	return false
}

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
	return fixture{tb, tb.Game().(*Game)}
}

// newGame returns a started game with players p1..p5 in their first night.
func newGame(t *testing.T) fixture {
	t.Helper()
	g := newTable(t)
	roles := []string{"kartografin", "teemeister", "doppelbelichtung", "souffleuse", "vakuum"}
	for i, r := range roles {
		id := "p" + string(rune('1'+i))
		if err := g.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
		must(t, g, "L", Command{Type: "assign", Target: id, Role: r})
	}
	must(t, g, "L", Command{Type: "assign", Target: "p3", Role: "doppelbelichtung", Shown: "teemeister"})
	must(t, g, "L", Command{Type: "start"})
	return g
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
		raw := g.ViewFor("p3").json()
		for _, secret := range []string{"kartografin", "souffleuse", "vakuum", "doppelbelichtung", "geheimer Marker", "nur für p1", "visits"} {
			if strings.Contains(raw, secret) {
				t.Errorf("%s: view of p3 leaks %q", phase, secret)
			}
		}
		if v := g.ViewFor("p3"); v.Game.Role != "teemeister" {
			t.Errorf("p3 should believe to be teemeister, got %q", v.Game.Role)
		}
	}
	if v := g.ViewFor("L"); v.Game.Players["p3"].Role != "doppelbelichtung" || v.Game.Players["p1"].Markers[0] != "geheimer Marker" {
		t.Error("leader must see roles and markers")
	}
	must(t, g, "L", Command{Type: "end", Side: roleset.Good})
	if v := g.ViewFor("p3"); v.Game.Players["p5"].Role != "vakuum" {
		t.Error("roles must be revealed at the end")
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

func TestNightChangesBecomePublicInTheMorning(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "setAlive", Target: "p2", On: false})
	must(t, g, "L", swap{Type: "swapSeats", Target: "p1", Other: "p5"})
	must(t, g, "L", Command{Type: "lock", Space: "room-1", On: true})
	must(t, g, "L", Command{Type: "move", Space: table.ChamberPrefix + "p1"})

	v := g.ViewFor("p3")
	if !v.Game.Players["p2"].Alive || v.Seats[0] != "p1" || v.locked("room-1") || v.Game.VotesNeeded != 0 {
		t.Error("night changes must be hidden from players")
	}
	if v.spaceOf("L") != "" || v.spaceOf("p1") != "" {
		t.Error("players must not learn who is visited at night")
	}
	if v := g.ViewFor("p1"); v.spaceOf("L") != v.You.Space {
		t.Error("p1 must see the leader in the own chamber")
	}

	must(t, g, "L", Command{Type: "nextPhase", From: g.phase})
	v = g.ViewFor("p3")
	if v.Game.Players["p2"].Alive || v.Seats[0] != "p5" || !v.locked("room-1") {
		t.Error("night changes must be public in the morning")
	}
}

func TestVoteAndBanish(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "nextPhase", From: g.phase})
	fails(t, g, "p1", Command{Type: "nominate", Target: "p2"})
	must(t, g, "L", Command{Type: "openNominations", On: true})
	fails(t, g, "p5", Command{Type: "nominate", Target: "p2"})

	// 4 glow, so 2 votes are enough; p5 spends the afterglow.
	must(t, g, "p1", Command{Type: "nominate", Target: "p2"})
	fails(t, g, "p3", Command{Type: "nominate", Target: "p4"})
	fails(t, g, "L", Command{Type: "nextPhase", From: Day})
	must(t, g, "p1", Command{Type: "raiseHand", On: true})
	must(t, g, "p5", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "closeVote"})
	if g.candidate() != "p2" {
		t.Fatalf("candidate = %q", g.candidate())
	}
	fails(t, g, "p1", Command{Type: "nominate", Target: "p3"})
	fails(t, g, "p3", Command{Type: "nominate", Target: "p2"})

	// A tie saves everybody, more votes decide.
	must(t, g, "p3", Command{Type: "nominate", Target: "p4"})
	fails(t, g, "p5", Command{Type: "raiseHand", On: true})
	must(t, g, "p1", Command{Type: "raiseHand", On: true})
	must(t, g, "p3", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "closeVote"})
	if g.candidate() != "" {
		t.Fatal("a tie must save everybody")
	}
	fails(t, g, "L", Command{Type: "banish"})
	must(t, g, "p2", Command{Type: "nominate", Target: "p1"})
	for _, p := range []string{"p2", "p3", "p4"} {
		must(t, g, p, Command{Type: "raiseHand", On: true})
	}
	must(t, g, "L", Command{Type: "closeVote"})
	must(t, g, "L", Command{Type: "banish"})
	if p := g.player("p1"); p.alive || p.ghostVotes != 1 {
		t.Error("p1 must be extinguished with one vote left")
	}
}

func TestCancelledVoteDoesNotCount(t *testing.T) {
	g := newGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: g.phase})
	must(t, g, "L", Command{Type: "openNominations", On: true})
	must(t, g, "p1", Command{Type: "nominate", Target: "p2"})
	must(t, g, "L", Command{Type: "cancelVote"})
	must(t, g, "p1", Command{Type: "nominate", Target: "p2"})
}

func TestSpaces(t *testing.T) {
	g := newGame(t)
	fails(t, g, "p1", Command{Type: "move", Space: table.Hall}) // night
	must(t, g, "L", Command{Type: "nextPhase", From: g.phase})

	must(t, g, "p1", Command{Type: "move", Space: "room-1"})
	must(t, g, "p1", Command{Type: "lock", Space: "room-1", On: true})
	fails(t, g, "p2", Command{Type: "move", Space: "room-1"})
	fails(t, g, "p2", Command{Type: "lock", Space: "room-1", On: false})
	fails(t, g, "p2", Command{Type: "move", Space: table.ChamberPrefix + "p1"})
	if v := g.ViewFor("L"); len(v.Game.Visits["room-1"]) != 1 {
		t.Error("leader must see the visits of the day")
	}

	// Calling everybody together empties the room, which opens the door again.
	must(t, g, "L", Command{Type: "openNominations", On: true})
	fails(t, g, "p2", Command{Type: "move", Space: "room-1"})
	must(t, g, "L", Command{Type: "openNominations", On: false})
	must(t, g, "p2", Command{Type: "move", Space: "room-1"})

	// A door sealed by the leader stays shut.
	must(t, g, "L", Command{Type: "lock", Space: "room-5", On: true})
	must(t, g, "L", Command{Type: "gather"})
	fails(t, g, "p1", Command{Type: "move", Space: "room-5"})
}

func TestPlayersCannotUseLeaderCommands(t *testing.T) {
	g := newGame(t)
	for _, c := range []string{"kick", "promote", "demote", "setRoleset", "swapSeats", "deal", "assign", "start", "nextPhase",
		"setAlive", "addMarker", "removeMarker", "openNominations", "closeVote", "cancelVote", "banish",
		"gather", "movePlayer", "end", "reset"} {
		if err := g.Apply("p1", Command{Type: c, Target: "p1"}); err != table.ErrLeaderOnly {
			t.Errorf("%s: got %v", c, err)
		}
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
	roles := []string{"teemeister", "doppelbelichtung", "souffleuse", "vakuum"}
	must(t, g, "p1", Command{Type: "deal", Roles: roles})
	must(t, g, "p1", Command{Type: "start"})

	v := g.ViewFor("p1")
	if !v.You.Leads || v.Game.Role != "" || len(v.People) != 6 || len(v.Seats) != 4 || v.Game.Players[v.Seats[0]].Role == "" {
		t.Errorf("p1 must see the game as a leader: %+v", v)
	}
	fails(t, g, "L", Command{Type: "demote", Target: "p1"})

	// Each leader visits somebody else; nobody learns about the other visit.
	must(t, g, "L", Command{Type: "move", Space: table.ChamberPrefix + "p2"})
	must(t, g, "p1", Command{Type: "move", Space: table.ChamberPrefix + "p3"})
	if v := g.ViewFor("p2"); v.spaceOf("L") != v.You.Space || v.spaceOf("p1") != "" {
		t.Errorf("p2 must only see the visiting leader: %+v", v.People)
	}
	must(t, g, "p1", Command{Type: "whisper", Target: "p3", Text: "Hallo"})
	if m := g.ViewFor("p3").Game.Messages; len(m) != 1 || m[0].From != "p1" {
		t.Errorf("messages of p3: %+v", m)
	}

	// Both end the night at the same moment, which must not skip the day.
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
	must(t, g, "L", Command{Type: "deal", Roles: []string{"vakuum"}})
	must(t, g, "p1", Command{Type: "demote", Target: "L"})
	if v := g.ViewFor("L"); v.You.Leads || len(v.Seats) != 2 {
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
	if strings.Contains(g.ViewFor("p1").json(), "kartografin") {
		t.Error("roles must be cleared after a reset")
	}
}
