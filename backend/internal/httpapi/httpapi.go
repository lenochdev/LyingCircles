// Package httpapi exposes rooms over HTTP and WebSocket.
package httpapi

import (
	"context"
	"encoding/json"
	"errors"
	"io/fs"
	"log/slog"
	"mime"
	"net/http"
	"runtime/debug"
	"slices"
	"strings"
	"sync"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"lyingcircles.com/internal/limit"
	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/room"
	"lyingcircles.com/internal/script"
	"lyingcircles.com/internal/table"
	"lyingcircles.com/internal/text"
	"lyingcircles.com/internal/voice"
)

const (
	maxBody    = 4 << 10
	maxCommand = 512 << 10 // a role set has to fit
	// A script of another game comes with the files that describe its roles.
	maxScriptBody  = 4 << 20
	maxScriptFiles = 10
	writeTimeout   = 10 * time.Second
	pingInterval   = 25 * time.Second

	// Close codes the client reacts to by not reconnecting.
	closeAuth    websocket.StatusCode = 4001
	closeRemoved websocket.StatusCode = 4002
)

type API struct {
	hub   *room.Hub
	voice *voice.Server // nil if voice is not configured
	// sockets counts the open connections of each address.
	sockets *limit.Counter

	// statsMu guards the numbers of the start page, counted at most every
	// statsAge.
	statsMu sync.Mutex
	stats   room.Stats
	statsAt time.Time
}

// statsAge is how long the numbers of the start page are kept before they are
// counted again, so that many start pages do not lock every room.
const statsAge = 5 * time.Second

// How often one address may ask for something, see limit: how many times at
// once, and after how long once more. Everybody behind the same router shares
// an address, so a whole round may come from one; this machine is not limited.
var (
	roomLimit   = limit.New(10, 30*time.Second)
	joinLimit   = limit.New(30, 2*time.Second)
	voiceLimit  = limit.New(120, 250*time.Millisecond) // every change of space
	socketLimit = limit.New(60, time.Second)
	scriptLimit = limit.New(30, 2*time.Second) // every file added or taken away
)

const (
	maxSockets        = 10000
	maxSocketsPerAddr = 100
	// What one connection may send: a burst of commands, then one per tick.
	commandBurst = 200
	commandTick  = 50 * time.Millisecond
)

// New returns the handler for everything. static may be nil in development.
func New(hub *room.Hub, v *voice.Server, static fs.FS) http.Handler {
	a := &API{hub: hub, voice: v, sockets: limit.NewCounter(maxSockets, maxSocketsPerAddr)}
	mux := http.NewServeMux()
	mux.HandleFunc("GET /healthz", func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(http.StatusNoContent) })
	mux.HandleFunc("GET /api/catalog", a.catalog)
	mux.HandleFunc("GET /api/stats", a.counts)
	mux.HandleFunc("POST /api/scripts", limited(scriptLimit, a.script))
	mux.HandleFunc("POST /api/rooms", limited(roomLimit, a.create))
	mux.HandleFunc("GET /api/rooms/{code}", a.info)
	mux.HandleFunc("POST /api/rooms/{code}/players", limited(joinLimit, a.join))
	mux.HandleFunc("POST /api/rooms/{code}/voice", limited(voiceLimit, a.joinVoice))
	mux.HandleFunc("GET /api/rooms/{code}/ws", limited(socketLimit, a.connect))
	mux.HandleFunc("/api/", func(w http.ResponseWriter, _ *http.Request) {
		Fail(w, http.StatusNotFound, text.Key("server.http.notFound"))
	})
	if v != nil {
		proxy := v.Proxy(VoiceAllowed(hub))
		mux.Handle("/rtc", proxy)
		mux.Handle("/rtc/", proxy)
	} else {
		noVoice := func(w http.ResponseWriter, _ *http.Request) {
			Fail(w, http.StatusServiceUnavailable, text.Key("server.http.noVoice"))
		}
		mux.HandleFunc("/rtc", noVoice)
		mux.HandleFunc("/rtc/", noVoice)
	}
	if static != nil {
		mux.Handle("/", SPA(static))
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		h := w.Header()
		h.Set("X-Content-Type-Options", "nosniff")
		h.Set("Referrer-Policy", "no-referrer")
		h.Set("X-Frame-Options", "DENY")
		h.Set("Content-Security-Policy", contentPolicy(r))
		if r.TLS != nil {
			h.Set("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
		}
		mux.ServeHTTP(w, r)
	})
}

