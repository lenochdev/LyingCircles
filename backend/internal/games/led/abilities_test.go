package led

import (
	"encoding/json"
	"slices"
	"strings"
	"testing"

	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
)

func ptrBool(v bool) *bool { return &v }

func TestShownNotesClearAtDawn(t *testing.T) {
	g, _ := newScriptGame(t)
	must(t, g, "L", Command{Type: "addMarker", Target: "p1", Role: "giftmischer", Text: "Vergiftet"})
	must(t, g, "L", Command{Type: "whisper", Target: "p1", Text: "geheime flüsternachricht"})

	// Show p4 the notes of the game masters at night.
	houseRules(t, g, func(r *roleset.Rules) { r.ShowNotes = true })
	must(t, g, "L", Command{Type: "setSeesNotes", Target: "p4", On: true})
	v4 := g.ViewFor("p4")
	if v4.Game.LeaderNotes == nil {
		t.Fatal("p4 should see the notes")
	}
	if v4.Game.LeaderNotes.Players["p3"].Role != "traeumer" {
		t.Fatalf("the notes miss the real role: %+v", v4.Game.LeaderNotes.Players["p3"])
	}
	if len(v4.Game.LeaderNotes.Bluffs) != 3 || len(v4.Game.LeaderNotes.Players["p1"].Markers) != 1 {
		t.Fatalf("the notes miss bluffs/markers: %+v", v4.Game.LeaderNotes)
	}
	// The notes must NEVER leak private whispers of other players!
	if strings.Contains(v4.json(), "geheime flüsternachricht") {
		t.Fatal("the notes leaked a private whisper of another player")
	}
	// Other players must not see the notes.
	if g.ViewFor("p1").Game.LeaderNotes != nil {
		t.Fatal("p1 must not see the notes")
	}

	// Advancing to Day takes the notes away again.
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if g.ViewFor("p4").Game.LeaderNotes != nil {
		t.Fatal("the notes must be gone at dawn")
	}
}

func TestBlindVoting(t *testing.T) {
	g, _ := newScriptGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "L", Command{Type: "setVotePolicy", VotePolicy: &VotePolicy{Blind: true}})

	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p5"})
	must(t, g, "p1", Command{Type: "raiseHand", On: true})
	must(t, g, "p2", Command{Type: "raiseHand", On: true})
	must(t, g, "p3", Command{Type: "raiseHand", On: true})

	// While open: p2 sees only own hand; p4 sees no hands; leader sees all 3.
	if n := g.ViewFor("p2").Game.Nominations[0]; !n.Blind || !slices.Equal(n.Hands, []string{"p2"}) || n.Votes != 0 {
		t.Fatalf("blind open view for p2 = %+v", n)
	}
	if n := g.ViewFor("p4").Game.Nominations[0]; len(n.Hands) != 0 {
		t.Fatalf("blind open view for p4 leaked hands: %+v", n)
	}
	if n := g.ViewFor("L").Game.Nominations[0]; len(n.Hands) != 3 {
		t.Fatalf("leader must see all hands: %+v", n)
	}

	must(t, g, "L", Command{Type: "closeVote"})
	// The players learn neither whether it is accepted nor how many it took.
	if n := g.ViewFor("p4").Game.Nominations[0]; n.Verdict != "judging" || n.Needed != 3 {
		t.Fatalf("a secret vote waits for the game masters: %+v", n)
	}
	accept(t, g)
	if n := g.ViewFor("p4").Game.Nominations[0]; n.Verdict != "" {
		t.Fatalf("the verdict on a secret vote must stay secret: %+v", n)
	}
	if v := g.ViewFor("p4").Game; v.VotesNeeded != 3 {
		t.Fatalf("players must not learn the bar of a secret vote: %d", v.VotesNeeded)
	}
	// After closing: tally & candidate stay secret to players, visible to leader!
	v4 := g.ViewFor("p4").Game
	if v4.Nominations[0].Votes != 0 || len(v4.Nominations[0].Hands) != 0 || v4.Candidate != "" {
		t.Fatalf("blind closed view leaked to p4: %+v", v4)
	}
	vL := g.ViewFor("L").Game
	if vL.Nominations[0].Votes != 3 || vL.Candidate != "p5" {
		t.Fatalf("leader blind view wrong: %+v", vL)
	}
}

