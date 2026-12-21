package table

import (
	"slices"
	"testing"
)

// plainTable has the host H and the players a and b in a game without a
// leader, and v in the gallery. Only a is offline.
func plainTable(t *testing.T) *Table {
	t.Helper()
	tb := newTable(t)
	must(t, tb, "H", command{"type": "pick", "game": "plain"})
	if err := tb.Enter("v", "Visitor"); err != nil {
		t.Fatal(err)
	}
	return tb
}

func TestPeopleComeInToTheGallery(t *testing.T) {
	tb := plainTable(t)
	v := tb.Person("v")
	if !tb.InGallery(v) || tb.Player("v") != nil || !tb.ViewFor("v").You.Gallery {
		t.Fatal("v must watch from the gallery")
	}
	if tb.InGallery(tb.Person("H")) || tb.ViewFor("H").You.Gallery {
		t.Error("the host sits in the circle")
	}
	if seats := tb.ViewFor("v").Seats; !slices.Equal(seats, []string{"H", "a", "b"}) {
		t.Errorf("seats %v", seats)
	}
	if err := tb.Enter("w", "visitor"); err != ErrNameTaken {
		t.Errorf("same name: %v", err)
	}
	if err := apply(tb, "v", command{"type": "move", "space": Hall}); err == nil {
		t.Error("the gallery cannot move")
	}
	if err := apply(tb, "v", command{"type": "vote"}); err != ErrPlayerOnly {
		t.Errorf("game command from the gallery: %v", err)
	}
	if !tb.Listens(v) || !tb.ViewFor("v").You.Listens || !tb.ViewFor("v").Joinable {
		t.Error("in the lobby too the gallery only listens, and it can sit down")
	}
}

func TestTheGalleryHasRoomForSoMany(t *testing.T) {
	tb := plainTable(t)
	for i := 1; i < MaxGallery; i++ {
		if err := tb.Enter(NewID(), "Visitor "+string(rune('A'+i))); err != nil {
			t.Fatal(err)
		}
	}
	if tb.Open() || tb.Enter("x", "One more") == nil {
		t.Error("the gallery must be full")
	}
}

// However the people are spread, no more than MaxRoom are in a room.
func TestTheRoomHasRoomForSoMany(t *testing.T) {
	tb := newTable(t) // the host H, the players a and b
	must(t, tb, "H", command{"type": "setSeats", "count": 12})
	for i := 0; i < 10; i++ {
		id := NewID()
		if err := tb.Join(id, "Player "+string(rune('A'+i))); err != nil {
			t.Fatal(err)
		}
	}
	for i := 0; tb.Open(); i++ {
		if err := tb.Enter(NewID(), "Visitor "+string(rune('A'+i))); err != nil {
			t.Fatal(err)
		}
	}
	if n := len(tb.people); n != MaxRoom {
		t.Errorf("%d people in the room", n)
	}
	if tb.Enter("x", "One more") == nil {
		t.Error("the room must be full")
	}
}

func TestTheGallerySitsDownAndStandsUpInTheLobby(t *testing.T) {
	tb := plainTable(t)
	fails(t, tb, "v", command{"type": "sit", "target": "v", "seat": 0})
	must(t, tb, "H", command{"type": "setSeats", "count": 4})
	must(t, tb, "v", command{"type": "sit", "target": "v", "seat": 3})
	if tb.Player("v") == nil || tb.InGallery(tb.Person("v")) {
		t.Fatal("v must sit")
	}
	if tb.Listens(tb.Person("v")) {
		t.Error("whoever sits down speaks")
	}
	must(t, tb, "v", command{"type": "stand"})
	if !tb.InGallery(tb.Person("v")) {
		t.Fatal("v must be back in the gallery")
	}
	if seats := tb.ViewFor("v").Seats; !slices.Equal(seats, []string{"H", "a", "b", ""}) {
		t.Errorf("seats %v", seats)
	}
	// Hosts seat people and send them to the gallery.
	fails(t, tb, "a", command{"type": "sit", "target": "v", "seat": 3})
	must(t, tb, "H", command{"type": "sit", "target": "v", "seat": 3})
	must(t, tb, "H", command{"type": "stand", "target": "a"})
	if !tb.InGallery(tb.Person("a")) || tb.InGallery(tb.Person("v")) {
		t.Error("the host moves people between the circle and the gallery")
	}
	// The gallery has no seats to lose.
	must(t, tb, "H", command{"type": "kick", "target": "a"})
	if tb.Person("a") != nil {
		t.Error("a must be gone")
	}
}

