package httpapi

import (
	"bytes"
	"context"
	"encoding/base64"
	"encoding/json"
	"io"
	"net/http"
	"net/http/httptest"
	"slices"
	"strings"
	"testing"
	"testing/fstest"
	"time"

	"github.com/coder/websocket"
	"github.com/coder/websocket/wsjson"

	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/room"
	"lyingcircles.com/internal/voice"
)

// testSecret is long enough for voice.New.
const testSecret = "0123456789abcdef0123456789abcdef"

func newServer(t *testing.T) *httptest.Server {
	t.Helper()
	return newServerWith(t, "http://livekit.invalid")
}

// newServerWith reaches LiveKit at livekit.
func newServerWith(t *testing.T, livekit string) *httptest.Server {
	t.Helper()
	v, err := voice.New(livekit, "key", testSecret)
	if err != nil {
		t.Fatal(err)
	}
	static := fstest.MapFS{
		"index.html": {Data: []byte("<app-root>")},
		"main.js":    {Data: []byte("js")},
	}
	srv := httptest.NewServer(New(room.NewHub(room.Options{}), v, static))
	t.Cleanup(srv.Close)
	return srv
}

func post(t *testing.T, url, token string, in, out any) int {
	t.Helper()
	body, _ := json.Marshal(in)
	req, _ := http.NewRequest(http.MethodPost, url, bytes.NewReader(body))
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Authorization", "Bearer "+token)
	res, err := http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	if out != nil {
		if err := json.NewDecoder(res.Body).Decode(out); err != nil {
			t.Fatal(err)
		}
	}
	return res.StatusCode
}

// message is what a client understands of a serverMessage.
type message struct {
	Type    string
	Message struct{ Key string }
	State   *struct {
		You struct {
			ID, Space, Linger string
			Leads             bool
		}
		TalkInvites []struct{ From string }
		Stage       string
		People      []person
		Seats       []string
		Game        struct{ Phase, Role string }
	}
	Kinds   []struct{ ID string }
	Content json.RawMessage
}

type client struct {
	t *testing.T
	c *websocket.Conn
}

func dial(t *testing.T, srv *httptest.Server, s session) client {
	t.Helper()
	c, _, err := websocket.Dial(t.Context(), srv.URL+"/api/rooms/"+s.Code+"/ws", nil)
	if err != nil {
		t.Fatal(err)
	}
	c.SetReadLimit(-1)
	t.Cleanup(func() { c.CloseNow() })
	cl := client{t, c}
	cl.send(map[string]any{"token": s.Token})
	return cl
}

func (c client) send(v any) {
	c.t.Helper()
	if err := wsjson.Write(c.t.Context(), c.c, v); err != nil {
		c.t.Fatal(err)
	}
}

// person is somebody in a state; free seats have no name.
type person struct {
	ID, Name           string
	Host, Online, Free bool
}

func isAda(p person) bool { return p.Name == "Ada" }

// until reads messages until one matches.
func (c client) until(match func(message) bool) message {
	c.t.Helper()
	ctx, cancel := context.WithTimeout(c.t.Context(), 5*time.Second)
	defer cancel()
	for {
		var m message
		if err := wsjson.Read(ctx, c.c, &m); err != nil {
			c.t.Fatal(err)
		}
		if match(m) {
			return m
		}
	}
}