func TestVoteWeightsTokensAndFreeVotes(t *testing.T) {
	g, _ := newScriptGame(t)
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "setGhostVotes", Target: "p5", Count: 0})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})

	// Dead p5 nominates twice per day and votes with weight 2 without needing or spending ghost votes.
	must(t, g, "L", Command{Type: "setPlayerVote", Target: "p5", FreeVote: ptrBool(true)})
	must(t, g, "L", Command{Type: "setVoteWeight", Target: "p5", Weight: 2})

	// Alive p4 must have a vote token to vote, and spends it.
	must(t, g, "L", Command{Type: "setPlayerVote", Target: "p4", NeedsVoteToken: ptrBool(true)})

	// 1st nomination by dead p5.
	must(t, g, "L", Command{Type: "nominate", By: "p5", Target: "p1"})
	fails(t, g, "p4", Command{Type: "raiseHand", On: true}) // p4 has 0 tokens
	must(t, g, "L", Command{Type: "setGhostVotes", Target: "p4", Count: 1})
	must(t, g, "p4", Command{Type: "raiseHand", On: true})
	must(t, g, "p5", Command{Type: "raiseHand", On: true}) // dead p5 with 0 ghostVotes can vote
	must(t, g, "L", Command{Type: "closeVote"})
	if n := g.ViewFor("L").Game.Nominations[0]; n.Votes != 3 { // p4(1) + p5(2) = 3
		t.Fatalf("votes = %d, want 3", n.Votes)
	}
	if g.player("p4").ghostVotes != 0 {
		t.Fatalf("alive p4 must spend the vote token, left = %d", g.player("p4").ghostVotes)
	}
	accept(t, g)

	// 2nd nomination by dead p5 succeeds, and a 3rd: how often is up to
	// the game masters.
	must(t, g, "L", Command{Type: "nominate", By: "p5", Target: "p2"})
	must(t, g, "L", Command{Type: "closeVote"})
	must(t, g, "L", Command{Type: "nominate", By: "p5", Target: "p3"})
	must(t, g, "L", Command{Type: "closeVote"})

	// A game master always nominates on behalf of a player, never as themselves.
	fails(t, g, "L", Command{Type: "nominate", By: "", Target: "p3"})
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p3"})
}

func TestOnlyTheDeadVoteAndLeadersNominate(t *testing.T) {
	g, _ := newScriptGame(t)
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "setGhostVotes", Target: "p5", Count: 0})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})

	// Only the dead vote, and p1 (alive, freeVote=true): other alive players are blocked,
	// dead vote for free without tokens, MinVotes=1.
	must(t, g, "L", Command{
		Type: "setVotePolicy",
		VotePolicy: &VotePolicy{
			FreeDeadVotes:   true,
			AliveCannotVote: true,
			MinVotes:        1,
		},
	})
	must(t, g, "L", Command{Type: "setPlayerVote", Target: "p1", FreeVote: ptrBool(true)})

	must(t, g, "L", Command{Type: "nominate", By: "p3", Target: "p2"})
	fails(t, g, "p2", Command{Type: "raiseHand", On: true}) // alive players are blocked
	must(t, g, "p1", Command{Type: "raiseHand", On: true})  // p1 can vote
	must(t, g, "p5", Command{Type: "raiseHand", On: true})  // dead with 0 tokens votes for free
	must(t, g, "L", Command{Type: "closeVote"})
	accept(t, g)

	// The next nomination needs one vote more than this one had.
	if v := g.ViewFor("p1").Game; v.Nominations[0].Needed != 1 || v.VotesNeeded != 3 || g.candidate() != "p2" {
		t.Fatalf("candidate=%q votesNeeded=%d", g.candidate(), v.VotesNeeded)
	}
	if g.player("p5").ghostVotes != 0 {
		t.Fatal("a free dead vote must not go negative")
	}
}

