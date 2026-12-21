package room

import (
	"bytes"
	"encoding/json"
	"testing"
	"testing/synctest"
	"time"

	"lyingcircles.com/internal/table"
	"lyingcircles.com/internal/text"
)

func host(r *Room) string {
	for _, id := range r.tokens {
		if r.table.Person(id).Host {
			return id
		}
	}
	return ""
}

// clock is a game that only counts how often its deadline has passed.
type clock struct {
	table.Base
	table *table.Table
	next  time.Time
	ticks int
}

func (c *clock) Start() error { c.next = time.Now().Add(time.Minute); return nil }
func (c *clock) Apply(*table.Person, json.RawMessage) error {
	c.next = time.Now().Add(time.Hour)
	return nil
}
func (c *clock) View(*table.Person) any { return c.ticks }
func (c *clock) Deadline() time.Time    { return c.next }
func (c *clock) Expire() {
	c.ticks++
	c.next = c.next.Add(time.Minute)
	if c.ticks == 2 {
		c.next = time.Time{}
		c.table.End()
	}
}

func TestDeadlines(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		var game *clock
		moves := 0
		h := NewHub(Options{OnMove: func() { moves++ }, Kinds: []*table.Kind{{
			ID: "clock", Min: 1, Max: 5, New: func(t *table.Table) table.Game {
				t.SetSpaces(table.Space{ID: table.Hall, Name: text.Same("Hall")})
				game = &clock{table: t}
				return game
			},
		}}})
		r, _, err := h.Create("Uhr")
		if err != nil {
			t.Fatal(err)
		}
		apply := func(c string) {
			t.Helper()
			if err := r.Apply(host(r), json.RawMessage(c)); err != nil {
				t.Fatal(err)
			}
		}
		sub := r.Subscribe(host(r))
		apply(`{"type":"start"}`)
		<-sub.Dirty
		moves = 0

		time.Sleep(59 * time.Second)
		apply(`{"type":"later"}`) // replaces the deadline
		<-sub.Dirty
		time.Sleep(59 * time.Minute)
		synctest.Wait()
		if game.ticks != 0 {
			t.Fatal("the old deadline must not count any more")
		}
		time.Sleep(time.Minute + time.Second)
		synctest.Wait()
		select {
		case <-sub.Dirty:
		default:
			t.Error("clients must be told when a deadline has passed")
		}
		time.Sleep(10 * time.Minute)
		synctest.Wait()
		// Nobody went anywhere, so voice has nothing to check.
		if game.ticks != 2 || r.Stage() != table.Ended || moves != 0 {
			t.Errorf("ticks %d, stage %s, moves %d", game.ticks, r.Stage(), moves)
		}
	})
}

func TestVoiceIsCheckedWhenSomebodyMoves(t *testing.T) {
	moves := 0
	h := NewHub(Options{OnMove: func() { moves++ }, Kinds: []*table.Kind{{
		ID: "clock", Min: 1, Max: 5, New: func(t *table.Table) table.Game {
			t.SetSpaces(table.Space{ID: table.Hall, Name: text.Same("Hall")},
				table.Space{ID: "garden", Name: text.Same("Garden")})
			return &clock{table: t}
		},
	}}})
	r, _, err := h.Create("Uhr")
	if err != nil {
		t.Fatal(err)
	}
	apply := func(c string) {
		t.Helper()
		if err := r.Apply(host(r), json.RawMessage(c)); err != nil {
			t.Fatal(err)
		}
	}
	apply(`{"type":"start"}`)
	moves = 0
	apply(`{"type":"later"}`)
	if moves != 0 {
		t.Errorf("a command that moves nobody checks voice %d times", moves)
	}
	apply(`{"type":"move","space":"garden"}`)
	if moves != 1 {
		t.Errorf("a move checks voice %d times", moves)
	}
}

