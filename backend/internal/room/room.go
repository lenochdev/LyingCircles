// Package room keeps the running games in memory and serialises access to them.
package room

import (
	"bytes"
	"cmp"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"runtime/debug"
	"strings"
	"sync"
	"time"

	"lyingcircles.com/internal/games"
	"lyingcircles.com/internal/table"
)

const (
	// codeAlphabet has 32 characters and avoids look-alikes.
	codeAlphabet = "abcdefghijkmnpqrstuvwxyz23456789"
	codeLen      = 8
)

var (
	ErrNotFound = errors.New("room: not found")
	ErrTooMany  = errors.New("room: too many rooms")
	ErrAuth     = errors.New("room: invalid token")
	// ErrBusy means that somebody has too many connections open already.
	ErrBusy = errors.New("room: too many connections")
)

// maxSubsPerPerson is how many connections one person may have open, such as
// tabs and devices; more come from a client that has run amok.
const maxSubsPerPerson = 8

// Options configure a Hub. Zero values mean the defaults.
type Options struct {
	// OnMove is called after somebody has changed the space, or whatever else
	// decides about their voice, see Place. It must not block.
	OnMove func()
	// MaxRooms is how many rooms can be open at once, 500 by default.
	MaxRooms int
	// IdleTime is how long a room stays without anybody in it, 12 h by default.
	IdleTime time.Duration
	// LobbyTime is the same for rooms without a running game. It is IdleTime by
	// default, because people may open a room hours before they meet.
	LobbyTime time.Duration
	// UnusedTime is the same for rooms nobody has ever connected to, 10 min by
	// default: whoever opens a room is in it at once, so they come from
	// somebody who only fills the server.
	UnusedTime time.Duration
	// Kinds are the games people can pick, all of them by default.
	Kinds []*table.Kind
}

type Hub struct {
	mu    sync.Mutex
	rooms map[string]*Room
	opt   Options
}

func NewHub(opt Options) *Hub {
	if opt.OnMove == nil {
		opt.OnMove = func() {}
	}
	if len(opt.Kinds) == 0 {
		opt.Kinds = games.All()
	}
	opt.MaxRooms = cmp.Or(opt.MaxRooms, 500)
	opt.IdleTime = cmp.Or(opt.IdleTime, 12*time.Hour)
	opt.LobbyTime = cmp.Or(opt.LobbyTime, opt.IdleTime)
	opt.UnusedTime = cmp.Or(opt.UnusedTime, 10*time.Minute)
	return &Hub{rooms: map[string]*Room{}, opt: opt}
}

type Room struct {
	Code string
	hub  *Hub

	mu         sync.Mutex
	table      *table.Table
	deadline   *time.Timer         // nil if the game waits for nothing
	fade       *time.Timer         // nil if there are no messages
	fadeAt     time.Time           // when fade fires
	gone       *time.Timer         // nil unless the hosts are gone, see table.HostAway
	goneAt     time.Time           // when gone fires
	tokens     map[[32]byte]string // hash of the token -> person id
	epochs     map[string]string   // person id -> current occupancy nonce for voice
	subs       map[*Sub]struct{}
	lastActive time.Time
	closed     bool
	used       bool   // somebody has connected
	places     string // where everybody was heard, see voicePlaces
}

// Sub is one connected client. Dirty receives a value when there is a new view.
type Sub struct {
	// PersonID follows the person who has become somebody else, see
	// table.Handover. Only read it while holding the lock of the room.
	PersonID string
	Dirty    chan struct{}

	greeted bool
	content any             // what the game gave last
	sent    [32]byte        // hash of the content that was sent last
	state   json.RawMessage // what was sent last
}

// Update is what a client needs to know after something has changed. It is
// empty if nothing has changed for this client.
type Update struct {
	State json.RawMessage
	// Kinds is only set the first time.
	Kinds []*table.Kind
	// Content is only set when it differs from the one sent last.
	Content any
}

// Create opens a room and returns the token of its first host.
func (h *Hub) Create(hostName string) (*Room, string, error) {
	r := &Room{hub: h, tokens: map[[32]byte]string{}, epochs: map[string]string{}, subs: map[*Sub]struct{}{}, lastActive: time.Now()}
	id := table.NewID()
	var err error
	if r.table, err = table.New(h.opt.Kinds, id, hostName, r.online); err != nil {
		return nil, "", err
	}
	r.epochs[id] = newEpoch()
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.rooms) >= h.opt.MaxRooms {
		return nil, "", ErrTooMany
	}
	code := newCode()
	for h.rooms[code] != nil {
		code = newCode()
	}
	r.Code = code
	h.rooms[code] = r
	return r, r.issueToken(id), nil
}

