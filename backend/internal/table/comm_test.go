package table

import (
	"encoding/json"
	"slices"
	"strconv"
	"strings"
	"testing"
)

func applyCmd(t *testing.T, tb *Table, actor string, c any) error {
	t.Helper()
	raw, err := json.Marshal(c)
	if err != nil {
		t.Fatal(err)
	}
	return tb.Apply(actor, raw)
}

func TestCommConfigurableForAllGames(t *testing.T) {
	tb, err := New([]*Kind{kinds()[1]}, "p1", "Ada", func(string) bool { return true })
	if err != nil {
		t.Fatal(err)
	}
	for _, p := range []struct{ id, name string }{{"p2", "Bela"}, {"p3", "Cora"}, {"p4", "Dora"}} {
		if err := tb.Join(p.id, p.name); err != nil {
			t.Fatal(err)
		}
	}

	// Non-led game defaults to player chat and private talks disabled. Outside
	// a game people can still ask each other to talk, see talks_test.go.
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "sendChat", "target": "p2", "text": "Hi"}); err == nil {
		t.Fatal("default non-led chat should be disabled")
	}
	if tb.Comm().PrivateTalk != TalkOff {
		t.Fatal("default non-led private talk should be disabled")
	}

	// Non-host cannot configure Comm; invalid values are rejected.
	cfg := Comm{
		PlayerChat:      ChatNeighbors,
		PlayerChatWhen:  WhenAlways,
		BlockChatInTalk: true,
		LeaderSeesChat:  true,
		LeaderChatWhen:  WhenNever,
		PrivateTalk:     TalkByInvite,
		PrivateTalkWhen: WhenAlways,
	}
	if err := applyCmd(t, tb, "p2", map[string]any{"type": "setComm", "comm": cfg}); err != ErrHostOnly {
		t.Fatalf("non-host setComm = %v", err)
	}
	bad := cfg
	bad.PlayerChat = "telepathy"
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "setComm", "comm": bad}); err == nil {
		t.Fatal("invalid comm should be rejected")
	}

	// Host enables neighbor chat and invite-based 1-on-1 talks.
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "setComm", "comm": cfg}); err != nil {
		t.Fatal(err)
	}
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "start"}); err != nil {
		t.Fatal(err)
	}
	// setComm is lobby-only.
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "setComm", "comm": cfg}); err != ErrPhase {
		t.Fatalf("setComm while running = %v", err)
	}

	// Circular neighbors: p1 sits next to p4 and p2, not p3.
	if n := tb.ViewFor("p1").Neighbors; !slices.Contains(n, "p2") || !slices.Contains(n, "p4") || slices.Contains(n, "p3") {
		t.Fatalf("p1 neighbors = %v", n)
	}
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "sendChat", "target": "p4", "text": "Hallo Nachbar"}); err != nil {
		t.Fatal(err)
	}
	// Everybody sees that p1 whispered to p4, and how long it was, not what.
	if w := tb.ViewFor("p3").Whispers; len(w) != 1 || w[0].From != "p1" || w[0].To != "p4" || w[0].Length != 13 {
		t.Fatalf("whispers for p3 = %+v", w)
	}
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "sendChat", "target": "p3", "text": "Darf nicht"}); err == nil {
		t.Fatal("non-neighbor chat should fail in ChatNeighbors mode")
	}

	// Privacy: p2 and p3 must not see chat between p1 and p4.
	if len(tb.ViewFor("p1").Chats) != 1 || len(tb.ViewFor("p4").Chats) != 1 {
		t.Fatal("participants must see their neighbor chat")
	}
	if len(tb.ViewFor("p2").Chats) != 0 || len(tb.ViewFor("p3").Chats) != 0 {
		t.Fatal("other players must not see neighbor chat")
	}

	// 1-on-1 talk invite between arbitrary players (p1 and non-neighbor p3).
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "inviteTalk", "target": "p3"}); err != nil {
		t.Fatal(err)
	}
	if len(tb.ViewFor("p1").TalkInvites) != 1 || len(tb.ViewFor("p3").TalkInvites) != 1 || len(tb.ViewFor("p2").TalkInvites) != 0 {
		t.Fatal("talk invite visibility wrong")
	}
	// Decline and re-invite.
	if err := applyCmd(t, tb, "p3", map[string]any{"type": "declineTalk", "target": "p1"}); err != nil {
		t.Fatal(err)
	}
	if len(tb.ViewFor("p1").TalkInvites) != 0 {
		t.Fatal("invite not removed after decline")
	}
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "inviteTalk", "target": "p3"}); err != nil {
		t.Fatal(err)
	}
	if err := applyCmd(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p1"}); err != nil {
		t.Fatal(err)
	}

	// Both are now in the same private talk- space; p2 cannot enter.
	space := tb.Person("p1").Space
	if !strings.HasPrefix(space, TalkPrefix) || tb.Person("p3").Space != space {
		t.Fatalf("expected shared talk space, got p1=%q p3=%q", space, tb.Person("p3").Space)
	}
	if err := applyCmd(t, tb, "p2", map[string]any{"type": "move", "space": space}); err == nil {
		t.Fatal("outsider must not enter private 1-on-1 talk")
	}

	// While in a 1-on-1 talk, neighbor chat is blocked for both participants.
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "sendChat", "target": "p4", "text": "Geht nicht"}); err == nil {
		t.Fatal("chat from player inside 1-on-1 talk must be blocked")
	}
	if err := applyCmd(t, tb, "p4", map[string]any{"type": "sendChat", "target": "p1", "text": "Auch nicht"}); err == nil {
		t.Fatal("chat to player inside 1-on-1 talk must be blocked")
	}
	// p2 and p4 are NOT in a talk and can still chat with each other? Wait: p2 and p4 are not neighbors;
	// p2 and p1? p1 is in talk. Leave talk returns both to Hall and unblocks neighbor chat!
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "leaveTalk"}); err != nil {
		t.Fatal(err)
	}
	if tb.Person("p1").Space != Hall || tb.Person("p3").Space != Hall || len(tb.ViewFor("p1").Talks) != 0 {
		t.Fatal("leaving talk must return both players to hall")
	}
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "sendChat", "target": "p4", "text": "Wieder da"}); err != nil {
		t.Fatalf("neighbor chat after leaving talk failed: %v", err)
	}
}

