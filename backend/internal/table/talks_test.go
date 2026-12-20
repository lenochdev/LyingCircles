package table

import (
	"encoding/json"
	"strings"
	"testing"
)

// Outside a game everybody at the table can talk alone, by invitation if the
// room has no talks. Leaders can always talk, with each other and with players.
func TestTalksOutsideAGameAndAmongLeaders(t *testing.T) {
	tb := talking(t, 1, TalkOff)
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	if tb.InPrivateTalk("p2") {
		t.Fatal("without talks in the room, a talk must wait for an answer")
	}
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	if !tb.InPrivateTalk("p2") || tb.Person("p2").Space != tb.Person("p3").Space {
		t.Fatal("p2 and p3 must talk in the lobby")
	}
	do(t, tb, "p1", map[string]any{"type": "start"})
	if tb.InPrivateTalk("p2") {
		t.Fatal("the start must end the talk")
	}
	if err := applyCmd(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"}); err == nil {
		t.Fatal("during the game the rules of the room count")
	}
	tb.End()
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	if !tb.InPrivateTalk("p3") {
		t.Fatal("after the game people must talk again")
	}

	// Two leaders, with no talks in the room, during the game.
	led := newTable(t)
	must(t, led, "H", command{"type": "setSeats", "count": 5})
	join := func(id string) {
		if err := led.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	join("c")
	join("d")
	join("f")
	must(t, led, "H", command{"type": "promote", "target": "f"}) // a second leader
	join("e")
	must(t, led, "H", command{"type": "start"})
	if led.Comm().PrivateTalk != TalkOff {
		t.Fatal("this test needs a room without talks")
	}
	must(t, led, "H", command{"type": "inviteTalk", "target": "f"})
	must(t, led, "f", command{"type": "acceptTalk", "target": "H"})
	if !led.InPrivateTalk("H") || led.Person("H").Space != led.Person("f").Space {
		t.Fatal("leaders must talk with each other during the game")
	}

	// Leaders also bring players in, and players ask leaders, but players do
	// not ask each other, not even from a talk with a leader.
	fails(t, led, "c", command{"type": "inviteTalk", "target": "d"})
	must(t, led, "H", command{"type": "inviteTalk", "target": "c"})
	must(t, led, "c", command{"type": "acceptTalk", "target": "H"})
	if led.Person("c").Space != led.Person("H").Space {
		t.Fatal("a player must come into a talk with leaders")
	}
	fails(t, led, "c", command{"type": "inviteTalk", "target": "d"})
	must(t, led, "e", command{"type": "inviteTalk", "target": "f"})
	must(t, led, "f", command{"type": "acceptTalk", "target": "e"})
	if led.Person("e").Space != led.Person("f").Space {
		t.Fatal("a player must be able to ask a leader")
	}
}

// A talk can have more than two people: those in it bring others along.
func TestTalksInGroups(t *testing.T) {
	for _, mode := range []TalkMode{TalkByInvite, TalkDirect} {
		tb := talking(t, 1, mode)
		// Two invitations at once; whoever accepts first starts the talk.
		do(t, tb, "p1", map[string]any{"type": "inviteTalk", "target": "p2"})
		if mode == TalkByInvite {
			do(t, tb, "p1", map[string]any{"type": "inviteTalk", "target": "p3"})
		}
		do(t, tb, "p2", map[string]any{"type": "acceptTalk", "target": "p1"})
		if mode == TalkDirect {
			do(t, tb, "p1", map[string]any{"type": "inviteTalk", "target": "p3"})
		}
		do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p1"})
		space := tb.Person("p1").Space
		for _, id := range []string{"p2", "p3"} {
			if tb.Person(id).Space != space {
				t.Fatalf("%s: %s is in %q, not with p1 in %q", mode, id, tb.Person(id).Space, space)
			}
		}
		if talks := tb.ViewFor("p3").Talks; len(talks) != 1 || len(talks[0].Peers) != 3 {
			t.Fatalf("%s: talks = %+v", mode, talks)
		}
		// p4 cannot come in uninvited, but can be asked by anybody in it.
		if err := applyCmd(t, tb, "p4", map[string]any{"type": "move", "space": space}); err == nil {
			t.Fatalf("%s: p4 came in uninvited", mode)
		}
		do(t, tb, "p3", map[string]any{"type": "inviteTalk", "target": "p4"})
		if mode == TalkByInvite {
			if inv := tb.ViewFor("p4").TalkInvites; len(inv) != 1 || len(inv[0].With) != 2 {
				t.Fatalf("p4 must learn who else is in the talk: %+v", inv)
			}
		}
		do(t, tb, "p4", map[string]any{"type": "declineTalk", "target": "p3"})
		if tb.Person("p4").Space != Hall || len(tb.ViewFor("p1").Talks[0].Peers) != 3 {
			t.Fatalf("%s: declining must leave the talk as it was", mode)
		}

		// Leaving ends the talk only for the one who leaves, until one is left.
		do(t, tb, "p2", map[string]any{"type": "leaveTalk"})
		if tb.Person("p2").Space != Hall || tb.Person("p1").Space != space || tb.Person("p3").Space != space {
			t.Fatalf("%s: after p2 left: p1=%q p2=%q p3=%q", mode,
				tb.Person("p1").Space, tb.Person("p2").Space, tb.Person("p3").Space)
		}
		do(t, tb, "p3", map[string]any{"type": "move", "space": Hall})
		if tb.Person("p1").Space != Hall || len(tb.ViewFor("p1").Talks) != 0 {
			t.Fatalf("%s: p1 must not stay alone in the talk", mode)
		}
	}
}

// Whoever is in a talk can be asked all the same. If they accept there, the
// one who asked comes into their talk, also out of a talk of their own.
func TestAskingSomebodyInATalk(t *testing.T) {
	for _, mode := range []TalkMode{TalkByInvite, TalkDirect} {
		tb := talking(t, 1, mode)
		start := func(from, to string) {
			t.Helper()
			do(t, tb, from, map[string]any{"type": "inviteTalk", "target": to})
			do(t, tb, to, map[string]any{"type": "acceptTalk", "target": from})
		}
		start("p1", "p2")
		first := tb.Person("p1").Space

		do(t, tb, "p3", map[string]any{"type": "inviteTalk", "target": "p2"})
		if tb.Person("p3").Space != Hall {
			t.Fatalf("%s: p3 must wait in the hall for the answer", mode)
		}
		if inv := tb.ViewFor("p2").TalkInvites; len(inv) != 1 || inv[0].From != "p3" {
			t.Fatalf("%s: p2 must be asked: %+v", mode, inv)
		}
		if err := applyCmd(t, tb, "p2", map[string]any{"type": "acceptTalk", "target": "p4"}); err == nil {
			t.Fatalf("%s: p2 accepted an invitation nobody made", mode)
		}
		do(t, tb, "p2", map[string]any{"type": "acceptTalk", "target": "p3"})
		if tb.Person("p3").Space != first || len(tb.talkOf("p1").peers) != 3 {
			t.Fatalf("%s: p3 must come into the talk of p1 and p2", mode)
		}

		// From a talk of their own, which ends as only one is left in it.
		do(t, tb, "p3", map[string]any{"type": "leaveTalk"})
		start("p3", "p4")
		do(t, tb, "p3", map[string]any{"type": "inviteTalk", "target": "p1"})
		do(t, tb, "p1", map[string]any{"type": "acceptTalk", "target": "p3"})
		if tb.Person("p3").Space != first || tb.Person("p4").Space != Hall || len(tb.talks) != 1 {
			t.Fatalf("%s: p3 must leave p4 for the talk of p1: p3=%q p4=%q talks=%d", mode,
				tb.Person("p3").Space, tb.Person("p4").Space, len(tb.talks))
		}

		// Whoever leaves their talk first starts a new one by accepting.
		do(t, tb, "p4", map[string]any{"type": "inviteTalk", "target": "p1"})
		do(t, tb, "p1", map[string]any{"type": "leaveTalk"})
		do(t, tb, "p1", map[string]any{"type": "acceptTalk", "target": "p4"})
		if s := tb.Person("p1").Space; s == first || s == Hall || tb.Person("p4").Space != s {
			t.Fatalf("%s: p1 and p4 must talk in a new talk", mode)
		}
	}
}

// Calling everybody together pulls nobody out of a talk or a side room. A gong
// asks them to come, once, unless a leader calls again.
func TestTheGongAsksPeopleBack(t *testing.T) {
	tb := talking(t, 1, TalkByInvite)
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	tb.Gather()
	if !tb.InPrivateTalk("p2") || !tb.Called("p2") || !tb.Called("p3") || tb.Called("p1") {
		t.Fatal("those in the talk must be asked back, and only they")
	}
	tb.Gather()
	if tb.ViewFor("p4").Calls != 1 {
		t.Errorf("the gong sounded %d times for the same people", tb.ViewFor("p4").Calls)
	}
	tb.Call()
	if tb.ViewFor("p4").Calls != 2 {
		t.Error("a leader who calls again must sound the gong again")
	}
	do(t, tb, "p2", map[string]any{"type": "move", "space": Hall})
	if tb.Called("p2") || tb.Called("p3") || tb.InPrivateTalk("p3") {
		t.Error("who has come back, or whose talk has ended, is not asked any longer")
	}
	tb.Call()
	if tb.ViewFor("p4").Calls != 3 {
		t.Error("with everybody there, the gong still sounds when a leader calls, for attention")
	}
}

// Who is not where you are is away, also in a talk you must not know of, but
// nobody is away from you in the chambers of the night.
func TestWhoIsAway(t *testing.T) {
	tb := talking(t, 1, TalkByInvite)
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	away := func(viewer string) map[string]bool {
		out := map[string]bool{}
		for _, p := range tb.ViewFor(viewer).People {
			if p.Away {
				out[p.ID] = true
			}
		}
		return out
	}
	if a := away("p4"); !a["p2"] || !a["p3"] || a["p1"] || a["p4"] {
		t.Errorf("p4 sees away: %v", a)
	}
	if a := away("p2"); a["p3"] || !a["p1"] || !a["p4"] {
		t.Errorf("p2 sees away: %v", a)
	}
	for _, p := range tb.ViewFor("p4").People {
		if p.ID == "p2" && p.Space != "" {
			t.Error("the talk itself stays hidden")
		}
	}
	tb.Put(tb.Person("p4"), ChamberPrefix+"p4")
	if a := away("p4"); len(a) != 0 {
		t.Errorf("from a chamber, nobody is away: %v", a)
	}
}

func TestChamberBlockedSameMoveKeepsCalledAndBringInChecksPeer(t *testing.T) {
	tb := talking(t, 1, TalkDirect)
	if err := applyCmd(t, tb, "p2", map[string]any{"type": "move", "space": ChamberPrefix + "p2"}); err == nil {
		t.Error("players must not enter unlisted chambers")
	}
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	talk := tb.Person("p2").Space
	tb.Gather()
	do(t, tb, "p2", map[string]any{"type": "move", "space": talk})
	if !tb.Called("p2") {
		t.Error("same-space move must not clear Called")
	}
	// Free seat during a running game cannot keep acting.
	do(t, tb, "p1", map[string]any{"type": "start"})
	do(t, tb, "p2", map[string]any{"type": "stand"})
	if err := applyCmd(t, tb, "p2", map[string]any{"type": "setCharacter", "character": Characters[0]}); err == nil {
		t.Error("free seat must be rejected by Apply")
	}
}

// Those in a talk write to each other there, even where players may not
// write to each other otherwise. The messages end with the talk.
func TestWritingInATalk(t *testing.T) {
	tb := talking(t, 1, TalkDirect)
	c := tb.Comm()
	c.PlayerChat, c.BlockChatInTalk = ChatNone, true
	do(t, tb, "p1", map[string]any{"type": "setComm", "comm": c})
	if err := applyCmd(t, tb, "p2", map[string]any{"type": "sendTalk", "text": "hello"}); err == nil {
		t.Fatal("p2 is in no talk")
	}
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	do(t, tb, "p2", map[string]any{"type": "sendTalk", "text": " just us "})
	do(t, tb, "p3", map[string]any{"type": "sendTalk", "text": "yes"})
	for _, id := range []string{"p2", "p3"} {
		chat := tb.ViewFor(id).TalkChat
		if len(chat) != 2 || chat[0].From != "p2" || chat[0].Text != "just us" || chat[1].From != "p3" {
			t.Fatalf("%s reads %+v", id, chat)
		}
	}
	if chat := tb.ViewFor("p4").TalkChat; len(chat) != 0 {
		t.Fatalf("p4 is outside: %+v", chat)
	}

	// Whoever is asked in later reads only what comes after.
	do(t, tb, "p3", map[string]any{"type": "inviteTalk", "target": "p4"})
	do(t, tb, "p4", map[string]any{"type": "acceptTalk", "target": "p3"})
	do(t, tb, "p4", map[string]any{"type": "sendTalk", "text": "me too"})
	if chat := tb.ViewFor("p4").TalkChat; len(chat) != 1 || chat[0].From != "p4" {
		t.Fatalf("p4 has come in: %+v", chat)
	}
	if chat := tb.ViewFor("p2").TalkChat; len(chat) != 3 {
		t.Fatalf("p2 reads everything: %+v", chat)
	}
	do(t, tb, "p4", map[string]any{"type": "leaveTalk"})
	if chat := tb.ViewFor("p4").TalkChat; len(chat) != 0 {
		t.Fatalf("p4 has left: %+v", chat)
	}

	// A new talk starts without the messages of the last one.
	do(t, tb, "p2", map[string]any{"type": "leaveTalk"})
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	if chat := tb.ViewFor("p2").TalkChat; len(chat) != 0 {
		t.Fatalf("a new talk: %+v", chat)
	}
}

// An invitation is for the talk the inviter is in, or for a new one. It ends
// when the inviter goes elsewhere, so that nobody comes into a talk it was not
// meant for.
func TestAnInvitationIsForTheTalkItWasMadeFor(t *testing.T) {
	tb := talking(t, 1, TalkByInvite)
	asked := func(id string) int { return len(tb.ViewFor(id).TalkInvites) }

	// From the hall into a talk somebody else asked for.
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p4", map[string]any{"type": "inviteTalk", "target": "p2"})
	do(t, tb, "p2", map[string]any{"type": "acceptTalk", "target": "p4"})
	if asked("p3") != 0 {
		t.Error("p3 must no longer be asked once p2 has gone into the talk of p4")
	}
	if err := applyCmd(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"}); err == nil || tb.Person("p3").Space != Hall {
		t.Fatal("p3 came into a talk that p2 did not ask for")
	}

	// From a talk that p2 then leaves.
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p2", map[string]any{"type": "leaveTalk"})
	if asked("p3") != 0 {
		t.Error("p3 must no longer be asked once p2 has left the talk")
	}
	if err := applyCmd(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"}); err == nil {
		t.Fatal("p3 accepted an invitation into a talk that is over")
	}

	// Asked again, from the hall, it holds.
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	if !tb.InPrivateTalk("p3") || tb.Person("p3").Space != tb.Person("p2").Space {
		t.Fatal("p2 and p3 must talk")
	}
}

// Whoever a talk waits for is asked in by whoever is inside, but learns what
// goes on there only by coming in: neither who has come nor whether a game
// master has come along.
func TestAWaitingTalkKeepsItsInsideToItself(t *testing.T) {
	tb := talking(t, 0, TalkDirect) // p1 leads
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	talk := tb.Person("p2").Space
	inv := tb.ViewFor("p3").TalkInvites
	if len(inv) != 1 || inv[0].From != "p2" || len(inv[0].With) != 0 {
		t.Fatalf("p3 must be asked by p2: %+v", inv)
	}
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p4"})
	do(t, tb, "p4", map[string]any{"type": "acceptTalk", "target": "p2"})
	do(t, tb, "p1", map[string]any{"type": "move", "space": talk})
	v := tb.ViewFor("p3")
	if len(v.TalkInvites) != 1 || len(v.TalkInvites[0].With) != 1 || v.TalkInvites[0].With[0] != "p4" {
		t.Errorf("p3 must learn who else belongs to the talk: %+v", v.TalkInvites)
	}
	raw, err := json.Marshal(v)
	if err != nil {
		t.Fatal(err)
	}
	if strings.Contains(string(raw), TalkPrefix) {
		t.Errorf("p3 learns what goes on in the talk: %s", raw)
	}
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	if v := tb.ViewFor("p3"); len(v.Talks) != 1 || len(v.TalkInvites) != 0 {
		t.Errorf("inside, p3 sees the talk: %+v %+v", v.Talks, v.TalkInvites)
	}
}

// Without saying whose, only one invitation can be accepted.
func TestAcceptingWithoutANameNeedsOneInvitation(t *testing.T) {
	tb := talking(t, 1, TalkDirect)
	do(t, tb, "p1", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	if err := applyCmd(t, tb, "p3", map[string]any{"type": "acceptTalk"}); err == nil || tb.Person("p3").Space != Hall {
		t.Fatal("p3 came into one of two talks without choosing")
	}
	do(t, tb, "p3", map[string]any{"type": "declineTalk", "target": "p1"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk"})
	if tb.Person("p3").Space != tb.Person("p2").Space {
		t.Fatal("with only one left, p3 must come into the talk of p2")
	}
}

// Leaving is for the talk you are in. A talk that waits for you, you turn
// down; and game masters who have come along leave like everybody else.
func TestLeavingIsForTheTalkYouAreIn(t *testing.T) {
	tb := talking(t, 0, TalkDirect) // p1 leads
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	talk := tb.Person("p2").Space
	if err := applyCmd(t, tb, "p3", map[string]any{"type": "leaveTalk"}); err == nil {
		t.Error("p3 left a talk without being in it")
	}
	if tb.talkBySpace(talk) == nil || tb.Person("p2").Space != talk {
		t.Fatal("the talk must still wait for p3")
	}
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	do(t, tb, "p1", map[string]any{"type": "move", "space": talk})
	do(t, tb, "p1", map[string]any{"type": "leaveTalk"})
	if tb.Person("p1").Space != Hall || tb.Person("p2").Space != talk || tb.Person("p3").Space != talk {
		t.Fatal("the game master must go back to the hall, and the talk go on")
	}
}

// A game master who sends a player into a talk makes them part of it.
func TestSentIntoATalkIsInIt(t *testing.T) {
	tb := talking(t, 0, TalkByInvite) // p1 leads
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	talk := tb.Person("p2").Space
	if err := tb.Move(tb.Person("p4"), talk, true); err != nil {
		t.Fatal(err)
	}
	if !tb.InPrivateTalk("p4") || len(tb.ViewFor("p4").Talks) != 1 || len(tb.talkBySpace(talk).peers) != 3 {
		t.Fatal("p4 must be in the talk like the others")
	}
	do(t, tb, "p4", map[string]any{"type": "leaveTalk"})
	if tb.Person("p4").Space != Hall || len(tb.talkBySpace(talk).peers) != 2 {
		t.Fatal("p4 must be able to leave the talk again")
	}
	if err := tb.Move(tb.Person("p1"), talk, true); err != nil || tb.talkBySpace(talk).has("p1") {
		t.Fatal("a game master who comes along is not part of the talk")
	}
}