func (h *Hub) Get(code string) (*Room, error) {
	h.mu.Lock()
	defer h.mu.Unlock()
	if r := h.rooms[code]; r != nil {
		return r, nil
	}
	return nil, ErrNotFound
}

// Stats are how many rooms are open and how many people play in them right
// now, for the start page. They tell nothing about any one room.
type Stats struct {
	// Rooms counts the rooms somebody is connected to.
	Rooms int `json:"rooms"`
	// Players counts those connected who sit at a table or lead a game, not
	// those who only watch from the gallery.
	Players int `json:"players"`
}

// Stats counts the open rooms and the players connected to them.
func (h *Hub) Stats() Stats {
	h.mu.Lock()
	rooms := make([]*Room, 0, len(h.rooms))
	for _, r := range h.rooms {
		rooms = append(rooms, r)
	}
	h.mu.Unlock()
	var st Stats
	for _, r := range rooms {
		r.mu.Lock()
		open, players := false, map[string]bool{}
		if !r.closed {
			for s := range r.subs {
				open = true
				if p := r.table.Person(s.PersonID); p != nil && !r.table.InGallery(p) {
					players[p.ID] = true
				}
			}
		}
		r.mu.Unlock()
		if open {
			st.Rooms++
		}
		st.Players += len(players)
	}
	return st
}

// Sweep removes rooms nobody has used for a while.
func (h *Hub) Sweep(now time.Time) {
	h.mu.Lock()
	defer h.mu.Unlock()
	for code, r := range h.rooms {
		r.mu.Lock()
		limit := h.opt.IdleTime
		if r.table.Stage() != table.Running {
			limit = h.opt.LobbyTime
		}
		if !r.used {
			limit = min(limit, h.opt.UnusedTime)
		}
		idle := len(r.subs) == 0 && now.Sub(r.lastActive) > limit
		if idle {
			r.closed = true
			if r.deadline != nil {
				r.deadline.Stop()
				r.deadline = nil
			}
			if r.fade != nil {
				r.fade.Stop()
				r.fade = nil
			}
			if r.gone != nil {
				r.gone.Stop()
				r.gone = nil
			}
		}
		r.mu.Unlock()
		if idle {
			delete(h.rooms, code)
		}
	}
}

// Join lets a person into the gallery and returns the token that identifies
// them from now on.
func (r *Room) Join(name string) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed {
		return "", ErrNotFound
	}
	id := table.NewID()
	if err := r.table.Enter(id, name); err != nil {
		return "", err
	}
	r.epochs[id] = newEpoch()
	token := r.issueToken(id)
	r.changed()
	return token, nil
}

func (r *Room) Stage() table.Stage {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.table.Stage()
}

// Joinable reports whether there is room for somebody new.
func (r *Room) Joinable() bool {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.table.Open()
}

// Auth resolves a token to a person who is still part of the room.
func (r *Room) Auth(token string) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.authLocked(token)
}

func (r *Room) authLocked(token string) (string, error) {
	if r.closed {
		return "", ErrNotFound
	}
	id, ok := r.tokens[sha256.Sum256([]byte(token))]
	p := r.table.Person(id)
	if !ok || p == nil || p.Free {
		return "", ErrAuth
	}
	return id, nil
}

// SubscribeToken verifies token and registers a subscriber atomically so a
// concurrent stand/takeOver cannot leave the client bound to a free or other seat.
func (r *Room) SubscribeToken(token string) (*Sub, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	id, err := r.authLocked(token)
	if err != nil {
		return nil, err
	}
	n := 0
	for s := range r.subs {
		if s.PersonID == id {
			n++
		}
	}
	if n >= maxSubsPerPerson {
		return nil, ErrBusy
	}
	s := &Sub{PersonID: id, Dirty: make(chan struct{}, 1)}
	r.subs[s] = struct{}{}
	r.used = true
	r.table.Away(id, time.Time{})
	r.changed()
	return s, nil
}

// Place is where somebody is heard: their space, whether they speak there, and
// the space whose voice room they keep without being there, see table.Lingers.
type Place struct {
	ID, Name, Space, Linger string
	Speaks                  bool
	// Epoch binds voice tokens to the current occupancy of a seat.
	Epoch string
}