// contentPolicy is what the page may load and run: only its own scripts, and
// no page may show it in a frame. Pictures may come from anywhere, as role
// sets link their own. The texts need eval: their compiler (messageformat)
// turns every message into a function. Angular adds the styles of its
// components inline. The WebSockets for the room and LiveKit go to the same
// host, which older browsers do not count as 'self'.
func contentPolicy(r *http.Request) string {
	sockets := ""
	if validHost(r.Host) {
		sockets = " wss://" + r.Host
		if r.TLS == nil {
			sockets += " ws://" + r.Host
		}
	}
	return "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; " +
		"img-src 'self' data: blob: https: http:; media-src 'self' blob: mediastream:; " +
		"connect-src 'self'" + sockets + "; font-src 'self'; worker-src 'self' blob:; " +
		"object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'"
}

// validHost tells whether host can go into the policy as it is: a name or an
// address with a port, nothing that ends the directive.
func validHost(host string) bool {
	if host == "" || len(host) > 255 {
		return false
	}
	for _, c := range host {
		ok := c >= 'a' && c <= 'z' || c >= 'A' && c <= 'Z' || c >= '0' && c <= '9' ||
			strings.ContainsRune(".-:[]", c)
		if !ok {
			return false
		}
	}
	return true
}

// VoiceAllowed tells voice who may be in which of its rooms: whoever is in
// the space of that room, or lingers there, with the token of their current
// seat, see room.Place.
func VoiceAllowed(hub *room.Hub) voice.Allowed {
	return func(name, identity, metadata string) (in, speaks bool) {
		code, space, ok := voice.SplitRoomName(name)
		if !ok {
			return true, true // not one of our rooms
		}
		r, err := hub.Get(code)
		if err != nil {
			return false, false
		}
		p := r.WhereaboutsEpoch(identity)
		at := p.Space == space || p.Linger == space
		return at && p.Epoch != "" && metadata == p.Epoch, p.Speaks
	}
}

// limited answers 429 to whoever asks more often than l allows.
func limited(l *limit.Limiter, h http.HandlerFunc) http.HandlerFunc {
	return func(w http.ResponseWriter, r *http.Request) {
		if key, ok := limit.Key(r.RemoteAddr); ok && !l.Allow(key) {
			w.Header().Set("Retry-After", "10")
			Fail(w, http.StatusTooManyRequests, text.Key("server.http.tooMany"))
			return
		}
		h(w, r)
	}
}

type session struct {
	Code  string `json:"code"`
	Token string `json:"token"`
}

type nameRequest struct {
	Name string `json:"name"`
}

func (a *API) create(w http.ResponseWriter, r *http.Request) {
	var in nameRequest
	if !read(w, r, &in) {
		return
	}
	rm, token, err := a.hub.Create(in.Name)
	if err != nil {
		failWith(w, err)
		return
	}
	Reply(w, http.StatusCreated, session{Code: rm.Code, Token: token})
}

// counts tells the start page how many rooms are open and how many people play
// in them right now. Nothing more: no codes, names or games.
func (a *API) counts(w http.ResponseWriter, _ *http.Request) {
	a.statsMu.Lock()
	if now := time.Now(); now.Sub(a.statsAt) >= statsAge {
		a.stats, a.statsAt = a.hub.Stats(), now
	}
	st := a.stats
	a.statsMu.Unlock()
	Reply(w, http.StatusOK, st)
}

// catalog lists the roles of the catalog of the server whose groups are of a
// kind, traveller or global, so that the game masters can bring them into a
// game. The catalog is empty unless whoever runs the server loads one.
func (a *API) catalog(w http.ResponseWriter, r *http.Request) {
	kind := roleset.GroupKind(r.URL.Query().Get("kind"))
	roles := []roleset.Role{}
	if kind == roleset.GroupTraveller || kind == roleset.GroupGlobal {
		roles = roleset.CatalogRoles(kind)
	}
	Reply(w, http.StatusOK, map[string]any{"roles": roles})
}