func TestLeadersNeitherSitNorStand(t *testing.T) {
	tb := newTable(t) // led
	fails(t, tb, "H", command{"type": "stand"})
	fails(t, tb, "H", command{"type": "sit", "target": "H", "seat": 0})
}

func TestStandingUpDuringAGameLeavesTheSeatToTakeOver(t *testing.T) {
	tb := plainTable(t)
	must(t, tb, "H", command{"type": "start"})
	v := tb.Person("v")
	if !tb.Listens(v) || !tb.ViewFor("v").You.Listens {
		t.Error("the gallery only listens during a game")
	}
	fails(t, tb, "v", command{"type": "sit", "target": "v", "seat": 0})
	fails(t, tb, "v", command{"type": "takeOver", "target": "b"})

	must(t, tb, "b", command{"type": "stand"})
	h := tb.Handovers()
	if len(h) != 1 || h[0].From != "b" {
		t.Fatalf("handovers %v", h)
	}
	b, gone := tb.Person("b"), tb.Person(h[0].To)
	if !b.Free || tb.Player("b") == nil || gone == nil || !tb.InGallery(gone) || gone.Name != "Person b" {
		t.Fatal("the seat stays in the game and b watches as somebody new")
	}
	if len(tb.Handovers()) != 0 {
		t.Error("handovers are only returned once")
	}
	if !slices.ContainsFunc(tb.ViewFor("v").People, func(p PersonView) bool { return p.ID == "b" && p.Free }) {
		t.Error("everybody sees the free seat")
	}
	if err := apply(tb, "H", command{"type": "sendChat", "target": "b", "text": "Hi"}); err == nil {
		t.Error("nobody can write to a free seat")
	}

	// Spectators know too much to sit down, also once the hosts take it back.
	must(t, tb, "v", command{"type": "askToSee", "on": true})
	must(t, tb, "H", command{"type": "letSee", "target": "v", "on": true})
	fails(t, tb, "v", command{"type": "takeOver", "target": "b"})
	must(t, tb, "H", command{"type": "letSee", "target": "v", "on": false})
	fails(t, tb, "v", command{"type": "takeOver", "target": "b"})
	if !tb.ViewFor("v").You.SawAll {
		t.Error("v must learn to wait for the next game")
	}

	// Whoever stood up may only come back to their own seat.
	must(t, tb, "a", command{"type": "stand"})
	if tb.ViewFor(gone.ID).You.OwnSeat != "b" {
		t.Error("whoever stood up from b must learn that b is theirs")
	}
	if err := apply(tb, gone.ID, command{"type": "takeOver", "target": "a"}); err != ErrOwnSeat {
		t.Errorf("taking over another seat: %v", err)
	}
	must(t, tb, gone.ID, command{"type": "takeOver", "target": "b"})
	if h := tb.Handovers(); len(h) != 2 || h[1] != (Handover{From: gone.ID, To: "b"}) {
		t.Fatalf("handovers %v", h)
	}
	if b.Free || b.Name != "Person b" || tb.Player("b") != b {
		t.Error("b must play on")
	}

	// Somebody new may take over any free seat.
	if err := tb.Enter("w", "Watcher"); err != nil {
		t.Fatal(err)
	}
	must(t, tb, "w", command{"type": "takeOver", "target": "a"})
	if a := tb.Person("a"); a.Free || a.Name != "Watcher" || tb.Person("w") != nil {
		t.Error("w must play on as a")
	}

	// Once the game is over, everybody starts afresh.
	must(t, tb, "H", command{"type": "reset"})
	if you := tb.ViewFor("v").You; you.SawAll || tb.Person("v").Spectator {
		t.Error("v must be a visitor like any other after the game")
	}
	if err := tb.mayTakeSeat(tb.Person("v"), ""); err != nil {
		t.Errorf("v may not sit down after the game: %v", err)
	}
}

