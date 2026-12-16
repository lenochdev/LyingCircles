// Package roleset describes the content of a game: sides, groups and roles.
// The engine never interprets abilities, so a new set is pure data.
package roleset

import (
	"cmp"
	"embed"
	"encoding/json"
	"errors"
	"fmt"
	"unicode/utf8"
)

type Side string

const (
	Good Side = "good"
	Evil Side = "evil"
)

func (s Side) Valid() bool { return s == Good || s == Evil }

type Set struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	// Text is one sentence for the list of games.
	Text   string          `json:"text"`
	Intro  string          `json:"intro"`
	Words  Words           `json:"words"`
	Sides  map[Side]string `json:"sides"`
	Groups []Group         `json:"groups"`
	// Setup maps a player count to the suggested number of roles per group.
	Setup map[int]map[string]int `json:"setup"`
	Roles []Role                 `json:"roles"`
}

// Words are what things are called in the world of the set.
type Words struct {
	// Hall is where everybody meets, Rooms are for private talks, and Chamber
	// (a feminine noun) is where everybody is alone at night.
	Hall    string   `json:"hall"`
	Rooms   []string `json:"rooms"`
	Chamber string   `json:"chamber"`
	// Alive and Dead are states, "leuchtet" and "erloschen".
	Alive string `json:"alive"`
	Dead  string `json:"dead"`
	// Kill and Revive are what the leader does to somebody.
	Kill   string `json:"kill"`
	Revive string `json:"revive"`
	// Banish and Banished are what a vote does, "verbannen" and "verbannt".
	Banish   string `json:"banish"`
	Banished string `json:"banished"`
}

type Group struct {
	ID   string `json:"id"`
	Name string `json:"name"`
	Side Side   `json:"side"`
}

type Role struct {
	ID      string `json:"id"`
	Name    string `json:"name"`
	Group   string `json:"group"`
	Ability string `json:"ability"`
	// FirstNight and OtherNights are positions in the night order, 0 = sleeps.
	FirstNight  int `json:"firstNight,omitempty"`
	OtherNights int `json:"otherNights,omitempty"`
	// Hint is only meant for the leader.
	Hint string `json:"hint,omitempty"`
}

const (
	maxRoles   = 150
	maxRooms   = 9
	maxWordLen = 30
)

// Complete fills in what a set does not say. Sets used to be written for the
// observatory only, so its words are the default.
func (s *Set) Complete() {
	w, def := &s.Words, sternwarte.Words
	for _, f := range []struct{ word, def *string }{
		{&w.Hall, &def.Hall}, {&w.Chamber, &def.Chamber}, {&w.Alive, &def.Alive}, {&w.Dead, &def.Dead},
		{&w.Kill, &def.Kill}, {&w.Revive, &def.Revive}, {&w.Banish, &def.Banish}, {&w.Banished, &def.Banished},
	} {
		*f.word = cmp.Or(*f.word, *f.def)
	}
	if w.Rooms == nil {
		w.Rooms = def.Rooms
	}
}

// Players returns the smallest and largest group the set has a suggestion for.
func (s *Set) Players() (lo, hi int) {
	for n := range s.Setup {
		if lo == 0 || n < lo {
			lo = n
		}
		hi = max(hi, n)
	}
	return lo, hi
}

// Validate checks everything the engine and the UI rely on.
func (s *Set) Validate() error {
	if s.ID == "" || s.Name == "" {
		return errors.New("Rollenset braucht id und name")
	}
	if s.Sides[Good] == "" || s.Sides[Evil] == "" {
		return errors.New("Rollenset braucht Namen für die Seiten good und evil")
	}
	w := s.Words
	if len(w.Rooms) > maxRooms {
		return fmt.Errorf("Rollenset darf höchstens %d Nebenräume haben", maxRooms)
	}
	for _, word := range append([]string{w.Hall, w.Chamber, w.Alive, w.Dead, w.Kill, w.Revive, w.Banish, w.Banished}, w.Rooms...) {
		if n := utf8.RuneCountInString(word); n < 1 || n > maxWordLen {
			return fmt.Errorf("Wörter unter words müssen 1 bis %d Zeichen lang sein", maxWordLen)
		}
	}
	if len(s.Roles) == 0 || len(s.Roles) > maxRoles {
		return fmt.Errorf("Rollenset braucht 1 bis %d Rollen", maxRoles)
	}
	groups := map[string]bool{}
	for _, g := range s.Groups {
		if g.ID == "" || g.Name == "" || !g.Side.Valid() {
			return fmt.Errorf("Gruppe %q ist unvollständig", g.ID)
		}
		if groups[g.ID] {
			return fmt.Errorf("Gruppe %q ist doppelt", g.ID)
		}
		groups[g.ID] = true
	}
	roles := map[string]bool{}
	for _, r := range s.Roles {
		if r.ID == "" || r.Name == "" || r.Ability == "" {
			return fmt.Errorf("Rolle %q ist unvollständig", r.ID)
		}
		if roles[r.ID] {
			return fmt.Errorf("Rolle %q ist doppelt", r.ID)
		}
		if !groups[r.Group] {
			return fmt.Errorf("Rolle %q gehört zur unbekannten Gruppe %q", r.ID, r.Group)
		}
		roles[r.ID] = true
	}
	for n, counts := range s.Setup {
		sum := 0
		for id, c := range counts {
			if !groups[id] || c < 0 {
				return fmt.Errorf("Aufteilung für %d Personen ist ungültig", n)
			}
			sum += c
		}
		if sum != n {
			return fmt.Errorf("Aufteilung für %d Personen ergibt %d Rollen", n, sum)
		}
	}
	return nil
}

func (s *Set) Role(id string) *Role {
	for i := range s.Roles {
		if s.Roles[i].ID == id {
			return &s.Roles[i]
		}
	}
	return nil
}

//go:embed *.json
var files embed.FS

var sternwarte = load("sternwarte")

// Builtin returns the sets that ship with the server.
func Builtin() []*Set { return []*Set{sternwarte} }

func load(id string) *Set {
	b, err := files.ReadFile(id + ".json")
	if err != nil {
		panic(err)
	}
	var s Set
	if err := json.Unmarshal(b, &s); err != nil {
		panic("roleset " + id + ": " + err.Error())
	}
	if err := s.Validate(); err != nil {
		panic("roleset " + id + ": " + err.Error())
	}
	return &s
}
