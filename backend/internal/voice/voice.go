// Package voice connects spaces of a game to rooms on a LiveKit media server.
// Every space is its own LiveKit room, so privacy does not depend on clients:
// tokens are only issued for the space a person is in, and for the one they
// linger in at night (see table.Lingers), Proxy lets only those connect whose
// token still fits where they are, and Enforce removes everybody who stays
// connected to a space they have left.
package voice

import (
	"bytes"
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/base64"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/http/httputil"
	"net/url"
	"strings"
	"sync"
	"time"
)

const (
	tokenTTL = 30 * time.Second
	// grace lets clients change rooms on their own before they are removed.
	grace = time.Second
	// minSecret is what LiveKit asks of the secret in production.
	minSecret = 32
	// checking is how many rooms Enforce asks LiveKit about at the same time,
	// and checkTime how long one round may take.
	checking  = 8
	checkTime = 4 * time.Second
	// skew is how far the clocks may be apart when tokens are checked.
	skew = 10 * time.Second
)

type Server struct {
	url         *url.URL
	key, secret string
	client      *http.Client
	nudge       chan struct{}
}

func New(rawURL, key, secret string) (*Server, error) {
	u, err := url.Parse(rawURL)
	if err != nil {
		return nil, err
	}
	if (u.Scheme != "http" && u.Scheme != "https") || u.Host == "" {
		return nil, errors.New("voice: LIVEKIT_URL must be an http(s) URL")
	}
	if key == "" || secret == "" {
		return nil, errors.New("voice: API key and secret are required")
	}
	if len(secret) < minSecret {
		return nil, fmt.Errorf("voice: the API secret needs at least %d characters, see openssl rand -hex 32", minSecret)
	}
	return &Server{
		url: u, key: key, secret: secret,
		client: &http.Client{Timeout: 5 * time.Second},
		nudge:  make(chan struct{}, 1),
	}, nil
}

// RoomName is the LiveKit room of a space.
func RoomName(code, space string) string { return code + "." + space }

// SplitRoomName is the inverse of RoomName.
func SplitRoomName(name string) (code, space string, ok bool) { return strings.Cut(name, ".") }

type grant struct {
	Room         string `json:"room,omitempty"`
	RoomJoin     bool   `json:"roomJoin,omitempty"`
	RoomList     bool   `json:"roomList,omitempty"`
	RoomAdmin    bool   `json:"roomAdmin,omitempty"`
	CanPublish   *bool  `json:"canPublish,omitempty"`
	CanSubscribe *bool  `json:"canSubscribe,omitempty"`
	CanData      *bool  `json:"canPublishData,omitempty"`
	// Hidden participants are not shown to the others in the room.
	Hidden bool `json:"hidden,omitempty"`
}

// JoinToken lets a person connect to one room. It only has to be valid while
// connecting; LiveKit refreshes it for connected clients. An optional metadata
// string binds the token to the current occupancy of a seat.
func (s *Server) JoinToken(room, identity, name string, speaks bool, metadata ...string) string {
	yes, no := true, false
	meta := ""
	if len(metadata) > 0 {
		meta = metadata[0]
	}
	// Whoever only listens, as the gallery does, stays out of sight of the
	// others, so that nobody learns who listens in, not even in the browser's
	// developer tools.
	return s.sign(identity, name, meta, grant{Room: room, RoomJoin: true, CanPublish: &speaks, CanSubscribe: &yes, CanData: &no, Hidden: !speaks})
}

// sign creates a JWT (HS256).
func (s *Server) sign(identity, name, metadata string, g grant) string {
	now := time.Now()
	payload := map[string]any{
		"iss": s.key, "sub": identity, "name": name, "video": g,
		"nbf": now.Add(-10 * time.Second).Unix(), "exp": now.Add(tokenTTL).Unix(),
	}
	if metadata != "" {
		payload["metadata"] = metadata
	}
	claims, err := json.Marshal(payload)
	if err != nil {
		panic(err) // only plain strings and bools
	}
	enc := base64.RawURLEncoding
	msg := enc.EncodeToString([]byte(`{"alg":"HS256","typ":"JWT"}`)) + "." + enc.EncodeToString(claims)
	mac := hmac.New(sha256.New, []byte(s.secret))
	mac.Write([]byte(msg))
	return msg + "." + enc.EncodeToString(mac.Sum(nil))
}