func TestFreeSeatsAreEmptyAgainInTheLobby(t *testing.T) {
	tb := plainTable(t)
	must(t, tb, "H", command{"type": "start"})
	must(t, tb, "b", command{"type": "stand"})
	must(t, tb, "H", command{"type": "reset"})
	if tb.Person("b") != nil {
		t.Error("the free seat must be gone")
	}
	if seats := tb.ViewFor("H").Seats; !slices.Equal(seats, []string{"H", "a", ""}) {
		t.Errorf("seats %v", seats)
	}
}

func TestTheGalleryWritesToTheHostsAndToEachOther(t *testing.T) {
	tb := newTable(t) // led: H leads
	if err := tb.Enter("w", "Watcher"); err != nil {
		t.Fatal(err)
	}
	if err := tb.Enter("v", "Visitor"); err != nil {
		t.Fatal(err)
	}
	must(t, tb, "v", command{"type": "sendChat", "target": "H", "text": "May I play?"})
	must(t, tb, "H", command{"type": "sendChat", "target": "v", "text": "Soon"})
	fails(t, tb, "v", command{"type": "sendChat", "target": "a", "text": "Psst"})
	fails(t, tb, "a", command{"type": "sendChat", "target": "v", "text": "Psst"})
	fails(t, tb, "v", command{"type": "inviteTalk", "target": "w"})

	must(t, tb, "v", command{"type": "sendGallery", "text": "Hello"})
	must(t, tb, "H", command{"type": "sendGallery", "text": "Welcome"})
	fails(t, tb, "a", command{"type": "sendGallery", "text": "Me too"})
	for id, sees := range map[string]bool{"v": true, "w": true, "H": true, "a": false} {
		if got := len(tb.ViewFor(id).Gallery) == 2; got != sees {
			t.Errorf("%s sees the gallery chat: %v", id, got)
		}
	}

	// Who stands up takes the messages along, who takes over as well.
	must(t, tb, "H", command{"type": "pick", "game": "plain"})
	must(t, tb, "H", command{"type": "setComm", "comm": Comm{
		PlayerChat: ChatAnyone, PlayerChatWhen: WhenAlways, LeaderChatWhen: WhenAlways,
		PrivateTalk: TalkOff, PrivateTalkWhen: WhenNever,
	}})
	must(t, tb, "H", command{"type": "setSeats", "count": 4})
	must(t, tb, "v", command{"type": "sit", "target": "v", "seat": 3})
	must(t, tb, "H", command{"type": "start"})
	must(t, tb, "v", command{"type": "sendChat", "target": "a", "text": "One"})
	must(t, tb, "v", command{"type": "stand"})
	watcher := tb.Handovers()[0].To
	chats := tb.ViewFor(watcher).Chats
	if len(chats) != 1 || chats[0].Peers != canonicalPeers(watcher, "a") || chats[0].Messages[0].From != watcher {
		t.Errorf("chats after standing up: %+v", chats)
	}
	if from := tb.ViewFor(watcher).Gallery[0].From; from != watcher {
		t.Errorf("the gallery message is from %s", from)
	}
	must(t, tb, watcher, command{"type": "sendChat", "target": "H", "text": "Two"})
	must(t, tb, watcher, command{"type": "takeOver", "target": "v"})
	if chats := tb.ViewFor("v").Chats; len(chats) != 2 {
		t.Errorf("chats after taking over: %+v", chats)
	}
	if len(tb.ViewFor("v").Gallery) != 0 {
		t.Error("players do not read the gallery")
	}
}