// WhereaboutsToken verifies token and returns the person's current voice
// place atomically.
func (r *Room) WhereaboutsToken(token string) (Place, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	id, err := r.authLocked(token)
	if err != nil {
		return Place{}, err
	}
	return r.placeLocked(r.table.Person(id)), nil
}

func (r *Room) placeLocked(p *table.Person) Place {
	return Place{
		ID: p.ID, Name: p.Name, Space: p.Space, Linger: r.table.Lingers(p),
		Speaks: !r.table.Listens(p), Epoch: r.epochs[p.ID],
	}
}

func (r *Room) Apply(personID string, command json.RawMessage) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.apply(personID, command)
}

// Act runs a command for a client, who may have become somebody else since it
// connected.
func (r *Room) Act(s *Sub, command json.RawMessage) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.apply(s.PersonID, command)
}

func (r *Room) apply(personID string, command json.RawMessage) error {
	if r.closed {
		return ErrNotFound
	}
	if err := r.table.Apply(personID, command); err != nil {
		return err
	}
	r.handOver()
	r.prune()
	r.played()
	return nil
}

// prune drops tokens and voice epochs for people who are no longer active.
func (r *Room) prune() {
	for key, id := range r.tokens {
		if p := r.table.Person(id); p == nil || p.Free {
			delete(r.tokens, key)
		}
	}
	for id := range r.epochs {
		if p := r.table.Person(id); p == nil || p.Free {
			delete(r.epochs, id)
		}
	}
}

// handOver lets tokens and clients follow those who have become somebody else.
func (r *Room) handOver() {
	for _, h := range r.table.Handovers() {
		delete(r.epochs, h.From)
		r.epochs[h.To] = newEpoch()
		for key, id := range r.tokens {
			if id == h.From {
				r.tokens[key] = h.To
			}
		}
		for s := range r.subs {
			if s.PersonID == h.From {
				s.PersonID = h.To
			}
		}
	}
}

// played follows up on a change of the game, which may have moved people or
// set another deadline.
func (r *Room) played() {
	if r.closed {
		return
	}
	r.changed()
	if places := r.voicePlaces(); places != r.places {
		r.places = places
		r.hub.opt.OnMove()
	}
	if r.deadline != nil {
		r.deadline.Stop()
		r.deadline = nil
	}
	at := r.table.Game().Deadline()
	if at.IsZero() {
		return
	}
	var timer *time.Timer
	timer = time.AfterFunc(time.Until(at), func() {
		r.mu.Lock()
		defer r.mu.Unlock()
		defer func() {
			if rec := recover(); rec != nil {
				slog.Error("panic in game deadline", "room", r.Code, "err", rec, "stack", string(debug.Stack()))
			}
		}()
		if r.closed || r.deadline != timer {
			return // replaced or swept while waiting for the lock
		}
		r.table.TimeUp()
		r.played()
	})
	r.deadline = timer
}

// voicePlaces sums up where everybody is heard, so that voice is only checked
// again when that has changed, not after every message or note.
func (r *Room) voicePlaces() string {
	var b strings.Builder
	for _, p := range r.table.Everybody() {
		if p.Free {
			continue
		}
		at := r.placeLocked(p)
		fmt.Fprintf(&b, "%s %s %s %t %s\n", at.ID, at.Space, at.Linger, at.Speaks, at.Epoch)
	}
	return b.String()
}

func (r *Room) Subscribe(personID string) *Sub {
	r.mu.Lock()
	defer r.mu.Unlock()
	s := &Sub{PersonID: personID, Dirty: make(chan struct{}, 1)}
	if r.closed {
		s.Dirty <- struct{}{}
		return s
	}
	r.subs[s] = struct{}{}
	r.used = true
	r.table.Away(personID, time.Time{})
	r.changed()
	return s
}

func (r *Room) Unsubscribe(s *Sub) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.subs, s)
	if !r.online(s.PersonID) {
		r.table.Away(s.PersonID, time.Now())
	}
	r.changed()
}