func TestRolesRepeatWithTheModifier(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", Command{Type: "setRoleset", Set: json.RawMessage(testScript)})
	for i := 1; i <= 3; i++ {
		_ = g.Join("p"+string(rune('0'+i)), "P"+string(rune('0'+i)))
	}
	// A role comes only once, unless the modifier lets roles repeat.
	fails(t, g, "L", Command{Type: "deal", Roles: []string{"zeugin", "zeugin", "anfuehrer"}})
	must(t, g, "L", Command{Type: "setModifier", Modifier: roleset.RepeatRoles, On: true})
	must(t, g, "L", Command{Type: "deal", Roles: []string{"zeugin", "zeugin", "anfuehrer"}})
	must(t, g, "L", Command{Type: "setModifier", Modifier: roleset.RepeatRoles, On: false})
	fails(t, g, "L", Command{Type: "deal", Roles: []string{"zeugin", "zeugin", "anfuehrer"}})
	must(t, g, "L", Command{Type: "addGlobal", Role: "spiegel"})
	must(t, g, "L", Command{Type: "deal", Roles: []string{"zeugin", "zeugin", "anfuehrer"}})
}

func TestRevealedRolesAndPublicMarkers(t *testing.T) {
	g, _ := newScriptGame(t)
	houseRules(t, g, func(r *roleset.Rules) { r.ShowRoles = true })
	must(t, g, "L", Command{Type: "setRevealed", Target: "p4", On: true})
	// Night change stays hidden from players until morning.
	if g.ViewFor("p1").Game.Players["p4"].Role != "" {
		t.Fatal("night reveal should wait until dawn")
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if pv := g.ViewFor("p1").Game.Players["p4"]; !pv.Revealed || pv.Role != "giftmischer" {
		t.Fatalf("revealed role not public at dawn: %+v", pv)
	}

	// Public vs private markers on player (Angel / Revolutionary / Gnome / God of Ug); none for the whole table.
	must(t, g, "L", Command{Type: "addMarker", Target: "p1", Role: "giftmischer", Text: "Geheim", Public: false})
	must(t, g, "L", Command{Type: "addMarker", Target: "p1", Text: "Ug-Hut", Public: true})
	fails(t, g, "L", Command{Type: "addMarker", Target: "", Text: "Tag 1", Public: true})

	v1 := g.ViewFor("p1").Game
	if len(v1.Players["p1"].Markers) != 1 || v1.Players["p1"].Markers[0].Text != "Ug-Hut" {
		t.Fatalf("p1 player markers = %+v", v1.Players["p1"].Markers)
	}
	vL := g.ViewFor("L").Game
	if len(vL.Players["p1"].Markers) != 2 {
		t.Fatalf("leader must see all markers: %+v", vL.Players["p1"].Markers)
	}
}

func TestCommChangesDuringTheGameAndTalksLocked(t *testing.T) {
	g, _ := newScriptGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "p1", Command{Type: "move", Space: "room-1"})
	must(t, g, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	must(t, g, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})

	// Locking the talks closes the side rooms and asks everybody back, also from talks.
	must(t, g, "L", Command{Type: "setTalksLocked", On: true})
	if g.space("p1") != "room-1" || !g.Called("p1") || !g.Called("p2") || !g.Called("p3") {
		t.Fatal("setTalksLocked(true) must ask everybody back to the hall")
	}
	must(t, g, "p1", Command{Type: "move", Space: table.Hall})
	must(t, g, "p2", map[string]any{"type": "leaveTalk"})
	if g.space("p3") != table.Hall {
		t.Fatal("the talk must end when one is left")
	}
	fails(t, g, "p1", Command{Type: "move", Space: "room-1"})
	fails(t, g, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})

	// Leader can also adjust Comm mid-game in led games!
	cfg := g.ViewFor("L").Comm
	cfg.PrivateTalk = table.TalkOff
	must(t, g, "L", map[string]any{"type": "setComm", "comm": cfg})
	must(t, g, "L", Command{Type: "setTalksLocked", On: false})
	fails(t, g, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
}