func TestHostsLetTheGallerySeeEverything(t *testing.T) {
	tb := newTable(t) // led
	if err := tb.Enter("v", "Visitor"); err != nil {
		t.Fatal(err)
	}
	asking := func(viewer string) bool {
		i := slices.IndexFunc(tb.ViewFor(viewer).People, func(p PersonView) bool { return p.ID == "v" })
		return tb.ViewFor(viewer).People[i].Asking
	}
	fails(t, tb, "a", command{"type": "askToSee", "on": true})
	must(t, tb, "v", command{"type": "askToSee", "on": true})
	if !asking("v") || !asking("H") || asking("a") {
		t.Error("only the hosts and v know that v asks")
	}
	fails(t, tb, "a", command{"type": "letSee", "target": "v", "on": true})
	fails(t, tb, "H", command{"type": "letSee", "target": "a", "on": true})
	must(t, tb, "H", command{"type": "letSee", "target": "v", "on": true})
	v := tb.Person("v")
	if !v.Spectator || v.Asking || !tb.SeesAll(v) || !tb.ViewFor("v").You.SeesAll {
		t.Fatal("v must see everything")
	}
	if tb.SeesAll(tb.Person("a")) || !tb.SeesAll(tb.Person("H")) {
		t.Error("players do not see everything, leaders do")
	}
	// Sitting down in the lobby ends it, as there is nothing to know yet.
	must(t, tb, "H", command{"type": "setSeats", "count": 3})
	must(t, tb, "v", command{"type": "sit", "target": "v", "seat": 2})
	if v.Spectator || tb.SeesAll(v) {
		t.Error("players do not see everything")
	}
}

