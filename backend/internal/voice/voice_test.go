package voice

import (
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"path"
	"slices"
	"strings"
	"testing"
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

	s, err := New(srv.URL, "key", "secret")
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

func TestNewRejectsIncompleteConfig(t *testing.T) {
	for _, c := range [][3]string{{"ws://x", "k", "s"}, {"http://x", "", "s"}, {"http://x", "k", ""}} {
		if _, err := New(c[0], c[1], c[2]); err == nil {
			t.Errorf("%v must be rejected", c)
		}
	}
}