func TestSweep(t *testing.T) {
	h := NewHub(Options{MaxRooms: 3, IdleTime: time.Hour, LobbyTime: 10 * time.Minute})
	create := func() *Room {
		t.Helper()
		r, _, err := h.Create("Leitung")
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	abandoned, running, used := create(), create(), create()
	if _, _, err := h.Create("Zu viel"); err != ErrTooMany {
		t.Errorf("fourth room: %v", err)
	}

	token, err := running.Join("Ada")
	if err != nil {
		t.Fatal(err)
	}
	ada, err := running.Auth(token)
	if err != nil {
		t.Fatal(err)
	}
	if err := running.Apply(ada, json.RawMessage(`{"type":"sit","seat":0}`)); err != nil {
		t.Fatal(err)
	}
	// The other seats would need roles.
	for _, c := range []string{`{"type":"setSeats","count":1}`, `{"type":"deal","roles":["chronist"]}`, `{"type":"handOut"}`, `{"type":"start"}`} {
		if err := running.Apply(host(running), json.RawMessage(c)); err != nil {
			t.Fatal(err)
		}
	}
	running.Unsubscribe(running.Subscribe(ada))
	used.Subscribe("somebody")

	has := func(r *Room) bool { _, err := h.Get(r.Code); return err == nil }
	h.Sweep(time.Now().Add(9 * time.Minute))
	if !has(abandoned) {
		t.Error("a new room must stay for a while")
	}
	h.Sweep(time.Now().Add(11 * time.Minute))
	if has(abandoned) || !has(running) || !has(used) {
		t.Errorf("after 11 min: abandoned %v, running %v, used %v", has(abandoned), has(running), has(used))
	}
	h.Sweep(time.Now().Add(2 * time.Hour))
	if has(running) || !has(used) {
		t.Errorf("after 2 h: running %v, used %v", has(running), has(used))
	}
}

func TestRoomsNobodyConnectedToGoSooner(t *testing.T) {
	h := NewHub(Options{})
	unused, _, err := h.Create("Leitung")
	if err != nil {
		t.Fatal(err)
	}
	left, token, err := h.Create("Leitung")
	if err != nil {
		t.Fatal(err)
	}
	s, err := left.SubscribeToken(token)
	if err != nil {
		t.Fatal(err)
	}
	left.Unsubscribe(s)
	h.Sweep(time.Now().Add(11 * time.Minute))
	if _, err := h.Get(unused.Code); err == nil {
		t.Error("a room nobody ever came into is kept")
	}
	if _, err := h.Get(left.Code); err != nil {
		t.Error("a room its host has left for now is gone")
	}
}

func TestConnectionsPerPersonAreLimited(t *testing.T) {
	h := NewHub(Options{})
	r, token, err := h.Create("Leitung")
	if err != nil {
		t.Fatal(err)
	}
	var subs []*Sub
	for range maxSubsPerPerson {
		s, err := r.SubscribeToken(token)
		if err != nil {
			t.Fatal(err)
		}
		subs = append(subs, s)
	}
	if _, err := r.SubscribeToken(token); err != ErrBusy {
		t.Fatalf("one connection too many: %v", err)
	}
	r.Unsubscribe(subs[0])
	if _, err := r.SubscribeToken(token); err != nil {
		t.Errorf("after one has closed: %v", err)
	}
}

func TestTokensFollowWhoSitsWhere(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		h := NewHub(Options{Kinds: []*table.Kind{{
			ID: "clock", Min: 1, Max: 5, New: func(t *table.Table) table.Game {
				t.SetSpaces(table.Space{ID: table.Hall, Name: text.Same("Hall")})
				return &clock{table: t}
			},
		}}})
		r, _, err := h.Create("Host")
		if err != nil {
			t.Fatal(err)
		}
		join := func(name string) (token, id string) {
			t.Helper()
			token, err := r.Join(name)
			if err != nil {
				t.Fatal(err)
			}
			if id, err = r.Auth(token); err != nil {
				t.Fatal(err)
			}
			return token, id
		}
		apply := func(id, c string) {
			t.Helper()
			if err := r.Apply(id, json.RawMessage(c)); err != nil {
				t.Fatal(err)
			}
		}
		adaToken, ada := join("Ada")
		if _, space, speaks := r.Whereabouts(ada); space != table.Hall || speaks {
			t.Error("in the lobby too the gallery only listens in the hall")
		}
		apply(ada, `{"type":"sit","seat":1}`)
		if _, _, speaks := r.Whereabouts(ada); !speaks {
			t.Error("whoever sits down speaks")
		}
		apply(host(r), `{"type":"start"}`)
		sub := r.Subscribe(ada)
		defer r.Unsubscribe(sub)

		if err := r.Act(sub, json.RawMessage(`{"type":"stand"}`)); err != nil {
			t.Fatal(err)
		}
		watcher, err := r.Auth(adaToken)
		if err != nil || watcher == ada || sub.PersonID != watcher {
			t.Fatalf("Ada must go on as somebody new: %s, %v", watcher, err)
		}
		if _, space, _ := r.Whereabouts(ada); space != "" {
			t.Error("nobody speaks for a free seat")
		}
		if _, space, speaks := r.Whereabouts(watcher); space != table.Hall || speaks {
			t.Error("during a game the gallery only listens")
		}

		boToken, bo := join("Bo")
		apply(bo, `{"type":"takeOver","target":"`+ada+`"}`)
		if id, err := r.Auth(boToken); err != nil || id != ada {
			t.Errorf("Bo must play on in the seat of Ada: %s, %v", id, err)
		}
		if _, err := r.Auth(adaToken); err != nil {
			t.Error("Ada stays in the gallery")
		}
	})
}