// Snapshot returns what is new for a subscriber. ok is false once the person
// has been removed from the room.
func (r *Room) Snapshot(s *Sub) (u Update, ok bool, err error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed {
		return u, false, nil
	}
	p := r.table.Person(s.PersonID)
	if p == nil || p.Free {
		return u, false, nil
	}
	state, err := json.Marshal(r.table.ViewFor(s.PersonID))
	if err != nil {
		return u, true, err
	}
	if !s.greeted {
		s.greeted, u.Kinds = true, r.hub.opt.Kinds
	}
	// Content that the game has made anew is only sent if it differs from
	// what this client has, for the same reason as below.
	if cur := r.table.Game().Content(p); cur != s.content {
		s.content = cur
		if cur != nil {
			raw, err := json.Marshal(cur)
			if err != nil {
				return u, true, err
			}
			if sum := sha256.Sum256(raw); sum != s.sent {
				s.sent, u.Content = sum, json.RawMessage(raw)
			}
		}
	}
	// The same state is not sent again: that something arrives at all would
	// tell that something happened, such as somebody being woken at night.
	if u.Kinds == nil && u.Content == nil && bytes.Equal(state, s.state) {
		return u, true, nil
	}
	s.state, u.State = state, state
	return u, true, nil
}

func (r *Room) online(id string) bool {
	for s := range r.subs {
		if s.PersonID == id {
			return true
		}
	}
	return false
}

// Whereabouts returns the name and the current space of a person, and whether
// they may speak there. Free seats are nowhere, as nobody sits there.
func (r *Room) Whereabouts(personID string) (name, space string, speaks bool) {
	p := r.WhereaboutsEpoch(personID)
	return p.Name, p.Space, p.Speaks
}

// WhereaboutsEpoch is the whole voice place of a person, with the space they
// linger in and the current occupancy epoch. It is empty for nobody.
func (r *Room) WhereaboutsEpoch(personID string) Place {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.closed {
		return Place{}
	}
	if p := r.table.Person(personID); p != nil && !p.Free {
		return r.placeLocked(p)
	}
	return Place{}
}

// changed wakes all clients; a client that is still busy gets one wake-up.
func (r *Room) changed() {
	r.lastActive = time.Now()
	r.notify()
	r.scheduleFade()
	r.scheduleGone()
}

// notify tells every client that its view may have changed.
func (r *Room) notify() {
	for s := range r.subs {
		select {
		case s.Dirty <- struct{}{}:
		default:
		}
	}
}

// scheduleFade sets the timer for when the oldest message disappears, see
// table.MessageLife. Messages fading do not count as activity: a room
// nobody uses is still swept.
// scheduleGone sets the timer for when the hosts have been gone long enough
// for anybody to take over the room: then everybody learns that they may.
func (r *Room) scheduleGone() {
	at := r.table.HostsGoneAt()
	if r.closed || at.Equal(r.goneAt) {
		return
	}
	if r.gone != nil {
		r.gone.Stop()
		r.gone = nil
	}
	r.goneAt = at
	if at.IsZero() {
		return
	}
	var timer *time.Timer
	timer = time.AfterFunc(time.Until(at), func() {
		r.mu.Lock()
		defer r.mu.Unlock()
		if r.closed || r.gone != timer {
			return // replaced or swept while waiting for the lock
		}
		r.gone = nil
		r.notify() // waiting is no activity, so the room is still swept
	})
	r.gone = timer
}

func (r *Room) scheduleFade() {
	at := r.table.NextFade()
	if r.closed || at.Equal(r.fadeAt) {
		return
	}
	if r.fade != nil {
		r.fade.Stop()
		r.fade = nil
	}
	r.fadeAt = at
	if at.IsZero() {
		return
	}
	var timer *time.Timer
	timer = time.AfterFunc(time.Until(at), func() {
		r.mu.Lock()
		defer r.mu.Unlock()
		if r.closed || r.fade != timer {
			return // replaced or swept while waiting for the lock
		}
		r.fade, r.fadeAt = nil, time.Time{}
		r.table.Fade(time.Now())
		r.notify()
		r.scheduleFade()
	})
	r.fade = timer
}

func (r *Room) issueToken(personID string) string {
	b := make([]byte, 32)
	rand.Read(b)
	token := base64.RawURLEncoding.EncodeToString(b)
	r.tokens[sha256.Sum256([]byte(token))] = personID
	return token
}

func newEpoch() string {
	b := make([]byte, 16)
	rand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

func newCode() string {
	b := make([]byte, codeLen)
	rand.Read(b)
	for i := range b {
		b[i] = codeAlphabet[int(b[i])%len(codeAlphabet)]
	}
	return string(b)
}