func TestLeaderTalksAtNight(t *testing.T) {
	g, _ := newScriptGame(t)
	invite := func(target string) map[string]any { return map[string]any{"type": "inviteTalk", "target": target} }
	accept := func(from string) map[string]any { return map[string]any{"type": "acceptTalk", "target": from} }
	leave := map[string]any{"type": "leaveTalk"}

	// At night players do not talk among themselves.
	fails(t, g, "p4", invite("p5"))

	// The leader asks p4 and p5 into one talk (the evil side learning of each other,
	// Twin). They stay in the hall until they accept.
	must(t, g, "L", invite("p4"))
	if g.space("p4") != table.Hall {
		t.Fatal("p4 must stay in the hall until accepting")
	}
	must(t, g, "p4", accept("L"))
	talk := g.space("L")
	if !strings.HasPrefix(talk, table.TalkPrefix) || g.space("p4") != talk {
		t.Fatalf("talk spaces wrong: p4=%q L=%q", g.space("p4"), talk)
	}
	// Only the leader brings more players in.
	fails(t, g, "p4", invite("p5"))
	must(t, g, "L", invite("p5"))
	must(t, g, "p5", accept("L"))
	if g.space("p5") != talk {
		t.Fatalf("p5 did not come into the talk: %q", g.space("p5"))
	}

	// p1 must not learn about it.
	if v1 := g.ViewFor("p1"); v1.spaceOf("p4") != "" || v1.spaceOf("L") != "" || len(v1.Talks) != 0 {
		t.Fatalf("p1 saw the night talk: %+v %+v", v1.People, v1.Talks)
	}
	// p4 sees p5 and the leader in it.
	if v4 := g.ViewFor("p4"); v4.spaceOf("p5") != talk || v4.spaceOf("L") != talk {
		t.Fatalf("p4 did not see p5/L in the talk: %+v", v4.People)
	}
	// Whoever leaves goes back to the hall.
	must(t, g, "p4", leave)
	if g.space("p4") != table.Hall {
		t.Fatalf("p4 must go back to the hall: %q", g.space("p4"))
	}
	must(t, g, "L", leave)
	if g.space("p5") != table.Hall || g.space("L") != table.Hall {
		t.Fatalf("the talk did not end right: p5=%q L=%q", g.space("p5"), g.space("L"))
	}

	// Players can ask the leader at night, too. A talk that goes on into the
	// day ends in the hall.
	must(t, g, "p2", invite("L"))
	must(t, g, "L", accept("p2"))
	if g.space("p2") != g.space("L") || !strings.HasPrefix(g.space("p2"), table.TalkPrefix) {
		t.Fatalf("talk with the leader failed: p2=%q L=%q", g.space("p2"), g.space("L"))
	}
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "p2", leave)
	if g.space("p2") != table.Hall || g.space("L") != table.Hall {
		t.Fatalf("by day a talk ends in the hall: p2=%q L=%q", g.space("p2"), g.space("L"))
	}
}

// An invitation among players from the day does not open a talk at night,
// and not a talk with the leader either: it ends when the one who asked goes
// into another talk.
func TestOldInvitationsDoNotBringPlayersTogetherAtNight(t *testing.T) {
	g, _ := newScriptGame(t)
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	must(t, g, "p1", map[string]any{"type": "inviteTalk", "target": "p2"})
	must(t, g, "L", Command{Type: "nextPhase", From: Day})
	if len(g.ViewFor("p2").TalkInvites) != 1 {
		t.Fatal("this test needs the invitation from the day")
	}
	fails(t, g, "p2", map[string]any{"type": "acceptTalk", "target": "p1"})
	must(t, g, "L", map[string]any{"type": "inviteTalk", "target": "p1"})
	must(t, g, "p1", map[string]any{"type": "acceptTalk", "target": "L"})
	if len(g.ViewFor("p2").TalkInvites) != 0 {
		t.Error("the invitation must end when p1 goes into the talk with the leader")
	}
	fails(t, g, "p2", map[string]any{"type": "acceptTalk", "target": "p1"})
	if g.space("p2") != table.Hall {
		t.Fatalf("p2 must stay in the hall: %q", g.space("p2"))
	}
}