// Proxy forwards the signalling connection, so clients only need one origin.
// It only lets through whose token is still valid for where they are: whoever
// has been moved or thrown out cannot connect again with a token from before,
// not even within its short life. Tokens that LiveKit itself hands out to
// connected clients, for connecting again, are signed with the same secret.
func (s *Server) Proxy(allowed Allowed) http.Handler {
	var transport http.RoundTripper
	if base, ok := http.DefaultTransport.(*http.Transport); ok {
		t := base.Clone()
		t.ResponseHeaderTimeout = 10 * time.Second
		transport = t
	}
	proxy := &httputil.ReverseProxy{
		Transport: transport,
		Rewrite: func(r *httputil.ProxyRequest) {
			r.SetURL(s.url)
			r.SetXForwarded()
		},
		ErrorHandler: func(w http.ResponseWriter, r *http.Request, err error) {
			if errors.Is(err, context.Canceled) {
				return
			}
			var ue *url.Error
			if errors.As(err, &ue) && ue.Err != nil {
				err = ue.Err
			}
			// The query contains a token, so only the path is logged.
			slog.Warn("livekit proxy", "path", r.URL.Path, "err", err)
			w.WriteHeader(http.StatusBadGateway)
		},
	}
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		c, err := s.verify(r.URL.Query().Get("access_token"), time.Now())
		if err == nil {
			in, speaks := allowed(c.Video.Room, c.Sub, c.Metadata)
			switch {
			case !in:
				err = errors.New("not in this room any more")
			case c.Video.CanPublish != nil && *c.Video.CanPublish && !speaks:
				err = errors.New("may only listen here")
			}
		}
		if err != nil {
			// LiveKit's client asks /rtc/validate why it could not connect and
			// shows what it gets.
			http.Error(w, "voice: "+err.Error(), http.StatusUnauthorized)
			return
		}
		proxy.ServeHTTP(w, r)
	})
}

// claims is what Proxy reads from a token.
type claims struct {
	Iss      string `json:"iss"`
	Sub      string `json:"sub"`
	Metadata string `json:"metadata"`
	Nbf      int64  `json:"nbf"`
	Exp      int64  `json:"exp"`
	Video    grant  `json:"video"`
}

// verify checks a token for joining a room, as JoinToken makes them.
func (s *Server) verify(token string, now time.Time) (claims, error) {
	var c claims
	head, rest, ok1 := strings.Cut(token, ".")
	body, sig, ok2 := strings.Cut(rest, ".")
	if !ok1 || !ok2 {
		return c, errors.New("no token")
	}
	enc := base64.RawURLEncoding
	mac := hmac.New(sha256.New, []byte(s.secret))
	mac.Write([]byte(head + "." + body))
	got, err := enc.DecodeString(sig)
	if err != nil || !hmac.Equal(got, mac.Sum(nil)) {
		return c, errors.New("invalid token")
	}
	var h struct {
		Alg string `json:"alg"`
	}
	if raw, err := enc.DecodeString(head); err != nil || json.Unmarshal(raw, &h) != nil || h.Alg != "HS256" {
		return c, errors.New("invalid token")
	}
	raw, err := enc.DecodeString(body)
	if err != nil || json.Unmarshal(raw, &c) != nil {
		return c, errors.New("invalid token")
	}
	switch {
	case c.Iss != s.key || c.Sub == "" || c.Video.Room == "" || !c.Video.RoomJoin:
		return c, errors.New("not a token for joining a room")
	case now.Add(-skew).Unix() >= c.Exp:
		return c, errors.New("token expired")
	case c.Nbf != 0 && now.Add(skew).Unix() < c.Nbf:
		return c, errors.New("token not valid yet")
	}
	return c, nil
}

// Nudge asks for a check soon because somebody has moved.
func (s *Server) Nudge() {
	select {
	case s.nudge <- struct{}{}:
	default:
	}
}

// Allowed tells whether somebody may be in a room and speak there.
type Allowed func(room, identity, metadata string) (in, speaks bool)

