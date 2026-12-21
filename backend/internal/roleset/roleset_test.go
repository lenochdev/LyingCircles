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
	for id, icon := range defaultIcons {
		if !validIcon(icon) || icon == "" {
			t.Errorf("default icon of %s: %q", id, icon)
		}
	}
}

// The suggested splits keep evil a minority of a fifth to two fifths.
func TestSuggestionsAreBalanced(t *testing.T) {
	tables := map[string]map[int]map[string]int{}
	sides := map[string]map[string]Side{}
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
		{"6 people", "server.roleset.badSplit", 6, func(s *Set) { s.Setup[6] = map[string]int{"begabte": 20, "clan": -14} }},
		{"unknown", "server.roleset.unknownGroup", 0, func(s *Set) { s.Roles[0].Group = "?" }},
		{"incomplete", "server.roleset.roleIncomplete", 0, func(s *Set) { s.Roles[0].Ability = text.Text{} }},
		// There are only 8.
		{"15 people", "server.roleset.badSplit", 15, func(s *Set) { s.Setup = map[int]map[string]int{15: {"begabte": 15}} }},
		{"zero setup", "server.roleset.badSplit", 0, func(s *Set) { s.Setup = map[int]map[string]int{0: {}} }},
		{"huge max", "server.roleset.roleIncomplete", 0, func(s *Set) { s.Roles[0].Max = 1 << 62 }},
		{"negative max", "server.roleset.roleIncomplete", 0, func(s *Set) { s.Roles[0].Max = -1 }},
		{"unknown side", "server.roleset.needSides", 0, func(s *Set) { s.Sides["neutral"] = text.Same("Neutral") }},
		// Pictures only come from the web.
		{"picture", "server.roleset.badImage", 0, func(s *Set) { s.Roles[0].Image = []string{"https://example.org/a.png", "data:image/png;base64,AA"} }},
		{"pictures", "server.roleset.badImage", 0, func(s *Set) { s.Roles[0].Image = slices.Repeat([]string{"https://example.org/a.png"}, 4) }},
		{"modifier", "server.roleset.unknownModifier", 0, func(s *Set) { s.Roles[0].Modifiers = []string{"everything"} }},
		{"special rules", "server.roleset.specialRules", 0, func(s *Set) { s.SpecialRules = []text.Text{text.Same("One."), {}} }},
		{"long special rule", "server.roleset.specialRules", 0, func(s *Set) { s.SpecialRules = []text.Text{text.Same(strings.Repeat("x", 501))} }},
		{"pair rule", "server.roleset.pairRule", 0, func(s *Set) {
			s.PairRules = []PairRule{{Roles: [2]string{"seherin", "nobody"}, Text: text.Same("Never.")}}
		}},
		{"pair rule of one", "server.roleset.pairRule", 0, func(s *Set) {
			s.PairRules = []PairRule{{Roles: [2]string{"seherin", "seherin"}, Text: text.Same("Alone.")}}
		}},
		{"pair rule without text", "server.roleset.pairRule", 0, func(s *Set) { s.PairRules = []PairRule{{Roles: [2]string{"seherin", "vampir"}}} }},
		{"night step", "server.roleset.nightStep", 0, func(s *Set) { s.NightSteps = []NightStep{{ID: "dusk"}} }},
	} {
		s := load("vampire")
		c.change(s)
		err := s.Validate()
		var e text.Error
		if !errors.As(err, &e) || e.Key != c.key || c.count != 0 && e.Text().Args()["count"] != c.count {
			t.Errorf("%s: got %v", c.name, err)
		}
	}
	s := load("vampire")
	s.PairRules = []PairRule{{Roles: [2]string{"vampir", "seherin"}, Text: text.Same("The Seer sees the Vampire.")}}
	s.NightSteps = []NightStep{{ID: "dusk", Name: text.Same("Dusk"), FirstNight: 1}}
	s.SpecialRules = []text.Text{text.Same("Nobody may show their role.")}
	if err := s.Validate(); err != nil {
		t.Errorf("a set with rules of its own: %v", err)
	}
}

// The sets that come with the server are templates for sets of one's own, so
// they can be loaded as they are. Messages of the catalog cannot: only the
// server names them.
func TestParseOwnSets(t *testing.T) {
	for _, id := range []string{"sternwarte", "vampire", "mafia"} {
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
			m["words"].(map[string]any)["rooms"] = []any{"Kitchen", map[string]any{"key": "server.table.full"}}
		},
	} {
		b, _ := files.ReadFile("vampire.json")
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
