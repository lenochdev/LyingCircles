// Package room keeps the running games in memory and serialises access to them.
package room

import (
	"cmp"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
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
)

// Options configure a Hub. Zero values mean the defaults.
type Options struct {
	// OnMove is called after somebody may have changed the space.
	OnMove func()
	// MaxRooms is how many rooms can be open at once, 500 by default.
	MaxRooms int
	// IdleTime is how long a room stays without anybody in it, 12 h by default.
	IdleTime time.Duration
	// LobbyTime is the same for rooms without a running game. It is IdleTime by
	// default, because people may open a room hours before they meet.
	LobbyTime time.Duration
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
	if opt.Kinds == nil {
		opt.Kinds = games.All()
	}
	opt.MaxRooms = cmp.Or(opt.MaxRooms, 500)
	opt.IdleTime = cmp.Or(opt.IdleTime, 12*time.Hour)
	opt.LobbyTime = cmp.Or(opt.LobbyTime, opt.IdleTime)
	return &Hub{rooms: map[string]*Room{}, opt: opt}
}

type Room struct {
	Code string
	hub  *Hub

	mu         sync.Mutex
	table      *table.Table
	deadline   *time.Timer         // nil if the game waits for nothing
	tokens     map[[32]byte]string // hash of the token -> person id
	subs       map[*Sub]struct{}
	lastActive time.Time
}

// Sub is one connected client. Dirty receives a value when there is a new view.
type Sub struct {
	// PersonID follows the person who has become somebody else, see
	// table.Handover. Only read it while holding the lock of the room.
	PersonID string
	Dirty    chan struct{}

	greeted bool
	content any // what was sent last
}

// Update is what a client needs to know after something has changed.
type Update struct {
	State json.RawMessage
	// Kinds is only set the first time.
	Kinds []*table.Kind
	// Content is only set when it differs from the one sent last.
	Content any
}

// Create opens a room and returns the token of its first host.
func (h *Hub) Create(hostName string) (*Room, string, error) {
	r := &Room{hub: h, tokens: map[[32]byte]string{}, subs: map[*Sub]struct{}{}, lastActive: time.Now()}
	id := table.NewID()
	var err error
	if r.table, err = table.New(h.opt.Kinds, id, hostName, r.online); err != nil {
		return nil, "", err
	}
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
		idle := len(r.subs) == 0 && now.Sub(r.lastActive) > limit
		if idle && r.deadline != nil {
			r.deadline.Stop()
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
	id := table.NewID()
	if err := r.table.Enter(id, name); err != nil {
		return "", err
	}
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
	id, ok := r.tokens[sha256.Sum256([]byte(token))]
	if !ok || r.table.Person(id) == nil {
		return "", ErrAuth
	}
	return id, nil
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
	if err := r.table.Apply(personID, command); err != nil {
		return err
	}
	r.handOver()
	r.played()
	return nil
}

// handOver lets tokens and clients follow those who have become somebody else.
func (r *Room) handOver() {
	for _, h := range r.table.Handovers() {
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
	r.changed()
	r.hub.opt.OnMove()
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
		if r.deadline != timer {
			return // replaced while waiting for the lock
		}
		r.table.Game().Expire()
		r.played()
	})
	r.deadline = timer
}

func (r *Room) Subscribe(personID string) *Sub {
	r.mu.Lock()
	defer r.mu.Unlock()
	s := &Sub{PersonID: personID, Dirty: make(chan struct{}, 1)}
	r.subs[s] = struct{}{}
	r.changed()
	return s
}

func (r *Room) Unsubscribe(s *Sub) {
	r.mu.Lock()
	defer r.mu.Unlock()
	delete(r.subs, s)
	r.changed()
}

// Snapshot returns what is new for a subscriber. ok is false once the person
// has been removed from the room.
func (r *Room) Snapshot(s *Sub) (u Update, ok bool, err error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if r.table.Person(s.PersonID) == nil {
		return u, false, nil
	}
	if u.State, err = json.Marshal(r.table.ViewFor(s.PersonID)); err != nil {
		return u, true, err
	}
	if !s.greeted {
		s.greeted, u.Kinds = true, r.hub.opt.Kinds
	}
	if cur := r.table.Game().Content(); cur != s.content {
		s.content, u.Content = cur, cur
	}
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
	r.mu.Lock()
	defer r.mu.Unlock()
	if p := r.table.Person(personID); p != nil && !p.Free {
		return p.Name, p.Space, !r.table.Listens(p)
	}
	return "", "", false
}

// changed wakes all clients; a client that is still busy gets one wake-up.
func (r *Room) changed() {
	r.lastActive = time.Now()
	for s := range r.subs {
		select {
		case s.Dirty <- struct{}{}:
		default:
		}
	}
}

func (r *Room) issueToken(personID string) string {
	b := make([]byte, 32)
	rand.Read(b)
	token := base64.RawURLEncoding.EncodeToString(b)
	r.tokens[sha256.Sum256([]byte(token))] = personID
	return token
}

func newCode() string {
	b := make([]byte, codeLen)
	rand.Read(b)
	for i := range b {
		b[i] = codeAlphabet[int(b[i])%len(codeAlphabet)]
	}
	return string(b)
}