func TestCommDirectTalkAndAnyoneChat(t *testing.T) {
	tb, _ := New([]*Kind{kinds()[1]}, "p1", "Ada", func(string) bool { return true })
	_ = tb.Join("p2", "Bela")
	_ = tb.Join("p3", "Cora")
	_ = tb.Join("p4", "Dora")

	cfg := Comm{
		PlayerChat:      ChatAnyone,
		PlayerChatWhen:  WhenAlways,
		BlockChatInTalk: false,
		LeaderChatWhen:  WhenNever,
		PrivateTalk:     TalkDirect,
		PrivateTalkWhen: WhenAlways,
	}
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "setComm", "comm": cfg}); err != nil {
		t.Fatal(err)
	}
	// ChatAnyone lets non-neighbors message each other.
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "sendChat", "target": "p3", "text": "Direkt"}); err != nil {
		t.Fatal(err)
	}
	// TalkDirect immediately puts initiator in talk space and lets target join via acceptTalk.
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "inviteTalk", "target": "p3"}); err != nil {
		t.Fatal(err)
	}
	space := tb.Person("p1").Space
	if !strings.HasPrefix(space, TalkPrefix) || tb.Person("p3").Space != Hall {
		t.Fatalf("direct talk spaces: p1=%q p3=%q", space, tb.Person("p3").Space)
	}
	if err := applyCmd(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p1"}); err != nil {
		t.Fatal(err)
	}
	if tb.Person("p3").Space != space {
		t.Fatalf("p3 did not join direct talk: %q", tb.Person("p3").Space)
	}
	// With BlockChatInTalk=false, chatting during talk is still allowed.
	if err := applyCmd(t, tb, "p1", map[string]any{"type": "sendChat", "target": "p2", "text": "Trotzdem"}); err != nil {
		t.Fatal(err)
	}
}

// talking returns a room in which everybody may write and talk to everybody.
func talking(t *testing.T, kind int, mode TalkMode) *Table {
	t.Helper()
	tb, err := New([]*Kind{kinds()[kind]}, "p1", "Ada", func(string) bool { return true })
	if err != nil {
		t.Fatal(err)
	}
	for id, name := range map[string]string{"p2": "Bela", "p3": "Cora", "p4": "Dora"} {
		if err := tb.Join(id, name); err != nil {
			t.Fatal(err)
		}
	}
	do(t, tb, "p1", map[string]any{"type": "setComm", "comm": Comm{
		PlayerChat: ChatAnyone, PlayerChatWhen: WhenAlways, LeaderSeesChat: true,
		LeaderChatWhen: WhenAlways, PrivateTalk: mode, PrivateTalkWhen: WhenAlways,
	}})
	return tb
}

func do(t *testing.T, tb *Table, actor string, c map[string]any) {
	t.Helper()
	if err := applyCmd(t, tb, actor, c); err != nil {
		t.Fatalf("%s %v: %v", actor, c, err)
	}
}