// scriptRequest is a script of another game, with the files that people give
// to say what its roles are and how it is played.
type scriptRequest struct {
	Script json.RawMessage `json:"script"`
	// Name is the name of the file of the script, for a script without one.
	Name  string            `json:"name"`
	Files []json.RawMessage `json:"files"`
}

// scriptReply says which roles of a script are described, whether the jinxes
// and the order of the nights are there, and what is wrong with each file. It
// has the role set once nothing is missing.
type scriptReply struct {
	Name  string        `json:"name"`
	Roles []script.Role `json:"roles"`
	// PairRules and NightOrder tell whether the files say what the jinxes
	// are, even that there are none, and give the order of the nights.
	PairRules  bool `json:"pairRules"`
	NightOrder bool `json:"nightOrder"`
	// Files has what is wrong with each file, nothing if it is fine.
	Files []*text.Text `json:"files"`
	Set   *roleset.Set `json:"set,omitempty"`
	// Error is why there is no set although every role is described.
	Error *text.Text `json:"error,omitempty"`
}

// script turns a script of another game into a role set, for the host to load
// in the lobby. The server brings none of the roles of other games along:
// they come from the files that people give, and from the catalog of the
// server if whoever runs it loads one. The jinxes and the order of the nights
// come from the files only.
func (a *API) script(w http.ResponseWriter, r *http.Request) {
	var in scriptRequest
	if !readUpTo(w, r, &in, maxScriptBody) {
		return
	}
	if len(in.Files) > maxScriptFiles {
		Fail(w, http.StatusBadRequest, text.Key("server.script.tooManyFiles").With("max", maxScriptFiles))
		return
	}
	s, err := script.Parse(in.Script, in.Name)
	if err != nil {
		msg, ok := script.TextOf(err)
		if !ok {
			msg = text.Key("server.http.badRequest")
		}
		Fail(w, http.StatusUnprocessableEntity, msg)
		return
	}
	lib := script.NewLibrary()
	lib.AddSet(roleset.CatalogSet())
	out := scriptReply{Name: s.Name(), Files: make([]*text.Text, len(in.Files))}
	for i, f := range in.Files {
		if err := lib.Add(f); err != nil {
			msg, ok := script.TextOf(err)
			if !ok {
				msg = text.Key("server.script.badFile")
			}
			out.Files[i] = &msg
		}
	}
	out.Roles = s.Roles(lib)
	out.PairRules, out.NightOrder = s.PairRulesGiven(lib), s.NightOrderGiven(lib)
	if out.PairRules && out.NightOrder && !slices.ContainsFunc(out.Roles, func(r script.Role) bool { return !r.Found }) {
		set, err := s.Convert(lib, script.Options{})
		if err != nil {
			msg, ok := script.TextOf(err)
			if !ok {
				slog.Error("convert script", "err", err)
				msg = text.Key("server.http.broken")
			}
			out.Error = &msg
		}
		out.Set = set
	}
	Reply(w, http.StatusOK, out)
}

func (a *API) info(w http.ResponseWriter, r *http.Request) {
	rm, err := a.hub.Get(r.PathValue("code"))
	if err != nil {
		failWith(w, err)
		return
	}
	Reply(w, http.StatusOK, map[string]any{"joinable": rm.Joinable()})
}

func (a *API) join(w http.ResponseWriter, r *http.Request) {
	rm, err := a.hub.Get(r.PathValue("code"))
	if err != nil {
		failWith(w, err)
		return
	}
	var in nameRequest
	if !read(w, r, &in) {
		return
	}
	token, err := rm.Join(in.Name)
	if err != nil {
		failWith(w, err)
		return
	}
	Reply(w, http.StatusCreated, session{Code: rm.Code, Token: token})
}

