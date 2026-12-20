package voice

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path"
	"slices"
	"strings"
	"testing"
	"time"
)

func TestEnforceRemovesPeopleWhoLeftOrMayNotSpeak(t *testing.T) {
	var removed []string
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if !strings.HasPrefix(r.Header.Get("Authorization"), "Bearer ey") {
			t.Error("missing token")
		}
		var in struct{ Room, Identity string }
		json.NewDecoder(r.Body).Decode(&in)
		switch path.Base(r.URL.Path) {
		case "ListRooms":
			w.Write([]byte(`{"rooms":[{"name":"abc.library"},{"name":"abc.hall"},{"name":"abc.gone"}]}`))
		case "ListParticipants":
			switch in.Room {
			case "abc.library":
				w.Write([]byte(`{"participants":[{"identity":"ada","metadata":"e1"},{"identity":"bob","metadata":"e2"},{"identity":"old","metadata":"stale"}]}`))
			case "abc.hall":
				w.Write([]byte(`{"participants":[{"identity":"cem","permission":{"can_publish":true}},` +
					`{"identity":"dan","permission":{"can_publish":true}},` +
					`{"identity":"eve","permission":{"can_subscribe":true}},` +
					`{"identity":"fay","permission":{"canPublish":true}}]}`))
			default:
				w.WriteHeader(http.StatusNotFound)
			}
		case "RemoveParticipant":
			removed = append(removed, in.Room+"/"+in.Identity)
			w.Write([]byte(`{}`))
		}
	}))
	defer srv.Close()

	s, err := New(srv.URL, "key", testSecret)
	if err != nil {
		t.Fatal(err)
	}
	where := map[string]string{"ada": "library", "bob": "hall", "old": "library", "cem": "hall", "dan": "hall", "eve": "hall", "fay": "hall"}
	epoch := map[string]string{"ada": "e1", "bob": "e2", "old": "fresh"}
	// The gallery only listens.
	listens := map[string]bool{"dan": true, "eve": true, "fay": true}
	err = s.Enforce(t.Context(), func(room, identity, metadata string) (bool, bool) {
		_, space, _ := SplitRoomName(room)
		return where[identity] == space && metadata == epoch[identity], !listens[identity]
	})
	if err != nil {
		t.Fatal(err)
	}
	slices.Sort(removed)
	if !slices.Equal(removed, []string{"abc.hall/dan", "abc.hall/fay", "abc.library/bob", "abc.library/old"}) {
		t.Errorf("removed %v", removed)
	}
}

// testSecret is long enough for New.
const testSecret = "0123456789abcdef0123456789abcdef"

func TestNewRejectsIncompleteConfig(t *testing.T) {
	short := testSecret[1:]
	for _, c := range [][3]string{{"ws://x", "k", testSecret}, {"http://x", "", testSecret}, {"http://x", "k", ""}, {"http://x", "k", short}} {
		if _, err := New(c[0], c[1], c[2]); err == nil {
			t.Errorf("%v must be rejected", c)
		}
	}
}

func TestProxyChecksTokens(t *testing.T) {
	livekit := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write([]byte("livekit"))
	}))
	defer livekit.Close()
	s, err := New(livekit.URL, "key", testSecret)
	if err != nil {
		t.Fatal(err)
	}
	other, _ := New(livekit.URL, "key", strings.Repeat("x", 32))
	// Ada is in the hall with the seat of epoch e1 and may speak; Ben only listens.
	proxy := s.Proxy(func(room, identity, metadata string) (bool, bool) {
		switch identity {
		case "ada":
			return room == "abc.hall" && metadata == "e1", true
		case "ben":
			return room == "abc.hall", false
		}
		return false, false
	})
	status := func(token string) int {
		w := httptest.NewRecorder()
		proxy.ServeHTTP(w, httptest.NewRequest(http.MethodGet, "/rtc?access_token="+token, nil))
		return w.Code
	}
	for name, c := range map[string]struct {
		token string
		want  int
	}{
		"fresh":          {s.JoinToken("abc.hall", "ada", "Ada", true, "e1"), http.StatusOK},
		"other room":     {s.JoinToken("abc.library", "ada", "Ada", true, "e1"), http.StatusUnauthorized},
		"old seat":       {s.JoinToken("abc.hall", "ada", "Ada", true, "e0"), http.StatusUnauthorized},
		"other secret":   {other.JoinToken("abc.hall", "ada", "Ada", true, "e1"), http.StatusUnauthorized},
		"listener":       {s.JoinToken("abc.hall", "ben", "Ben", false), http.StatusOK},
		"listener talks": {s.JoinToken("abc.hall", "ben", "Ben", true), http.StatusUnauthorized},
		"admin token":    {s.sign("", "", "", grant{RoomAdmin: true, Room: "abc.hall"}), http.StatusUnauthorized},
		"no token":       {"", http.StatusUnauthorized},
	} {
		if got := status(c.token); got != c.want {
			t.Errorf("%s: %d, want %d", name, got, c.want)
		}
	}
	if _, err := s.verify(s.JoinToken("abc.hall", "ada", "Ada", true, "e1"), time.Now().Add(time.Minute)); err == nil {
		t.Error("an expired token passes")
	}
}

// Whoever only listens is not shown to the others in the voice room, so that
// nobody learns who listens in from the gallery.
func TestListenersStayOutOfSight(t *testing.T) {
	s, err := New("http://127.0.0.1:1", "key", testSecret)
	if err != nil {
		t.Fatal(err)
	}
	for speaks, hidden := range map[bool]bool{true: false, false: true} {
		c, err := s.verify(s.JoinToken("abc.talk-1", "ada", "Ada", speaks), time.Now())
		if err != nil {
			t.Fatal(err)
		}
		if c.Video.Hidden != hidden {
			t.Errorf("speaks %t: hidden %t, want %t", speaks, c.Video.Hidden, hidden)
		}
	}
}
