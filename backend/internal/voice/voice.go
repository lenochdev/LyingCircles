// Package voice connects spaces of a game to rooms on a LiveKit media server.
// Every space is its own LiveKit room, so privacy does not depend on clients:
// tokens are only issued for the space a person is in, and for the one they
// linger in at night (see table.Lingers), and Enforce removes everybody who
// stays connected to a space they have left.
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
	"time"
)

const (
	tokenTTL = 30 * time.Second
	// grace lets clients change rooms on their own before they are removed.
	grace = time.Second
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
	return s.sign(identity, name, meta, grant{Room: room, RoomJoin: true, CanPublish: &speaks, CanSubscribe: &yes, CanData: &no})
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
func (s *Server) Proxy() http.Handler {
	var transport http.RoundTripper
	if base, ok := http.DefaultTransport.(*http.Transport); ok {
		t := base.Clone()
		t.ResponseHeaderTimeout = 10 * time.Second
		transport = t
	}
	return &httputil.ReverseProxy{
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
	var errs []error
	for _, r := range rooms.Rooms {
		if _, _, ok := SplitRoomName(r.Name); !ok {
			continue
		}
		admin := grant{RoomAdmin: true, Room: r.Name}
		var people struct {
			Participants []struct {
				Identity   string     `json:"identity"`
				Metadata   string     `json:"metadata"`
				Permission permission `json:"permission"`
			} `json:"participants"`
		}
		if err := s.call(ctx, "ListParticipants", admin, map[string]any{"room": r.Name}, &people); err != nil {
			errs = append(errs, err)
			continue
		}
		for _, p := range people.Participants {
			if in, speaks := allowed(r.Name, p.Identity, p.Metadata); in && (speaks || !p.Permission.publishes()) {
				continue
			}
			err := s.call(ctx, "RemoveParticipant", admin, map[string]any{"room": r.Name, "identity": p.Identity}, nil)
			if err != nil {
				errs = append(errs, err)
			}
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