// joinVoice returns a token for the voice room of the space the person is in,
// and one for the room they keep without being there, see table.Lingers.
func (a *API) joinVoice(w http.ResponseWriter, r *http.Request) {
	if a.voice == nil {
		Fail(w, http.StatusServiceUnavailable, text.Key("server.http.noVoice"))
		return
	}
	rm, err := a.hub.Get(r.PathValue("code"))
	if err != nil {
		failWith(w, err)
		return
	}
	token, ok := strings.CutPrefix(r.Header.Get("Authorization"), "Bearer ")
	if !ok || token == "" {
		failWith(w, room.ErrAuth)
		return
	}
	p, err := rm.WhereaboutsToken(token)
	if err != nil {
		failWith(w, err)
		return
	}
	if p.Space == "" {
		failWith(w, room.ErrAuth)
		return
	}
	grant := map[string]any{
		"space":  p.Space,
		"speaks": p.Speaks,
		"token":  a.voice.JoinToken(voice.RoomName(rm.Code, p.Space), p.ID, p.Name, p.Speaks, p.Epoch),
	}
	if p.Linger != "" {
		grant["linger"] = map[string]string{
			"space": p.Linger,
			"token": a.voice.JoinToken(voice.RoomName(rm.Code, p.Linger), p.ID, p.Name, p.Speaks, p.Epoch),
		}
	}
	Reply(w, http.StatusOK, grant)
}

type serverMessage struct {
	Type    string          `json:"type"` // state, error
	State   json.RawMessage `json:"state,omitempty"`
	Kinds   []*table.Kind   `json:"kinds,omitempty"`
	Content any             `json:"content,omitempty"`
	Message *text.Text      `json:"message,omitempty"`
}

func (a *API) connect(w http.ResponseWriter, r *http.Request) {
	rm, err := a.hub.Get(r.PathValue("code"))
	if err != nil {
		failWith(w, err)
		return
	}
	if key, ok := limit.Key(r.RemoteAddr); ok {
		if !a.sockets.Acquire(key) {
			Fail(w, http.StatusTooManyRequests, text.Key("server.http.tooMany"))
			return
		}
		defer a.sockets.Release(key)
	}
	c, err := websocket.Accept(w, r, nil) // also checks the origin
	if err != nil {
		return
	}
	defer c.CloseNow()
	c.SetReadLimit(maxBody)

	// The first message carries the token, which keeps it out of URLs and logs.
	var hello struct {
		Token string `json:"token"`
	}
	ctx, cancel := context.WithCancel(r.Context())
	defer cancel()
	helloCtx, cancelHello := context.WithTimeout(ctx, writeTimeout)
	err = wsjson.Read(helloCtx, c, &hello)
	cancelHello()
	if err != nil {
		return
	}
	sub, err := rm.SubscribeToken(hello.Token)
	if errors.Is(err, room.ErrBusy) {
		c.Close(websocket.StatusTryAgainLater, "too many connections")
		return
	}
	if err != nil {
		c.Close(closeAuth, "invalid token")
		return
	}
	c.SetReadLimit(maxCommand)
	defer rm.Unsubscribe(sub)

	errs := make(chan text.Text, 8)
	go func() {
		defer cancel()
		defer func() {
			if rec := recover(); rec != nil {
				slog.Error("panic in command", "room", rm.Code, "err", rec, "stack", string(debug.Stack()))
			}
		}()
		commands := limit.New(commandBurst, commandTick)
		for {
			var cmd json.RawMessage
			if err := wsjson.Read(ctx, c, &cmd); err != nil {
				return
			}
			if !commands.Allow("") {
				select {
				case errs <- text.Key("server.http.tooFast"):
				default:
				}
				continue
			}
			if err := rm.Act(sub, cmd); err != nil {
				msg, ok := table.RuleText(err)
				if !ok {
					slog.Error("command failed", "room", rm.Code, "err", err)
					msg = text.Key("common.failed")
				}
				select {
				case errs <- msg:
				default:
				}
			}
		}
	}()

	ping := time.NewTicker(pingInterval)
	defer ping.Stop()
	for {
		var out serverMessage
		select {
		case <-ctx.Done():
			return
		case <-ping.C:
			if err := withTimeout(ctx, c.Ping); err != nil {
				return
			}
			continue
		case msg := <-errs:
			out = serverMessage{Type: "error", Message: &msg}
		case <-sub.Dirty:
			u, ok, err := rm.Snapshot(sub)
			if !ok {
				c.Close(closeRemoved, "removed")
				return
			}
			if err != nil {
				slog.Error("encode state", "err", err)
				return
			}
			if u.State == nil {
				continue // nothing new for this person
			}
			out = serverMessage{Type: "state", State: u.State, Kinds: u.Kinds, Content: u.Content}
		}
		if err := withTimeout(ctx, func(ctx context.Context) error { return wsjson.Write(ctx, c, out) }); err != nil {
			return
		}
	}
}

