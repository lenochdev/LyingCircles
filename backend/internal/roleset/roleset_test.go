package roleset

import (
	"encoding/json"
	"reflect"
	"strings"
	"testing"
)

func TestBuiltin(t *testing.T) {
	for _, s := range Builtin() {
		if s.Text == "" || s.Intro == "" {
			t.Errorf("%s: text or intro is missing", s.ID)
		}
		lo, hi := s.Players()
		for n := lo; n <= hi; n++ {
			if s.Setup[n] == nil {
				t.Errorf("%s: no suggestion for %d players", s.ID, n)
			}
		}
		for _, r := range s.Roles {
			// The group wakes as one, so its roles have the same place in the night.
			if g := s.Group(r.Group); g.Den != "" && (r.FirstNight != 20 || r.OtherNights != 20) {
				t.Errorf("%s: %s does not wake with the others in %s", s.ID, r.Name, g.Den)
			}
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
}

func TestValidate(t *testing.T) {
	for want, change := range map[string]func(*Set){
		"vote":        func(s *Set) { s.Rules.Vote = "dice" },
		"Nebenräume":  func(s *Set) { s.Words.Rooms = make([]string, 10) },
		"words":       func(s *Set) { s.Words.Hall = strings.Repeat("x", 31) },
		"Nachtraum":   func(s *Set) { s.Groups[0].Den = strings.Repeat("x", 31) },
		"6 Personen":  func(s *Set) { s.Setup[6] = map[string]int{"begabte": 20, "rudel": -14} },
		"unbekannten": func(s *Set) { s.Roles[0].Group = "?" },
		"unvollständ": func(s *Set) { s.Roles[0].Ability = "" },
		"15 Personen": func(s *Set) { s.Setup = map[int]map[string]int{15: {"begabte": 15}} }, // there are only 8
	} {
		s := load("werwoelfe")
		change(s)
		if err := s.Validate(); err == nil || !strings.Contains(err.Error(), want) {
			t.Errorf("%s: got %v", want, err)
		}
	}
}
