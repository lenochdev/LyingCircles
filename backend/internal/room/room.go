// Package room keeps the running games in memory and serialises access to them.
package room

import (
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"errors"
	"sync"
	"time"

	"lyingcircles.com/internal/game"
	"lyingcircles.com/internal/roleset"
)

const (
	maxRooms = 500
	idleTime = 12 * time.Hour
	// codeAlphabet has 32 characters and avoids look-alikes.
	codeAlphabet = "abcdefghijkmnpqrstuvwxyz23456789"
	codeLen      = 8
)

var (
	ErrNotFound = errors.New("room: not found")
	ErrTooMany  = errors.New("room: too many rooms")
	ErrAuth     = errors.New("room: invalid token")
)

type Hub struct {
	mu    sync.Mutex
	rooms map[string]*Room
	// onMove is called after somebody may have changed the space.
	onMove func()
}

func NewHub(onMove func()) *Hub {
	if onMove == nil {
		onMove = func() {}
	}
	return &Hub{rooms: map[string]*Room{}, onMove: onMove}
}

type Room struct {
	Code string
	hub  *Hub

	mu         sync.Mutex
	game       *game.Game
	tokens     map[[32]byte]string // hash of the token -> person id
	subs       map[*Sub]struct{}
	lastActive time.Time
}

// Sub is one connected client. Dirty receives a value when there is a new view.
type Sub struct {
	PersonID string
	Dirty    chan struct{}
	sentSet  *roleset.Set
}

// Create opens a room and returns the token of its first leader.
func (h *Hub) Create(leaderName string) (*Room, string, error) {
	id := newID()
	g, err := game.New(id, leaderName)
	if err != nil {
		return nil, "", err
	}
	h.mu.Lock()
	defer h.mu.Unlock()
	if len(h.rooms) >= maxRooms {
		return nil, "", ErrTooMany
	}
	code := newCode()
	for h.rooms[code] != nil {
		code = newCode()
	}
	r := &Room{
		Code: code, hub: h, game: g,
		tokens: map[[32]byte]string{}, subs: map[*Sub]struct{}{}, lastActive: time.Now(),
	}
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
		idle := len(r.subs) == 0 && now.Sub(r.lastActive) > idleTime
		r.mu.Unlock()
		if idle {
			delete(h.rooms, code)
		}
	}
}

// Join adds a player and returns the token that identifies them from now on.
func (r *Room) Join(name string) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	id := newID()
	if err := r.game.Join(id, name); err != nil {
		return "", err
	}
	token := r.issueToken(id)
	r.changed()
	return token, nil
}

func (r *Room) Phase() game.Phase {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.game.Phase()
}

// Auth resolves a token to a person who is still part of the game.
func (r *Room) Auth(token string) (string, error) {
	r.mu.Lock()
	defer r.mu.Unlock()
	id, ok := r.tokens[sha256.Sum256([]byte(token))]
	if !ok || !r.game.Has(id) {
		return "", ErrAuth
	}
	return id, nil
}

func (r *Room) Apply(personID string, c game.Command) error {
	r.mu.Lock()
	defer r.mu.Unlock()
	if err := r.game.Apply(personID, c); err != nil {
		return err
	}
	r.changed()
	r.hub.onMove()
	return nil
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

// Snapshot returns the current view. The roleset is only included when it
// differs from the one this subscriber got last. ok is false once the person
// has been removed from the game.
func (r *Room) Snapshot(s *Sub) (v game.View, set *roleset.Set, ok bool) {
	r.mu.Lock()
	defer r.mu.Unlock()
	if !r.game.Has(s.PersonID) {
		return v, nil, false
	}
	if cur := r.game.Roleset(); cur != s.sentSet {
		s.sentSet, set = cur, cur
	}
	online := func(id string) bool {
		for o := range r.subs {
			if o.PersonID == id {
				return true
			}
		}
		return false
	}
	return r.game.ViewFor(s.PersonID, online), set, true
}

// Whereabouts returns the name and the current space of a person.
func (r *Room) Whereabouts(personID string) (name, space string) {
	r.mu.Lock()
	defer r.mu.Unlock()
	return r.game.Name(personID), r.game.SpaceOf(personID)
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

func newID() string {
	b := make([]byte, 9)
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
