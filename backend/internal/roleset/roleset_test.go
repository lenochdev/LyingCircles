package roleset

import (
	"encoding/json"
	"errors"
	"math"
	"reflect"
	"slices"
	"strings"
	"testing"

	"lyingcircles.com/internal/text"
)

func TestBuiltin(t *testing.T) {
	for _, s := range Builtin() {
		if s.Text.IsZero() || s.Intro.IsZero() {
			t.Errorf("%s: text or intro is missing", s.ID)
		}
		// Everybody reads the built-in sets in their own language.
		texts := []text.Text{s.Name, s.Text, s.Intro, s.Sides[Good], s.Sides[Evil]}
		w := s.Words
		texts = append(texts, w.Hall, w.Chamber, w.Alive, w.Dead, w.Kill, w.Revive, w.Banish, w.Banished)
		texts = append(texts, w.Rooms...)
		for _, g := range s.Groups {
			texts = append(texts, g.Name)
		}
		for _, r := range s.Roles {
			texts = append(texts, r.Name, r.Ability)
			if !r.Hint.IsZero() {
				texts = append(texts, r.Hint)
			}
		}
		for _, x := range texts {
			if x.En == "" || x.De == "" {
				t.Errorf("%s: %q is not in English and German", s.ID, x)
			}
		}
		lo, hi := s.Players()
		for n := lo; n <= hi; n++ {
			if s.Setup[n] == nil {
				t.Errorf("%s: no suggestion for %d players", s.ID, n)
			}
		}
		for _, r := range s.Roles {
			// The group wakes as one, so its roles have the same place in the night.
			if g := s.Group(r.Group); !g.Den.IsZero() && (r.FirstNight != 20 || r.OtherNights != 20) {
				t.Errorf("%s: %s does not wake with the others in %s", s.ID, r.Name, g.Den)
			}
		}
	}
}

// Every role has an icon of its own, so that its tokens and the reminders it brings
// along can be told apart where there is no room for its name.
func TestIcons(t *testing.T) {
	unique := func(where string, roles []Role) {
		seen := map[string]string{}
		for _, r := range roles {
			if r.Icon == "" || !validIcon(r.Icon) {
				t.Errorf("%s: %s has no icon", where, r.ID)
			}
			if other, ok := seen[r.Icon]; ok {
				t.Errorf("%s: %s and %s both have the icon %q", where, other, r.ID, r.Icon)
			}
			seen[r.Icon] = r.ID
		}
	}
	for _, s := range Builtin() {
		unique(s.ID, s.Roles)
	}
	unique("catalog", CatalogRoles(""))
	for id := range botcIcons {
		if _, ok := catalog.Roles[id]; !ok {
			t.Errorf("catalog: icon for %s, who is not in it", id)
		}
	}
	// The pictures of the publisher stay out, also when a script names the character.
	if s, err := ParseBotC([]byte(`["imp", {"id": "poisoner", "ability": "Own words."}]`)); err != nil {
		t.Fatal(err)
	} else if imp, poisoner := s.Role("imp"), s.Role("poisoner"); imp.Icon != "flame" || len(imp.Image) > 0 ||
		poisoner.Icon != "flask-round" || len(poisoner.Image) > 0 {
		t.Errorf("imp %+v, poisoner %+v", imp, poisoner)
	}
}

// The suggested splits keep evil a minority of a fifth to two fifths, as in
// the games these sets follow, and the Clocktower table is the usual one.
func TestSuggestionsAreBalanced(t *testing.T) {
	tables := map[string]map[int]map[string]int{"botc": botcSetupTable()}
	sides := map[string]map[string]Side{"botc": {"townsfolk": Good, "outsider": Good, "minion": Evil, "demon": Evil}}
	for _, s := range Builtin() {
		tables[s.ID] = s.Setup
		sides[s.ID] = map[string]Side{}
		for _, g := range s.Groups {
			sides[s.ID][g.ID] = g.Side
		}
	}
	for id, setup := range tables {
		for n, counts := range setup {
			evil := 0
			for group, c := range counts {
				if sides[id][group] == Evil {
					evil += c
				}
			}
			if share := float64(evil) / float64(n); share < 0.15 || share > 0.4 {
				t.Errorf("%s with %d players: %d evil", id, n, evil)
			}
		}
	}
	if b := botcSetupTable(); b[5]["outsider"] != 0 || b[9]["outsider"] != 2 || b[10]["minion"] != 2 || b[13]["minion"] != 3 || len(b) != 11 {
		t.Errorf("the Clocktower table: %v", b)
	}
	for _, s := range Builtin() {
		if lo, hi := s.Players(); lo > 6 || hi < 15 {
			t.Errorf("%s suggests roles for %d to %d players", s.ID, lo, hi)
		}
	}
}

// Sets from before there were other games do not know words and rules.
func TestOldSetsStillWork(t *testing.T) {
	b, _ := files.ReadFile("sternwarte.json")
	var m map[string]any
	json.Unmarshal(b, &m)
	for _, k := range []string{"text", "words", "rules"} {
		delete(m, k)
	}
	b, _ = json.Marshal(m)
	var s Set
	if err := json.Unmarshal(b, &s); err != nil {
		t.Fatal(err)
	}
	s.Complete()
	if err := s.Validate(); err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(s.Words, sternwarte.Words) || *s.Rules != *sternwarte.Rules {
		t.Errorf("completed with %+v %+v", s.Words, s.Rules)
	}
	if s.Setup == nil {
		t.Error("Complete must initialize Setup so it does not serialize as null")
	}
	if s.Rules == sternwarte.Rules {
		t.Error("Complete must clone Rules instead of sharing sternwarte's pointer")
	}
}