// A client only hears from the room when its view has changed: when something
// arrives at all could tell that somebody is woken at night.
func TestUnchangedViewsAreNotSent(t *testing.T) {
	h := NewHub(Options{})
	r, _, err := h.Create("Host")
	if err != nil {
		t.Fatal(err)
	}
	sub := r.Subscribe(host(r))
	defer r.Unsubscribe(sub)
	if u, ok, err := r.Snapshot(sub); !ok || err != nil || u.State == nil {
		t.Fatalf("the first view must be sent: %v %v", ok, err)
	}
	if u, ok, err := r.Snapshot(sub); !ok || err != nil || u.State != nil {
		t.Fatalf("the same view must not be sent again: %s", u.State)
	}
	if _, err := r.Join("Ada"); err != nil {
		t.Fatal(err)
	}
	if u, _, _ := r.Snapshot(sub); u.State == nil {
		t.Fatal("a changed view must be sent")
	}
}

// Messages disappear for everybody after a while, without keeping the room
// from being swept.
func TestMessagesFade(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		h := NewHub(Options{})
		r, _, err := h.Create("Host")
		if err != nil {
			t.Fatal(err)
		}
		if _, err := r.Join("Ada"); err != nil {
			t.Fatal(err)
		}
		var ada string
		for _, id := range r.tokens {
			if r.table.Person(id).Name == "Ada" {
				ada = id
			}
		}
		sub := r.Subscribe(host(r))
		write := func(text string) {
			t.Helper()
			if err := r.Apply(ada, json.RawMessage(`{"type":"sendGallery","text":"`+text+`"}`)); err != nil {
				t.Fatal(err)
			}
			<-sub.Dirty
		}
		gallery := func() int {
			r.mu.Lock()
			defer r.mu.Unlock()
			return len(r.table.ViewFor(ada).Gallery)
		}
		write("first")
		time.Sleep(2 * time.Minute)
		write("second")
		active := r.lastActive

		time.Sleep(table.MessageLife - 2*time.Minute + time.Second)
		synctest.Wait()
		if n := gallery(); n != 1 {
			t.Fatalf("only the first message must be gone, %d left", n)
		}
		select {
		case <-sub.Dirty:
		default:
			t.Error("clients must be told when a message is gone")
		}
		time.Sleep(2 * time.Minute)
		synctest.Wait()
		if n := gallery(); n != 0 || r.fade != nil {
			t.Fatalf("all messages must be gone: %d left, timer %v", n, r.fade)
		}
		if !r.lastActive.Equal(active) {
			t.Error("messages fading are no activity")
		}
		r.Unsubscribe(sub)
	})
}

// reborn is a game that makes its content anew every time, as games do that
// make it for each viewer.
type reborn struct {
	table.Base
	text string
}

func (g *reborn) Start() error                               { return nil }
func (g *reborn) Apply(*table.Person, json.RawMessage) error { return nil }
func (g *reborn) View(*table.Person) any                     { return nil }
func (g *reborn) Content(*table.Person) any                  { return &struct{ Text string }{g.text} }

