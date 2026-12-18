package table

import "testing"

// Outside a game everybody at the table can talk alone, by invitation if the
// room has no talks. Leaders can always talk with each other.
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
	fails(t, led, "H", command{"type": "inviteTalk", "target": "c"}) // not the players, though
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