func TestRoomFlow(t *testing.T) {
	srv := newServer(t)
	var leader, ada session
	if code := post(t, srv.URL+"/api/rooms", "", nameRequest{"Leitung"}, &leader); code != http.StatusCreated {
		t.Fatalf("create: %d", code)
	}
	players := srv.URL + "/api/rooms/" + leader.Code + "/players"
	if code := post(t, players, "", nameRequest{"Ada"}, &ada); code != http.StatusCreated {
		t.Fatalf("join: %d", code)
	}
	if code := post(t, players, "", nameRequest{"ada"}, nil); code != http.StatusConflict {
		t.Errorf("duplicate name: %d", code)
	}

	l, a := dial(t, srv, leader), dial(t, srv, ada)
	first := a.until(func(m message) bool { return m.State != nil })
	if first.Content == nil || len(first.Kinds) == 0 || first.State.You.Leads {
		t.Fatal("the first state must include the games, the roleset and identify the player")
	}
	adaID := first.State.You.ID
	l.until(func(m message) bool {
		return m.State != nil && slices.ContainsFunc(m.State.People, func(p person) bool {
			return p.ID == adaID && p.Online
		})
	})
	if slices.Contains(first.State.Seats, adaID) {
		t.Fatal("newcomers watch from the gallery")
	}
	type voiceGrant struct {
		Space, Token string
		Speaks       bool
		Linger       *struct{ Space, Token string }
	}
	var listen voiceGrant
	voiceURL := srv.URL + "/api/rooms/" + leader.Code + "/voice"
	if code := post(t, voiceURL, ada.Token, nil, &listen); code != http.StatusOK || listen.Space != "hall" || listen.Speaks {
		t.Errorf("voice of the gallery in the lobby: %d %+v", code, listen)
	}
	a.send(map[string]any{"type": "sit", "seat": 0})
	l.until(func(m message) bool { return m.State != nil && m.State.Seats[0] == adaID })
	// The other seats would need roles.
	l.send(map[string]any{"type": "setSeats", "count": 1})
	l.until(func(m message) bool { return m.State != nil && len(m.State.Seats) == 1 })

	a.send(map[string]any{"type": "start"})
	if m := a.until(func(m message) bool { return m.Type == "error" }); !strings.HasPrefix(m.Message.Key, "server.table.") {
		t.Error("a player must not start the game")
	}

	l.send(map[string]any{"type": "deal", "roles": []string{"chronist"}})
	l.send(map[string]any{"type": "handOut"})
	l.send(map[string]any{"type": "start"})
	m := a.until(func(m message) bool { return m.State != nil && m.State.Game.Phase == "night" })
	if m.State.Game.Role != "chronist" || m.Content != nil || m.Kinds != nil {
		t.Error("the player must see the role, and the unchanged roleset must not be resent")
	}

	var grant voiceGrant
	if code := post(t, voiceURL, ada.Token, nil, &grant); code != http.StatusOK || grant.Space != "hall" || !grant.Speaks {
		t.Errorf("voice: %d %+v", code, grant)
	}
	claims, _ := base64.RawURLEncoding.DecodeString(strings.Split(grant.Token, ".")[1])
	if !strings.Contains(string(claims), `"room":"`+leader.Code+`.hall"`) {
		t.Errorf("token is for the wrong room: %s", claims)
	}
	if code := post(t, voiceURL, "wrong", nil, nil); code != http.StatusUnauthorized {
		t.Errorf("voice without a valid token: %d", code)
	}
	if grant.Linger != nil {
		t.Errorf("in the hall nobody lingers: %+v", grant.Linger)
	}

	// In a talk at night, Ada keeps a silent place in the voice room of the
	// hall, so that nobody there notices that she has left.
	l.send(map[string]any{"type": "inviteTalk", "target": adaID})
	invited := a.until(func(m message) bool { return m.State != nil && len(m.State.TalkInvites) == 1 })
	a.send(map[string]any{"type": "acceptTalk", "target": invited.State.TalkInvites[0].From})
	m = a.until(func(m message) bool { return m.State != nil && strings.HasPrefix(m.State.You.Space, "talk-") })
	if m.State.You.Linger != "hall" {
		t.Errorf("Ada must linger in the hall: %+v", m.State.You)
	}
	grant = voiceGrant{}
	if code := post(t, voiceURL, ada.Token, nil, &grant); code != http.StatusOK || grant.Space != m.State.You.Space || grant.Linger == nil || grant.Linger.Space != "hall" {
		t.Fatalf("voice in a talk at night: %d %+v", code, grant)
	}
	claims, _ = base64.RawURLEncoding.DecodeString(strings.Split(grant.Linger.Token, ".")[1])
	if !strings.Contains(string(claims), `"room":"`+leader.Code+`.hall"`) || !strings.Contains(string(claims), `"canPublish":true`) {
		t.Errorf("the token to linger is for the wrong room: %s", claims)
	}

	// Who comes during a game listens in the hall.
	var bo session
	if code := post(t, players, "", nameRequest{"Bo"}, &bo); code != http.StatusCreated {
		t.Fatalf("join during the game: %d", code)
	}
	if code := post(t, voiceURL, bo.Token, nil, &listen); code != http.StatusOK || listen.Space != "hall" || listen.Speaks {
		t.Errorf("voice of the gallery: %d %+v", code, listen)
	}
	claims, _ = base64.RawURLEncoding.DecodeString(strings.Split(listen.Token, ".")[1])
	if !strings.Contains(string(claims), `"canPublish":false`) {
		t.Errorf("the gallery must send neither sound nor pictures: %s", claims)
	}
}