func TestCandidateOverridePollsAndExtraVotes(t *testing.T) {
	g, _ := newScriptGame(t)
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: false})
	must(t, g, "L", Command{Type: "setGhostVotes", Target: "p5", Count: 0})
	must(t, g, "L", Command{Type: "nextPhase", From: Night})

	// Normal nomination puts p2 on the block.
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	must(t, g, "p1", Command{Type: "raiseHand", On: true})
	must(t, g, "p3", Command{Type: "raiseHand", On: true})
	must(t, g, "L", Command{Type: "closeVote"})
	fails(t, g, "L", Command{Type: "setCandidate", Target: "p4"}) // accept or reject first
	accept(t, g)
	if g.candidate() != "p2" {
		t.Fatalf("candidate = %q, want p2", g.candidate())
	}

	// The game master clears the block, then puts p4 onto it.
	must(t, g, "L", Command{Type: "setCandidate", Target: ""})
	if g.candidate() != "" {
		t.Fatalf("cleared candidate = %q", g.candidate())
	}
	must(t, g, "L", Command{Type: "setCandidate", Target: "p4"})
	if g.candidate() != "p4" {
		t.Fatalf("overridden candidate = %q", g.candidate())
	}

	// A poll in Nominations mode: 2 options, and dead p5 (0 ghostVotes) can vote.
	must(t, g, "L", Command{Type: "openPoll", Text: "Duell: Wer gewinnt?", Options: []string{"p1", "p4"}, AllowDead: true})
	must(t, g, "p5", Command{Type: "cast", Target: "p1"})
	must(t, g, "p2", Command{Type: "cast", Target: "p1"})
	fails(t, g, "p3", Command{Type: "cast", Target: "p2"}) // not one of the 2 options
	must(t, g, "L", Command{Type: "closeVote"})
	pv := g.ViewFor("p1").Game.Polls[0]
	if pv.Text != "Duell: Wer gewinnt?" || pv.Votes["p5"] != "p1" || !pv.AllowDead {
		t.Fatalf("poll = %+v", pv)
	}

	// A dead player comes back as a traveller via assign + setTraveller,
	// and can also be switched back cleanly without silent assign leaking to players.
	must(t, g, "L", Command{Type: "assign", Target: "p5", Role: "revolverheld", Side: roleset.Good})
	must(t, g, "L", Command{Type: "setTraveller", Target: "p5", On: true})
	must(t, g, "L", Command{Type: "setAlive", Target: "p5", On: true})
	if !g.player("p5").traveller || g.ViewFor("p1").Game.Players["p5"].Role != "revolverheld" {
		t.Fatal("coming back as a traveller failed")
	}
	must(t, g, "L", Command{Type: "assign", Target: "p5", Role: "anfuehrer"})
	must(t, g, "L", Command{Type: "setTraveller", Target: "p5", On: false})
	if g.player("p5").traveller {
		t.Fatal("clearing traveller flag failed")
	}
}

// With a role of secret votes alive, sober and healthy, every vote is secret.
// A reminder that makes them drunk or poisoned lets the votes be seen again.
func TestARoleKeepsVotesSecret(t *testing.T) {
	g, _ := scriptGame(t, withRoles(`{"id": "leierkasten", "name": "Leierkasten", "group": "helfer", "ability": "Alle Stimmen sind geheim.", "secretVotes": true}`))
	must(t, g, "L", Command{Type: "nextPhase", From: Night})
	if g.secretBy() != "" {
		t.Fatal("nobody keeps the votes secret yet")
	}
	must(t, g, "L", Command{Type: "assign", Target: "p4", Role: "leierkasten"})
	if v := g.ViewFor("L").Game; v.SecretBy != "leierkasten" || v.VotePolicy.Blind {
		t.Fatalf("the game master must learn why votes are secret: %q", v.SecretBy)
	}
	if g.ViewFor("p1").Game.SecretBy != "" {
		t.Error("players must not learn who keeps the votes secret")
	}
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	if n := g.ViewFor("p3").Game.Nominations[0]; !n.Blind {
		t.Fatalf("the vote must be secret: %+v", n)
	}
	must(t, g, "L", Command{Type: "cancelVote"})
	must(t, g, "L", Command{Type: "addMarker", Target: "p4", Role: "leierkasten", Text: "Betrunken"})
	if g.secretBy() != "" {
		t.Fatal("a drunk keeper of secrets keeps nothing secret")
	}
	must(t, g, "L", Command{Type: "nominate", By: "p1", Target: "p2"})
	if n := g.ViewFor("p3").Game.Nominations[0]; n.Blind {
		t.Fatalf("the vote must be open: %+v", n)
	}
}