// A talk the game allows goes on when it starts, and the gong asks those in it
// to come. See talks_test.go for talks the game does not allow.
func TestTheStartAsksPeopleOutOfTalks(t *testing.T) {
	tb := talking(t, 1, TalkByInvite)
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	do(t, tb, "p1", map[string]any{"type": "start"})
	for _, id := range []string{"p2", "p3"} {
		if !tb.InPrivateTalk(id) || !tb.ViewFor(id).You.Called {
			t.Errorf("%s must still talk and be asked back", id)
		}
	}
	if tb.ViewFor("p1").Calls != 1 || tb.ViewFor("p1").You.Called {
		t.Error("the gong must sound once, and not ask who is there")
	}
}

func TestTwoPeopleWaitForTheSamePerson(t *testing.T) {
	tb := talking(t, 1, TalkDirect)
	do(t, tb, "p1", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	if !tb.InPrivateTalk("p3") || tb.Person("p3").Space != tb.Person("p2").Space {
		t.Fatalf("p3 is in %q, not with p2", tb.Person("p3").Space)
	}
	do(t, tb, "p3", map[string]any{"type": "leaveTalk"})
	if tb.Person("p2").Space != Hall || tb.Person("p1").Space == Hall {
		t.Fatalf("leaving ended the wrong talk: p1=%q p2=%q", tb.Person("p1").Space, tb.Person("p2").Space)
	}
	// Who does not want to come can say so, and the other one stops waiting.
	do(t, tb, "p3", map[string]any{"type": "declineTalk", "target": "p1"})
	if tb.Person("p1").Space != Hall || len(tb.ViewFor("p1").Talks) != 0 {
		t.Fatalf("p1 still waits in %q", tb.Person("p1").Space)
	}
	// Nobody waits for somebody who has left the room.
	do(t, tb, "p1", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p1", map[string]any{"type": "kick", "target": "p3"})
	if len(tb.ViewFor("p1").Talks) != 0 || tb.Person("p1").Space != Hall || tb.Person("p2").Space != Hall {
		t.Fatal("somebody waits for a person who is gone")
	}
}

func TestAllowedFollowsTheRulesOfTheRoom(t *testing.T) {
	tb := talking(t, 1, TalkByInvite)
	if a := tb.ViewFor("p2").Allowed; !a.PlayerChat || !a.PrivateTalk || !a.LeaderChat {
		t.Errorf("allowed = %+v", a)
	}
	c := tb.Comm()
	c.PlayerChat, c.PrivateTalk, c.LeaderChatWhen = ChatNone, TalkOff, WhenNever
	do(t, tb, "p1", map[string]any{"type": "setComm", "comm": c})
	// The chat of everybody is not part of the rules of the room.
	if a := tb.ViewFor("p2").Allowed; a != (Allowed{PublicChat: true}) {
		t.Errorf("allowed = %+v", a)
	}
}

// Players are told whether the leaders read along, so that must hold for what
// they have already written, too.
func TestLeadersNeverReadWhatWasPrivate(t *testing.T) {
	tb := talking(t, 0, TalkOff)
	if !tb.Leads(tb.Person("p1")) {
		t.Fatal("p1 should lead this game")
	}
	see := func(on bool) {
		c := tb.Comm()
		c.LeaderSeesChat = on
		do(t, tb, "p1", map[string]any{"type": "setComm", "comm": c})
	}
	say := func(text string) {
		do(t, tb, "p2", map[string]any{"type": "sendChat", "target": "p3", "text": text})
	}
	read := func(id string) (out []string) {
		for _, chat := range tb.ViewFor(id).Chats {
			for _, m := range chat.Messages {
				out = append(out, m.Text)
			}
		}
		return out
	}
	say("offen")
	see(false)
	say("privat")
	if got := read("p1"); len(got) != 0 {
		t.Errorf("leader reads %v while this is turned off", got)
	}
	see(true)
	say("wieder offen")
	if got := read("p1"); !slices.Equal(got, []string{"offen", "wieder offen"}) {
		t.Errorf("leader reads %v", got)
	}
	if got := read("p3"); len(got) != 3 {
		t.Errorf("p3 reads %v", got)
	}
	if got := read("p4"); len(got) != 0 {
		t.Errorf("p4 reads %v", got)
	}
}

// Who talks with whom is only for the leaders and the two themselves, unless the
// leaders show it to everybody.
func TestOnlyLeadersSeeTalksUnlessTheyShowThem(t *testing.T) {
	tb, err := New(kinds(), "L", "Leitung", func(string) bool { return true })
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []string{"p1", "p2", "p3", "p4", "p5"} {
		if err := tb.Join(id, "Person "+id); err != nil {
			t.Fatal(err)
		}
	}
	comm := tb.Comm()
	if !comm.ShowTalks {
		t.Error("talks are shown to everybody by default")
	}
	comm.PrivateTalk, comm.PrivateTalkWhen, comm.ShowTalks = TalkByInvite, WhenAlways, false
	must(t, tb, "L", command{"type": "setComm", "comm": comm})

	// knows tells whether anything that a person is sent mentions the talk.
	knows := func(id string) bool {
		t.Helper()
		raw, err := json.Marshal(tb.ViewFor(id))
		if err != nil {
			t.Fatal(err)
		}
		return strings.Contains(string(raw), TalkPrefix)
	}
	check := func(when string, others bool) {
		t.Helper()
		for id, want := range map[string]bool{"L": true, "p1": true, "p2": true, "p3": others, "p4": others} {
			if knows(id) != want {
				t.Errorf("%s: %s knows about the talk: %v, want %v", when, id, !want, want)
			}
		}
	}
	talk := func() {
		t.Helper()
		must(t, tb, "p1", command{"type": "inviteTalk", "target": "p2"})
		if knows("p3") {
			t.Error("an invitation is known to others")
		}
		must(t, tb, "p2", command{"type": "acceptTalk", "target": "p1"})
	}

	talk()
	check("lobby", false)
	must(t, tb, "L", command{"type": "start"}) // the talk goes on
	check("running", false)

	// A leader who comes along does not give the two away.
	must(t, tb, "L", command{"type": "move", "space": tb.Person("p1").Space})
	check("with a leader", false)

	comm.ShowTalks = true
	must(t, tb, "L", command{"type": "setComm", "comm": comm})
	check("shown", true)
	comm.ShowTalks = false
	must(t, tb, "L", command{"type": "setComm", "comm": comm})
	check("hidden again", false)

	must(t, tb, "p1", command{"type": "leaveTalk"})
	for _, id := range []string{"L", "p1", "p2"} {
		if space := tb.Person(id).Space; space != Hall {
			t.Errorf("%s is still in %q after the talk", id, space)
		}
	}
}

// Chats keep only so much text, each and all of them together. What goes
// first is what would disappear first anyway.
func TestChatsKeepSoMuchText(t *testing.T) {
	tb := talking(t, 1, TalkOff)
	long := strings.Repeat("😀", maxChatMessageLen)
	for range 20 {
		do(t, tb, "p2", map[string]any{"type": "sendChat", "target": "p3", "text": long})
	}
	do(t, tb, "p3", map[string]any{"type": "sendChat", "target": "p2", "text": "last"})
	messages := tb.chats[canonicalPeers("p2", "p3")]
	size := 0
	for _, m := range messages {
		size += len(m.Text)
	}
	if size > maxChatBytes || messages[len(messages)-1].Text != "last" || len(messages) < 2 {
		t.Errorf("%d messages with %d bytes, the last %q", len(messages), size, messages[len(messages)-1].Text)
	}

	tb.chats = map[[2]string][]ChatMessage{}
	half := strings.Repeat("x", maxChatBytes/2)
	for i := range 40 {
		tb.chats[[2]string{"a", strconv.Itoa(i)}] = []ChatMessage{{Text: half, At: int64(i + 1)}}
	}
	tb.trimChats()
	_, oldest := tb.chats[[2]string{"a", "0"}]
	_, newest := tb.chats[[2]string{"a", "39"}]
	if len(tb.chats)*len(half) > maxAllChatBytes || oldest || !newest {
		t.Errorf("%d chats are left, the oldest %v, the newest %v", len(tb.chats), oldest, newest)
	}
}

// Everybody at the table writes to all of them, the gallery reads along, and in a
// led game the players do not write at night.
func TestPublicChat(t *testing.T) {
	tb := newTable(t)
	if err := tb.Enter("v", "Visitor"); err != nil {
		t.Fatal(err)
	}
	must(t, tb, "a", command{"type": "sendPublic", "text": "Hallo alle"})
	must(t, tb, "H", command{"type": "sendPublic", "text": "Willkommen"})
	fails(t, tb, "v", command{"type": "sendPublic", "text": "Ich auch"})
	for _, id := range []string{"a", "b", "H", "v"} {
		if p := tb.ViewFor(id).Public; len(p) != 2 || p[0].From != "a" || p[1].Text != "Willkommen" {
			t.Fatalf("%s reads %+v", id, p)
		}
	}
	if !tb.ViewFor("a").Allowed.PublicChat {
		t.Error("in the lobby players write to everybody")
	}
	tb.stage = Running
	tb.game.(*plain).night = true
	fails(t, tb, "a", command{"type": "sendPublic", "text": "Psst"})
	must(t, tb, "H", command{"type": "sendPublic", "text": "Schlaft gut"})
	if tb.ViewFor("a").Allowed.PublicChat {
		t.Error("at night players do not write to everybody")
	}
}