func TestKickedPlayerIsDisconnected(t *testing.T) {
	srv := newServer(t)
	var leader, ada session
	post(t, srv.URL+"/api/rooms", "", nameRequest{"Leitung"}, &leader)
	post(t, srv.URL+"/api/rooms/"+leader.Code+"/players", "", nameRequest{"Ada"}, &ada)
	l, a := dial(t, srv, leader), dial(t, srv, ada)
	st := a.until(func(m message) bool { return m.State != nil }) // before that, the token is just invalid
	l.send(map[string]any{"type": "kick", "target": st.State.You.ID})
	ctx, cancel := context.WithTimeout(t.Context(), 5*time.Second)
	defer cancel()
	for {
		var m message
		if err := wsjson.Read(ctx, a.c, &m); err != nil {
			if websocket.CloseStatus(err) != closeRemoved {
				t.Errorf("close status: %v", err)
			}
			break
		}
	}
	if code := post(t, srv.URL+"/api/rooms/"+leader.Code+"/voice", ada.Token, nil, nil); code != http.StatusUnauthorized {
		t.Errorf("voice after kick: %d", code)
	}
}

func TestInvalidTokenIsRejected(t *testing.T) {
	srv := newServer(t)
	var leader session
	post(t, srv.URL+"/api/rooms", "", nameRequest{"Leitung"}, &leader)
	c := dial(t, srv, session{Code: leader.Code, Token: "wrong"})
	var m message
	if err := wsjson.Read(t.Context(), c.c, &m); websocket.CloseStatus(err) != closeAuth {
		t.Errorf("got %v", err)
	}
}

func TestStaticFallback(t *testing.T) {
	srv := newServer(t)
	for path, want := range map[string]string{"/": "<app-root>", "/r/abc": "<app-root>", "/main.js": "js"} {
		res, err := http.Get(srv.URL + path)
		if err != nil {
			t.Fatal(err)
		}
		var b bytes.Buffer
		b.ReadFrom(res.Body)
		res.Body.Close()
		if res.StatusCode != http.StatusOK || b.String() != want {
			t.Errorf("%s: %d %q", path, res.StatusCode, b.String())
		}
	}
}