// Run enforces memberships until ctx ends, on every nudge and periodically.
func (s *Server) Run(ctx context.Context, allowed Allowed) {
	tick := time.NewTicker(5 * time.Second)
	defer tick.Stop()
	failing := false
	for {
		select {
		case <-ctx.Done():
			return
		case <-tick.C:
		case <-s.nudge:
			select {
			case <-ctx.Done():
				return
			case <-time.After(grace):
			}
		}
		err := s.Enforce(ctx, allowed)
		if err != nil && !failing && ctx.Err() == nil {
			slog.Warn("livekit is not reachable, retrying", "err", err)
		} else if err == nil && failing {
			slog.Info("livekit is reachable again")
		}
		failing = err != nil
	}
}

// Enforce disconnects everybody who is in a room they do not belong to, or who
// could speak where they may only listen. Their clients come back as listeners.
func (s *Server) Enforce(ctx context.Context, allowed Allowed) error {
	var rooms struct {
		Rooms []struct {
			Name string `json:"name"`
		} `json:"rooms"`
	}
	if err := s.call(ctx, "ListRooms", grant{RoomList: true}, map[string]any{}, &rooms); err != nil {
		return err
	}
	// The rooms are asked about side by side, and a slow answer does not hold
	// up the next round for long.
	ctx, cancel := context.WithTimeout(ctx, checkTime)
	defer cancel()
	var (
		mu   sync.Mutex
		errs []error
		wg   sync.WaitGroup
		free = make(chan struct{}, checking)
	)
	for _, r := range rooms.Rooms {
		// LiveKit serves only this server, see compose.yaml, so every room
		// named like one of ours is ours.
		if _, _, ok := SplitRoomName(r.Name); !ok {
			continue
		}
		free <- struct{}{}
		wg.Go(func() {
			defer func() { <-free }()
			if err := s.enforceRoom(ctx, r.Name, allowed); err != nil {
				mu.Lock()
				errs = append(errs, err)
				mu.Unlock()
			}
		})
	}
	wg.Wait()
	return errors.Join(errs...)
}

func (s *Server) enforceRoom(ctx context.Context, room string, allowed Allowed) error {
	admin := grant{RoomAdmin: true, Room: room}
	var people struct {
		Participants []struct {
			Identity   string     `json:"identity"`
			Metadata   string     `json:"metadata"`
			Permission permission `json:"permission"`
		} `json:"participants"`
	}
	if err := s.call(ctx, "ListParticipants", admin, map[string]any{"room": room}, &people); err != nil {
		return err
	}
	var errs []error
	for _, p := range people.Participants {
		if in, speaks := allowed(room, p.Identity, p.Metadata); in && (speaks || !p.Permission.publishes()) {
			continue
		}
		err := s.call(ctx, "RemoveParticipant", admin, map[string]any{"room": room, "identity": p.Identity}, nil)
		if err != nil {
			errs = append(errs, err)
		}
	}
	return errors.Join(errs...)
}

// permission is what LiveKit says a participant may do. Depending on its
// version, the names come as in the protocol or in camel case, and false is left out.
type permission struct {
	CanPublish      bool `json:"can_publish"`
	CanPublishCamel bool `json:"canPublish"`
}

func (p permission) publishes() bool { return p.CanPublish || p.CanPublishCamel }

// call uses the JSON flavour of LiveKit's Twirp API. A 404 means that the room
// or participant has gone in the meantime, which is fine here.
func (s *Server) call(ctx context.Context, method string, g grant, in, out any) error {
	body, err := json.Marshal(in)
	if err != nil {
		return err
	}
	u := s.url.JoinPath("twirp/livekit.RoomService", method)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, u.String(), bytes.NewReader(body))
	if err != nil {
		return err
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+s.sign("", "", "", g))
	res, err := s.client.Do(req)
	if err != nil {
		return err
	}
	defer func() {
		_, _ = io.Copy(io.Discard, io.LimitReader(res.Body, 4096))
		res.Body.Close()
	}()
	switch {
	case res.StatusCode == http.StatusNotFound:
		return nil
	case res.StatusCode != http.StatusOK:
		msg, _ := io.ReadAll(io.LimitReader(res.Body, 300))
		return fmt.Errorf("voice: %s: %s: %s", method, res.Status, msg)
	case out == nil:
		return nil
	}
	return json.NewDecoder(io.LimitReader(res.Body, 4<<20)).Decode(out)
}