func withTimeout(ctx context.Context, f func(context.Context) error) error {
	ctx, cancel := context.WithTimeout(ctx, writeTimeout)
	defer cancel()
	return f(ctx)
}

// SPA serves files and falls back to index.html for client-side routes.
func SPA(static fs.FS) http.Handler {
	files := http.FileServerFS(static)
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		path := strings.TrimPrefix(r.URL.Path, "/")
		if info, err := fs.Stat(static, path); path == "" || err != nil || info.IsDir() {
			w.Header().Set("Cache-Control", "no-cache")
			http.ServeFileFS(w, r, static, "index.html")
			return
		}
		if strings.HasPrefix(path, "i18n/") {
			// The texts have no hash in their names, so browsers must ask
			// whether they changed.
			w.Header().Set("Cache-Control", "no-cache")
		}
		files.ServeHTTP(w, r)
	})
}

func read(w http.ResponseWriter, r *http.Request, v any) bool {
	return readUpTo(w, r, v, maxBody)
}

// readUpTo reads v from a JSON body of at most size bytes.
func readUpTo(w http.ResponseWriter, r *http.Request, v any, size int64) bool {
	if ct := r.Header.Get("Content-Type"); ct != "" {
		if media, _, err := mime.ParseMediaType(ct); err != nil || media != "application/json" {
			Fail(w, http.StatusUnsupportedMediaType, text.Key("server.http.badRequest"))
			return false
		}
	} else {
		Fail(w, http.StatusUnsupportedMediaType, text.Key("server.http.badRequest"))
		return false
	}
	rc := http.NewResponseController(w)
	_ = rc.SetReadDeadline(time.Now().Add(writeTimeout))
	defer func() { _ = rc.SetReadDeadline(time.Time{}) }()
	if err := json.NewDecoder(http.MaxBytesReader(w, r.Body, size)).Decode(v); err != nil {
		var tooBig *http.MaxBytesError
		if errors.As(err, &tooBig) {
			Fail(w, http.StatusRequestEntityTooLarge, text.Key("server.http.badRequest"))
			return false
		}
		Fail(w, http.StatusBadRequest, text.Key("server.http.badRequest"))
		return false
	}
	return true
}

// Reply writes v as JSON.
func Reply(w http.ResponseWriter, status int, v any) {
	w.Header().Set("Content-Type", "application/json")
	w.Header().Set("Cache-Control", "no-store")
	w.WriteHeader(status)
	if err := json.NewEncoder(w).Encode(v); err != nil {
		slog.Debug("write response", "err", err)
	}
}

// Fail reports an error whose text is shown to the person.
func Fail(w http.ResponseWriter, status int, msg text.Text) {
	Reply(w, status, map[string]text.Text{"message": msg})
}

func failWith(w http.ResponseWriter, err error) {
	switch {
	case errors.Is(err, room.ErrNotFound):
		Fail(w, http.StatusNotFound, text.Key("server.http.noRoom"))
	case errors.Is(err, room.ErrAuth):
		Fail(w, http.StatusUnauthorized, text.Key("server.http.notInRoom"))
	case errors.Is(err, room.ErrTooMany):
		Fail(w, http.StatusServiceUnavailable, text.Key("server.http.tooManyRooms"))
	case table.IsRuleError(err):
		msg, _ := table.RuleText(err)
		Fail(w, http.StatusConflict, msg)
	default:
		slog.Error("request failed", "err", err)
		Fail(w, http.StatusInternalServerError, text.Key("server.http.broken"))
	}
}