// A script of another game becomes a role set once files describe all of its
// roles. Until then the reply says which are missing and what is wrong with
// each file.
func TestScriptEndpoint(t *testing.T) {
	srv := newServer(t)
	type reply struct {
		Name  string
		Roles []struct {
			ID    string
			Name  struct{ En, De string }
			Found bool
		}
		Files      []*struct{ Key string }
		PairRules  bool
		NightOrder bool
		Set        *struct{ ID string }
		Error      *struct{ Key string }
		Message    struct{ Key string }
	}
	script := json.RawMessage(`[{"id": "_meta", "name": "Evening"}, "lamp_wick",
		{"id": "baker", "name": "Baker", "team": "townsfolk", "ability": "Bake."}]`)
	characters := json.RawMessage(`[{"id": "lamp_wick", "name": "Lampwick", "team": "townsfolk", "ability": "Light."}]`)
	jinxes := json.RawMessage(`[{"id": "baker", "jinx": []}]`)
	night := json.RawMessage(`{"firstNight": ["lamp_wick"], "otherNight": ["baker"]}`)
	convert := func(in map[string]any) (int, reply) {
		var out reply
		status := post(t, srv.URL+"/api/scripts", "", in, &out)
		return status, out
	}

	status, out := convert(map[string]any{"script": script, "name": "evening"})
	if status != http.StatusOK || out.Name != "Evening" || len(out.Roles) != 2 || out.Roles[0].Found || out.Roles[0].Name.En != "lamp_wick" ||
		!out.Roles[1].Found || out.Set != nil {
		t.Errorf("without files: %d %+v", status, out)
	}
	status, out = convert(map[string]any{"script": script, "files": []json.RawMessage{json.RawMessage(`"nothing"`), characters}})
	if status != http.StatusOK || out.Files[0] == nil || out.Files[0].Key != "server.script.badFile" || out.Files[1] != nil ||
		!out.Roles[0].Found || out.PairRules || out.NightOrder || out.Set != nil {
		t.Errorf("with the characters, but neither jinxes nor the night order: %d %+v", status, out)
	}
	status, out = convert(map[string]any{"script": script, "files": []json.RawMessage{characters, jinxes, night}})
	if status != http.StatusOK || !out.PairRules || !out.NightOrder || out.Set == nil || out.Set.ID != "evening" || out.Error != nil {
		t.Errorf("with everything: %d %+v", status, out)
	}
	if status, out = convert(map[string]any{"script": json.RawMessage(`{"id": "x"}`)}); status != http.StatusUnprocessableEntity ||
		out.Message.Key != "server.script.notScript" {
		t.Errorf("not a script: %d %+v", status, out)
	}
	files := make([]json.RawMessage, maxScriptFiles+1)
	for i := range files {
		files[i] = characters
	}
	if status, out = convert(map[string]any{"script": script, "files": files}); status != http.StatusBadRequest ||
		out.Message.Key != "server.script.tooManyFiles" {
		t.Errorf("too many files: %d %+v", status, out)
	}
}