// Whoever may see everything can follow a leader or a player from the gallery,
// into their private talks too, and go into talks themselves, but only ever
// listens there, unseen by the players.
func TestSpectatorsFollowSomebody(t *testing.T) {
	tb := talking(t, 0, TalkDirect)
	for id, name := range map[string]string{"v": "Vera", "w": "Wim"} {
		if err := tb.Enter(id, name); err != nil {
			t.Fatal(err)
		}
	}
	space := func(id string) string { return tb.Person(id).Space }
	// Visitors who may not see everything go nowhere and follow nobody.
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	talk := space("p2")
	if err := applyCmd(t, tb, "w", map[string]any{"type": "follow", "target": "p2"}); err == nil {
		t.Error("a visitor must not follow anybody")
	}
	if err := applyCmd(t, tb, "w", map[string]any{"type": "move", "space": talk}); err == nil {
		t.Error("a visitor must not go into a talk")
	}

	do(t, tb, "p1", map[string]any{"type": "letSee", "target": "v", "on": true})
	for _, target := range []string{"v", "w", "nobody"} {
		if err := applyCmd(t, tb, "v", map[string]any{"type": "follow", "target": target}); err == nil {
			t.Errorf("v must not follow %s", target)
		}
	}
	do(t, tb, "v", map[string]any{"type": "follow", "target": "p2"})
	if space("v") != talk || tb.ViewFor("v").You.Follows != "p2" || !tb.Listens(tb.Person("v")) {
		t.Fatalf("v must listen in p2's talk, but is in %q", space("v"))
	}
	if tb.talkBySpace(talk).has("v") || tb.InPrivateTalk("v") {
		t.Error("v must not belong to the talk")
	}
	if err := applyCmd(t, tb, "v", map[string]any{"type": "sendTalk", "text": "Hallo"}); err == nil {
		t.Error("v must not write in the talk")
	}
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	seen := func(viewer string) PersonView {
		i := slices.IndexFunc(tb.ViewFor(viewer).People, func(p PersonView) bool { return p.ID == "v" })
		return tb.ViewFor(viewer).People[i]
	}
	if pv := seen("p3"); pv.Space != Hall {
		t.Errorf("the players in the talk must not see who listens, but see v in %q", pv.Space)
	}
	if pv := seen("p4"); pv.Space != Hall || pv.Away {
		t.Errorf("the others must see v in the hall, not away in %q", pv.Space)
	}
	if seen("p1").Space != talk || seen("w").Space != Hall {
		t.Error("only who sees everything may know where v listens")
	}
	// When the talk ends, v goes back with p2, and along into the next one.
	do(t, tb, "p2", map[string]any{"type": "leaveTalk"})
	if space("v") != Hall || tb.ViewFor("v").You.Follows != "p2" {
		t.Fatalf("v must still follow p2 in the hall, but is in %q", space("v"))
	}
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p4"})
	if space("v") != space("p2") || space("v") == Hall {
		t.Fatalf("v must come along into the next talk, but is in %q", space("v"))
	}
	// Leaving the talk oneself ends following.
	do(t, tb, "v", map[string]any{"type": "leaveTalk"})
	if space("v") != Hall || tb.ViewFor("v").You.Follows != "" || space("p2") == Hall {
		t.Fatalf("v must have stopped following, and p2 talk on: v=%q p2=%q", space("v"), space("p2"))
	}

	// Following the game master, v comes along where they go.
	do(t, tb, "v", map[string]any{"type": "follow", "target": "p1"})
	do(t, tb, "p1", map[string]any{"type": "move", "space": space("p2")})
	if space("v") != space("p2") {
		t.Fatalf("v must have come along with the game master, but is in %q", space("v"))
	}
	// Going elsewhere oneself ends it too, and v may go into a talk alone.
	do(t, tb, "p1", map[string]any{"type": "move", "space": Hall})
	do(t, tb, "v", map[string]any{"type": "move", "space": space("p2")})
	if space("v") != space("p2") || tb.ViewFor("v").You.Follows != "" {
		t.Fatalf("v must listen in alone, but is in %q", space("v"))
	}
	if err := applyCmd(t, tb, "v", map[string]any{"type": "move", "space": "nook"}); err == nil {
		t.Error("v must not listen in where nobody is")
	}
	if err := applyCmd(t, tb, "v", map[string]any{"type": "move", "space": ChamberPrefix + "p2"}); err == nil {
		t.Error("v must not go into a chamber by themselves")
	}
	// A room in which only the gallery is left closes for it.
	do(t, tb, "p1", map[string]any{"type": "move", "space": "nook"})
	do(t, tb, "v", map[string]any{"type": "move", "space": "nook"})
	do(t, tb, "p1", map[string]any{"type": "move", "space": Hall})
	if space("v") != Hall {
		t.Fatalf("v must be back in the hall once nobody else is in the nook, but is in %q", space("v"))
	}
	do(t, tb, "v", map[string]any{"type": "move", "space": space("p2")})
	do(t, tb, "p2", map[string]any{"type": "leaveTalk"})
	if space("v") != Hall {
		t.Fatalf("v must be back in the hall once the talk is over, but is in %q", space("v"))
	}
	do(t, tb, "v", map[string]any{"type": "follow", "target": "p4"})
	if space("v") != space("p4") {
		t.Fatalf("v must be with p4, but is in %q", space("v"))
	}
	// Stopping keeps v where they are.
	do(t, tb, "v", map[string]any{"type": "follow", "target": ""})
	if space("v") != space("p4") || tb.ViewFor("v").You.Follows != "" {
		t.Fatalf("v must stay in the talk, but is in %q", space("v"))
	}

	// Once v may no longer see everything, they are back in the hall.
	do(t, tb, "v", map[string]any{"type": "follow", "target": "p4"})
	do(t, tb, "p1", map[string]any{"type": "letSee", "target": "v", "on": false})
	if space("v") != Hall || tb.ViewFor("v").You.Follows != "" {
		t.Fatalf("v must be back in the hall, but is in %q", space("v"))
	}
}