// A global role can keep from everybody their own role and side while it is
// in play.
func TestAGlobalRoleHidesRolesAndSides(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", Command{Type: "setRoleset", Set: json.RawMessage(testScript)})
	ids := joinPlayers(t, g, 5)
	must(t, g, "L", Command{Type: "addGlobal", Role: "nebel"})
	if v := g.ViewFor("p1").Game; !slices.Contains(v.Modifiers, roleset.HideRoles) || !slices.Contains(v.Modifiers, roleset.HideSides) {
		t.Fatalf("the role must switch on both modifiers: %v", v.Modifiers)
	}
	must(t, g, "L", Command{Type: "deal", Roles: []string{"zeugin", "spuerer", "traeumer", "giftmischer", "anfuehrer"}})
	must(t, g, "L", Command{Type: "handOut"})
	if v := g.ViewFor(ids[0]).Game; v.Role != "" || v.Side != "" {
		t.Errorf("p1 knows role %q and side %q", v.Role, v.Side)
	}
}

// A global role can have the game master hand out the roles: it switches on
// the modifier for it, and roles changed by hand keep it on without it.
func TestAGlobalRoleHasRolesHandedOutByHand(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", Command{Type: "setRoleset", Set: json.RawMessage(testScript)})
	ids := joinPlayers(t, g, 5)
	must(t, g, "L", Command{Type: "deal", Roles: []string{"zeugin", "spuerer", "traeumer", "giftmischer", "anfuehrer"}})
	fails(t, g, "L", Command{Type: "assign", Target: ids[0], Role: "koch"})
	must(t, g, "L", Command{Type: "addGlobal", Role: "gaertner"})
	if v := g.ViewFor("p1").Game; !slices.Contains(v.Modifiers, byHand) {
		t.Fatalf("everybody must see the modifier: %v", v.Modifiers)
	}
	must(t, g, "L", Command{Type: "assign", Target: ids[0], Role: "koch"})
	must(t, g, "L", Command{Type: "removeGlobal", Role: "gaertner"})
	if !g.hasModifier(byHand) {
		t.Fatal("roles changed by hand must keep the modifier on")
	}
}

// The modifiers stay for the next game, also those of the global roles in play.
func TestModifiersStayForTheNextGame(t *testing.T) {
	g := newTable(t)
	must(t, g, "L", Command{Type: "setRoleset", Set: json.RawMessage(testScript)})
	joinPlayers(t, g, 5)
	must(t, g, "L", Command{Type: "addGlobal", Role: "nebel"})
	must(t, g, "L", Command{Type: "setModifier", Modifier: byHand, On: true})
	must(t, g, "L", Command{Type: "deal", Roles: []string{"zeugin", "spuerer", "traeumer", "giftmischer", "anfuehrer"}})
	begin(t, g, "L")
	must(t, g, "L", Command{Type: "end", Side: roleset.Evil})
	must(t, g, "L", Command{Type: "reset"})
	must(t, g, "L", Command{Type: "resetGame"})
	v := g.ViewFor("p1").Game
	for _, id := range []string{byHand, roleset.HideRoles, roleset.HideSides} {
		if !slices.Contains(v.Modifiers, id) {
			t.Errorf("%s is gone: %v", id, v.Modifiers)
		}
	}
	if !slices.Contains(g.globals, "nebel") {
		t.Errorf("the global role is gone: %v", g.globals)
	}
}