// The catalog lists what whoever runs the server loads, by kind.
func TestCatalogEndpointAndTravellerJoinable(t *testing.T) {
	srv := newServer(t)
	if err := roleset.MergeCatalog([]byte(`{"id": "katalog", "name": "Katalog", "sides": {"good": "Gut", "evil": "Böse"},
		"groups": [{"id": "reisende", "name": "Reisende", "kind": "traveller"}, {"id": "tisch", "name": "Tischrollen", "kind": "global"}],
		"roles": [{"id": "waage", "name": {"en": "Scales", "de": "Waage"}, "group": "tisch", "ability": "Weigh."},
			{"id": "wanderer", "name": "Wanderer", "group": "reisende", "ability": "Wander."}]}`)); err != nil {
		t.Fatal(err)
	}
	catalog := func(kind string) []string {
		res, err := http.Get(srv.URL + "/api/catalog?kind=" + kind)
		if err != nil {
			t.Fatal(err)
		}
		defer res.Body.Close()
		if res.StatusCode != http.StatusOK {
			t.Fatalf("catalog status = %d", res.StatusCode)
		}
		var cat struct {
			Roles []struct {
				ID   string                  `json:"id"`
				Name struct{ En, De string } `json:"name"`
			} `json:"roles"`
		}
		if err := json.NewDecoder(res.Body).Decode(&cat); err != nil || cat.Roles == nil {
			t.Fatalf("%v: %+v", err, cat)
		}
		var ids []string
		for _, r := range cat.Roles {
			if r.Name.En == "" {
				t.Errorf("%q has no name: %+v", r.ID, r.Name)
			}
			ids = append(ids, r.ID)
		}
		return ids
	}
	if got := catalog("global"); !slices.Equal(got, []string{"waage"}) {
		t.Errorf("global roles: %v", got)
	}
	if got := catalog("traveller"); !slices.Equal(got, []string{"wanderer"}) {
		t.Errorf("travellers: %v", got)
	}
	if got := catalog("normal"); len(got) != 0 {
		t.Errorf("only travellers and global roles: %v", got)
	}

	// Open room, load a set with travellers, start, and verify /api/rooms/{code} reports joinable: true.
	var leader, ada session
	post(t, srv.URL+"/api/rooms", "", nameRequest{"Leitung"}, &leader)
	post(t, srv.URL+"/api/rooms/"+leader.Code+"/players", "", nameRequest{"Ada"}, &ada)
	lc := dial(t, srv, leader)
	st := lc.until(func(m message) bool { return m.State != nil && slices.ContainsFunc(m.State.People, isAda) })

	adaID := ""
	for _, p := range st.State.People {
		if isAda(p) {
			adaID = p.ID
		}
	}

	lc.send(map[string]any{"type": "sit", "target": adaID, "seat": 0})
	lc.until(func(m message) bool { return m.State != nil && m.State.Seats[0] == adaID })
	lc.send(map[string]any{"type": "setSeats", "count": 1})
	lc.until(func(m message) bool { return m.State != nil && len(m.State.Seats) == 1 })

	script := json.RawMessage(`{"id": "reise", "name": "Reise", "rules": {"vote": "nominations", "travellers": true},
		"sides": {"good": "Gut", "evil": "Böse"}, "groups": [{"id": "dorf", "name": "Dorf", "side": "good"}],
		"roles": [{"id": "zeugin", "name": "Zeugin", "group": "dorf", "ability": "Sieh."}]}`)
	lc.send(map[string]any{"type": "setRoleset", "set": script})
	lc.until(func(m message) bool { return len(m.Content) > 0 && strings.Contains(string(m.Content), "zeugin") })

	lc.send(map[string]any{"type": "deal", "roles": []string{"zeugin"}})
	lc.send(map[string]any{"type": "handOut"})
	lc.send(map[string]any{"type": "start"})
	lc.until(func(m message) bool { return m.State != nil && m.State.Stage == "running" })

	infoRes, err := http.Get(srv.URL + "/api/rooms/" + leader.Code)
	if err != nil {
		t.Fatal(err)
	}
	defer infoRes.Body.Close()
	var info struct {
		Joinable bool `json:"joinable"`
	}
	if err := json.NewDecoder(infoRes.Body).Decode(&info); err != nil {
		t.Fatal(err)
	}
	if !info.Joinable {
		t.Fatal("running room with travellers should report joinable=true")
	}
}

func TestHTTPContentTypeAndBearerAndEpoch(t *testing.T) {
	srv := newServer(t)
	// Missing Content-Type -> 415
	res, err := http.Post(srv.URL+"/api/rooms", "text/plain", strings.NewReader(`{"name":"Ada"}`))
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusUnsupportedMediaType {
		t.Errorf("text/plain status = %d, want 415", res.StatusCode)
	}
	// Oversized body -> 413
	big := `{"name":"` + strings.Repeat("a", maxBody) + `"}`
	res, err = http.Post(srv.URL+"/api/rooms", "application/json", strings.NewReader(big))
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusRequestEntityTooLarge {
		t.Errorf("oversized status = %d, want 413", res.StatusCode)
	}
	// Raw Authorization header without Bearer -> 401
	var host session
	post(t, srv.URL+"/api/rooms", "", nameRequest{"Host"}, &host)
	req, _ := http.NewRequest(http.MethodPost, srv.URL+"/api/rooms/"+host.Code+"/voice", nil)
	req.Header.Set("Authorization", host.Token)
	res, err = http.DefaultClient.Do(req)
	if err != nil {
		t.Fatal(err)
	}
	res.Body.Close()
	if res.StatusCode != http.StatusUnauthorized {
		t.Errorf("missing Bearer status = %d, want 401", res.StatusCode)
	}
	// Security headers present
	if res.Header.Get("X-Content-Type-Options") != "nosniff" || res.Header.Get("Referrer-Policy") != "no-referrer" {
		t.Errorf("missing security headers: %v", res.Header)
	}
	csp := res.Header.Get("Content-Security-Policy")
	for _, want := range []string{"script-src 'self' 'unsafe-eval';", "frame-ancestors 'none'", "connect-src 'self' wss://127.0.0.1:"} {
		if !strings.Contains(csp, want) {
			t.Errorf("policy %q lacks %q", csp, want)
		}
	}
}