func TestValidate(t *testing.T) {
	for _, c := range []struct {
		name, key string
		count     float64 // the people of a split, where it matters
		change    func(*Set)
	}{
		{"vote", "server.roleset.voteRule", 0, func(s *Set) { s.Rules.Vote = "dice" }},
		{"side rooms", "server.roleset.tooManyRooms", 0, func(s *Set) { s.Words.Rooms = make([]text.Text, 10) }},
		{"words", "server.roleset.wordLength", 0, func(s *Set) { s.Words.Hall = text.Same(strings.Repeat("x", 31)) }},
		// A translation must fit as well.
		{"German", "server.roleset.wordLength", 0, func(s *Set) { s.Words.Hall = text.Text{En: "Square", De: strings.Repeat("x", 31)} }},
		{"night room", "server.roleset.denTooLong", 0, func(s *Set) { s.Groups[0].Den = text.Same(strings.Repeat("x", 31)) }},
		{"6 people", "server.roleset.badSplit", 6, func(s *Set) { s.Setup[6] = map[string]int{"begabte": 20, "rudel": -14} }},
		{"unknown", "server.roleset.unknownGroup", 0, func(s *Set) { s.Roles[0].Group = "?" }},
		{"incomplete", "server.roleset.roleIncomplete", 0, func(s *Set) { s.Roles[0].Ability = text.Text{} }},
		// There are only 8.
		{"15 people", "server.roleset.badSplit", 15, func(s *Set) { s.Setup = map[int]map[string]int{15: {"begabte": 15}} }},
		{"zero setup", "server.roleset.badSplit", 0, func(s *Set) { s.Setup = map[int]map[string]int{0: {}} }},
		{"huge max", "server.roleset.roleIncomplete", 0, func(s *Set) { s.Roles[0].Max = 1 << 62 }},
		{"negative max", "server.roleset.roleIncomplete", 0, func(s *Set) { s.Roles[0].Max = -1 }},
		{"unknown side", "server.roleset.needSides", 0, func(s *Set) { s.Sides["neutral"] = text.Same("Neutral") }},
		// Pages and pictures only come from the web.
		{"logo", "server.roleset.badLink", 0, func(s *Set) { s.Logo = "javascript:alert(1)" }},
		{"almanac", "server.roleset.badLink", 0, func(s *Set) { s.Almanac = "//example.org/almanac" }},
		{"picture", "server.roleset.badImage", 0, func(s *Set) { s.Roles[0].Image = []string{"https://example.org/a.png", "data:image/png;base64,AA"} }},
		{"pictures", "server.roleset.badImage", 0, func(s *Set) { s.Roles[0].Image = slices.Repeat([]string{"https://example.org/a.png"}, 4) }},
	} {
		s := load("werwoelfe")
		c.change(s)
		err := s.Validate()
		var e text.Error
		if !errors.As(err, &e) || e.Key != c.key || c.count != 0 && e.Text().Args()["count"] != c.count {
			t.Errorf("%s: got %v", c.name, err)
		}
	}
	if got := CatalogRoles("not-a-team"); got == nil || len(got) != 0 {
		t.Errorf("CatalogRoles unknown team = %v, want empty slice", got)
	}
}

// The sets that come with the server are templates for sets of one's own, so
// they can be loaded as they are. Messages of the catalog cannot: only the
// server names them.
func TestParseOwnSets(t *testing.T) {
	for _, id := range []string{"sternwarte", "werwoelfe", "mafia"} {
		b, _ := files.ReadFile(id + ".json")
		if _, err := Parse(b); err != nil {
			t.Errorf("%s: %v", id, err)
		}
	}
	for at, change := range map[string]func(m map[string]any){
		"roles.2.name": func(m map[string]any) {
			m["roles"].([]any)[2].(map[string]any)["name"] = map[string]any{"key": "server.table.full"}
		},
		"words.rooms.1": func(m map[string]any) {
			m["words"].(map[string]any)["rooms"] = []any{"Kitchen", map[string]any{"key": "server.botc.words.mill"}}
		},
	} {
		b, _ := files.ReadFile("werwoelfe.json")
		var m map[string]any
		if err := json.Unmarshal(b, &m); err != nil {
			t.Fatal(err)
		}
		change(m)
		b, _ = json.Marshal(m)
		_, err := Parse(b)
		var e text.Error
		if !errors.As(err, &e) || e != text.Err("server.roleset.catalogText").With("field", at) {
			t.Errorf("%s: got %v", at, err)
		}
	}
}

// Sets written for other times per seat still work, with the nearest one.
func TestTheTimePerSeatIsTheNearestThatWorks(t *testing.T) {
	for in, want := range map[float64]float64{0: 2, 0.1: 0.4, 1.5: 1.6, 1.3: 1.4, 2: 2, 5: 3, 60: 3} {
		if got := NearestVoteSeconds(in); math.Abs(got-want) > 1e-9 || !ValidVoteSeconds(got) {
			t.Errorf("%v: %v, want %v", in, got, want)
		}
	}
}
