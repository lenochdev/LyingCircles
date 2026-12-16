// Package roleset describes the content of a game: sides, groups and roles.
// The engine never interprets abilities, so a new set is pure data.
package roleset

import (
	_ "embed"
	"encoding/json"
	"errors"
	"fmt"
)

type Side string

const (
	Good Side = "good"
	Evil Side = "evil"
)

func (s Side) Valid() bool { return s == Good || s == Evil }

type Set struct {
	ID     string          `json:"id"`
	Name   string          `json:"name"`
	Intro  string          `json:"intro"`
	Sides  map[Side]string `json:"sides"`
	Groups []Group         `json:"groups"`
	// Setup maps a player count to the suggested number of roles per group.
	Setup map[int]map[string]int `json:"setup"`
	Roles []Role                 `json:"roles"`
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

const maxRoles = 150

// Validate checks everything the engine and the UI rely on.
func (s *Set) Validate() error {
	if s.ID == "" || s.Name == "" {
		return errors.New("Rollenset braucht id und name")
	}
	if s.Sides[Good] == "" || s.Sides[Evil] == "" {
		return errors.New("Rollenset braucht Namen für die Seiten good und evil")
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

//go:embed sternwarte.json
var defaultJSON []byte

// Default returns the set that ships with the server.
func Default() *Set {
	var s Set
	if err := json.Unmarshal(defaultJSON, &s); err != nil {
		panic("roleset: " + err.Error())
	}
	if err := s.Validate(); err != nil {
		panic("roleset: " + err.Error())
	}
	return &s
}