// Content is only sent when it is new to the client: that it arrives at all
// would tell that something has changed, such as at night.
func TestTheSameContentIsNotSentAgain(t *testing.T) {
	var game *reborn
	h := NewHub(Options{Kinds: []*table.Kind{{
		ID: "reborn", Min: 1, Max: 5, New: func(t *table.Table) table.Game {
			t.SetSpaces(table.Space{ID: table.Hall, Name: text.Same("Hall")})
			game = &reborn{text: "old"}
			return game
		},
	}}})
	r, _, err := h.Create("Ada")
	if err != nil {
		t.Fatal(err)
	}
	sub := r.Subscribe(host(r))
	snapshot := func() Update {
		t.Helper()
		u, ok, err := r.Snapshot(sub)
		if !ok || err != nil {
			t.Fatal(ok, err)
		}
		return u
	}
	if u := snapshot(); u.Content == nil {
		t.Fatal("the first view must come with the content")
	}
	if u := snapshot(); u.State != nil || u.Content != nil {
		t.Errorf("nothing new, but sent %s and %v", u.State, u.Content)
	}
	game.text = "new"
	if u := snapshot(); u.Content == nil || u.State == nil {
		t.Error("new content must be sent")
	}
}

func TestEverybodyLearnsWhenTheHostsAreGone(t *testing.T) {
	synctest.Test(t, func(t *testing.T) {
		h := NewHub(Options{})
		r, token, err := h.Create("Leitung")
		if err != nil {
			t.Fatal(err)
		}
		hs, err := r.SubscribeToken(token)
		if err != nil {
			t.Fatal(err)
		}
		ada, err := r.Join("Ada")
		if err != nil {
			t.Fatal(err)
		}
		as, err := r.SubscribeToken(ada)
		if err != nil {
			t.Fatal(err)
		}
		r.Unsubscribe(hs)
		<-as.Dirty
		time.Sleep(table.HostAway - time.Second)
		synctest.Wait()
		select {
		case <-as.Dirty:
			t.Error("too early")
		default:
		}
		time.Sleep(2 * time.Second)
		synctest.Wait()
		select {
		case <-as.Dirty:
		default:
			t.Fatal("nobody learns that the host is gone")
		}
		u, _, err := r.Snapshot(as)
		if err != nil || !bytes.Contains(u.State, []byte(`"mayLead":true`)) {
			t.Fatalf("Ada may not take over: %s %v", u.State, err)
		}
		if err := r.Act(as, json.RawMessage(`{"type":"claimHost"}`)); err != nil {
			t.Error(err)
		}
	})
}

func TestStats(t *testing.T) {
	h := NewHub(Options{})
	create := func() *Room {
		t.Helper()
		r, _, err := h.Create("Leitung")
		if err != nil {
			t.Fatal(err)
		}
		return r
	}
	join := func(r *Room, name string) string {
		t.Helper()
		token, err := r.Join(name)
		if err != nil {
			t.Fatal(err)
		}
		id, err := r.Auth(token)
		if err != nil {
			t.Fatal(err)
		}
		return id
	}
	if st := h.Stats(); st != (Stats{}) {
		t.Errorf("no rooms: %+v", st)
	}

	playing, watched, empty := create(), create(), create()
	ada := join(playing, "Ada")
	if err := playing.Apply(ada, json.RawMessage(`{"type":"sit","seat":0}`)); err != nil {
		t.Fatal(err)
	}
	gone := playing.Subscribe(join(playing, "Gast"))
	playing.Subscribe(ada)
	playing.Subscribe(ada) // a second tab
	leader := host(playing)
	playing.Subscribe(leader)
	watched.Subscribe(join(watched, "Zuschauerin"))
	join(empty, "Nie da")

	// The host of the first game leads it, so they play too.
	if !playing.table.Leads(playing.table.Person(leader)) {
		t.Fatal("the host does not lead the first game")
	}
	if st := h.Stats(); st != (Stats{Rooms: 2, Players: 2}) {
		t.Errorf("stats: %+v, want 2 rooms with 2 players", st)
	}
	playing.Unsubscribe(gone)
	watched.mu.Lock()
	watched.closed = true
	watched.mu.Unlock()
	if st := h.Stats(); st != (Stats{Rooms: 1, Players: 2}) {
		t.Errorf("stats after leaving: %+v, want 1 room with 2 players", st)
	}
}