func TestPolicyLeavesOutStrangeHosts(t *testing.T) {
	r := httptest.NewRequest(http.MethodGet, "/", nil)
	r.Host = "evil; script-src *"
	if csp := contentPolicy(r); strings.Contains(csp, "evil") {
		t.Errorf("the host went into the policy: %s", csp)
	}
}

func TestOnlyWhoIsStillThereReachesLiveKit(t *testing.T) {
	livekit := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte("livekit"))
	}))
	defer livekit.Close()
	srv := newServerWith(t, livekit.URL)
	var leader, ada session
	post(t, srv.URL+"/api/rooms", "", nameRequest{"Leitung"}, &leader)
	post(t, srv.URL+"/api/rooms/"+leader.Code+"/players", "", nameRequest{"Ada"}, &ada)
	var grant struct{ Token string }
	if code := post(t, srv.URL+"/api/rooms/"+leader.Code+"/voice", ada.Token, nil, &grant); code != http.StatusOK {
		t.Fatalf("voice: %d", code)
	}
	validate := func(token string) int {
		t.Helper()
		res, err := http.Get(srv.URL + "/rtc/validate?access_token=" + token)
		if err != nil {
			t.Fatal(err)
		}
		res.Body.Close()
		return res.StatusCode
	}
	if code := validate(grant.Token); code != http.StatusOK {
		t.Fatalf("a fresh token: %d", code)
	}
	if code := validate(grant.Token[:len(grant.Token)-2] + "xx"); code != http.StatusUnauthorized {
		t.Errorf("a forged token: %d", code)
	}
	if code := validate(""); code != http.StatusUnauthorized {
		t.Errorf("no token: %d", code)
	}
	l, a := dial(t, srv, leader), dial(t, srv, ada)
	st := a.until(func(m message) bool { return m.State != nil })
	l.send(map[string]any{"type": "kick", "target": st.State.You.ID})
	deadline := time.Now().Add(5 * time.Second)
	for validate(grant.Token) != http.StatusUnauthorized {
		if time.Now().After(deadline) {
			t.Fatal("the token of whoever was thrown out still reaches LiveKit")
		}
		time.Sleep(10 * time.Millisecond)
	}
}

func TestAddressesThatAskTooOftenWait(t *testing.T) {
	h := New(room.NewHub(room.Options{}), nil, nil)
	status := func(addr string) int {
		req := httptest.NewRequest(http.MethodPost, "/api/rooms", strings.NewReader(`{"name":"Ada"}`))
		req.Header.Set("Content-Type", "application/json")
		req.RemoteAddr = addr
		w := httptest.NewRecorder()
		h.ServeHTTP(w, req)
		return w.Code
	}
	for i := range 10 {
		if code := status("198.51.100.1:1000"); code != http.StatusCreated {
			t.Fatalf("room %d: %d", i+1, code)
		}
	}
	if code := status("198.51.100.1:1001"); code != http.StatusTooManyRequests {
		t.Errorf("the eleventh room at once: %d", code)
	}
	if code := status("198.51.100.2:1000"); code != http.StatusCreated {
		t.Errorf("somebody else: %d", code)
	}
	if code := status("127.0.0.1:1000"); code != http.StatusCreated {
		t.Errorf("this machine: %d", code)
	}
}

func TestStatsEndpoint(t *testing.T) {
	srv := newServer(t)
	var leader struct{ Code string }
	post(t, srv.URL+"/api/rooms", "", nameRequest{"Leitung"}, &leader)
	res, err := http.Get(srv.URL + "/api/stats")
	if err != nil {
		t.Fatal(err)
	}
	defer res.Body.Close()
	body, _ := io.ReadAll(res.Body)
	// Nobody is connected to the room yet, and nothing else is told: no
	// codes, names or games.
	if res.StatusCode != http.StatusOK || strings.TrimSpace(string(body)) != `{"rooms":0,"players":0}` {
		t.Errorf("stats = %d %s", res.StatusCode, body)
	}
}
