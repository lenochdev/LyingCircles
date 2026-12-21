package roleset

import (
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"sync"
	"unicode/utf8"

	"lyingcircles.com/internal/text"
)

// The catalog of the server is a library of roles that whoever runs the server
// loads at the start, from files in the format of role sets, see
// LoadCatalogDir. Role sets can name its roles by their id instead of
// describing them, and the game masters can bring its travellers and global
// roles into any game that allows them. It is empty unless somebody loads it:
// the server brings no roles of other games along.
type library struct {
	groups map[string]Group
	// order is the order of the groups, as the files bring them.
	order      []string
	roles      map[string]Role
	pairRules  []PairRule
	nightSteps map[string]NightStep
}

var (
	catalogMu sync.RWMutex
	catalog   = newLibrary()
	// defaultIcons are the Lucide icons of roles that come without one, by id.
	defaultIcons = loadDefaultIcons()
)

func newLibrary() *library {
	return &library{groups: map[string]Group{}, roles: map[string]Role{}, nightSteps: map[string]NightStep{}}
}

func loadDefaultIcons() map[string]string {
	b, err := files.ReadFile("botc_icons.json")
	if err != nil {
		panic("botc_icons.json: " + err.Error())
	}
	var icons map[string]string
	if err := json.Unmarshal(b, &icons); err != nil {
		panic("botc_icons.json: " + err.Error())
	}
	return icons
}

// LoadCatalogFile adds the roles of a role set in a file to the catalog.
func LoadCatalogFile(path string) error {
	b, err := os.ReadFile(path)
	if err != nil {
		return err
	}
	return MergeCatalog(b)
}

// LoadCatalogDir adds the roles of all .json files in dir to the catalog, in
// the order of their names. A role in a later file replaces one of the same id.
func LoadCatalogDir(dir string) error {
	entries, err := os.ReadDir(dir)
	if err != nil {
		return err
	}
	for _, e := range entries {
		if e.IsDir() || !strings.HasSuffix(strings.ToLower(e.Name()), ".json") {
			continue
		}
		if err := LoadCatalogFile(filepath.Join(dir, e.Name())); err != nil {
			return fmt.Errorf("%s: %w", e.Name(), err)
		}
	}
	return nil
}

// MergeCatalog adds the groups, roles, pair rules and night steps of a role
// set to the catalog. It may name roles of the catalog loaded before it.
func MergeCatalog(raw []byte) error {
	s, err := Parse(raw)
	if err != nil {
		return err
	}
	catalogMu.Lock()
	defer catalogMu.Unlock()
	for _, g := range s.Groups {
		if _, ok := catalog.groups[g.ID]; !ok {
			catalog.order = append(catalog.order, g.ID)
		}
		catalog.groups[g.ID] = g
	}
	for _, r := range s.Roles {
		catalog.roles[r.ID] = r
	}
	for _, p := range s.PairRules {
		pair := canonicalPair(p.Roles[0], p.Roles[1])
		catalog.pairRules = slices.DeleteFunc(catalog.pairRules, func(q PairRule) bool { return q.Roles == pair })
		catalog.pairRules = append(catalog.pairRules, PairRule{Roles: pair, Text: p.Text})
	}
	for _, n := range s.NightSteps {
		catalog.nightSteps[n.ID] = n
	}
	return nil
}

// resetCatalog empties the catalog, for tests.
func resetCatalog() {
	catalogMu.Lock()
	defer catalogMu.Unlock()
	catalog = newLibrary()
}

func canonicalPair(a, b string) [2]string {
	if a > b {
		a, b = b, a
	}
	return [2]string{a, b}
}

// CatalogSet returns what the catalog holds, as a set that is not complete:
// its groups in their order, its roles by id, its pair rules and its night
// steps by id.
func CatalogSet() *Set {
	catalogMu.RLock()
	defer catalogMu.RUnlock()
	s := &Set{PairRules: slices.Clone(catalog.pairRules)}
	for _, id := range catalog.order {
		s.Groups = append(s.Groups, catalog.groups[id])
	}
	for _, r := range catalog.roles {
		s.Roles = append(s.Roles, r)
	}
	slices.SortFunc(s.Roles, func(a, b Role) int { return strings.Compare(a.ID, b.ID) })
	for _, n := range catalog.nightSteps {
		s.NightSteps = append(s.NightSteps, n)
	}
	slices.SortFunc(s.NightSteps, func(a, b NightStep) int { return strings.Compare(a.ID, b.ID) })
	return s
}

// CatalogRoles returns the roles of the catalog whose groups are of the kind,
// all for "", in the order of their groups and then by name.
func CatalogRoles(kind GroupKind) []Role {
	catalogMu.RLock()
	defer catalogMu.RUnlock()
	out := []Role{}
	for _, r := range catalog.roles {
		if kind == "" || catalog.groups[r.Group].Kind == kind {
			out = append(out, r)
		}
	}
	slices.SortFunc(out, func(a, b Role) int {
		return cmp.Or(
			cmp.Compare(slices.Index(catalog.order, a.Group), slices.Index(catalog.order, b.Group)),
			strings.Compare(a.Name.En, b.Name.En),
			strings.Compare(a.ID, b.ID),
		)
	})
	return out
}

// WithCatalogRole returns a set with the role id in it: s itself if it has the
// role, otherwise a copy of s with the role of the catalog, its group, and the
// pair rules of the catalog that now apply. With allowedKinds, only roles of
// groups of those kinds are taken.
func (s *Set) WithCatalogRole(id string, allowedKinds ...GroupKind) (*Set, *Role, error) {
	allowed := func(kind GroupKind) bool { return len(allowedKinds) == 0 || slices.Contains(allowedKinds, kind) }
	if existing := s.Role(id); existing != nil {
		if !allowed(s.RoleKind(id)) {
			return nil, nil, errNoFit(id)
		}
		return s, existing, nil
	}

	catalogMu.RLock()
	defer catalogMu.RUnlock()
	role, ok := catalog.roles[id]
	if !ok {
		return nil, nil, text.Err("server.led.noRole")
	}
	group := catalog.groups[role.Group]
	if !allowed(group.Kind) {
		return nil, nil, errNoFit(id)
	}
	next := s.Clone()
	if own := next.Group(group.ID); own == nil {
		next.Groups = append(next.Groups, group)
	} else if own.Kind != group.Kind {
		return nil, nil, errNoFit(id)
	}
	next.Roles = append(next.Roles, role)
	next.fitNight(len(next.Roles) - 1)
	next.addCatalogPairRules()
	if err := next.Validate(); err != nil {
		return nil, nil, err
	}
	return next, next.Role(role.ID), nil
}

// addCatalogPairRules adds the pair rules of the catalog for two roles that are
// both in s, unless s says something about them itself. The caller holds
// catalogMu.
func (s *Set) addCatalogPairRules() {
	present := map[string]bool{}
	for _, r := range s.Roles {
		present[r.ID] = true
	}
	known := map[[2]string]bool{}
	for _, p := range s.PairRules {
		known[canonicalPair(p.Roles[0], p.Roles[1])] = true
	}
	for _, p := range catalog.pairRules {
		if present[p.Roles[0]] && present[p.Roles[1]] && !known[p.Roles] {
			s.PairRules = append(s.PairRules, p)
			known[p.Roles] = true
		}
	}
}

// fitNight gives the role at i, which comes from the catalog, its places in
// both nights of a set that has an order already: before the first role or
// step that the catalog puts later, or else at the end, as in sets whose roles
// the catalog does not know. Whatever comes after it moves on by 10. The
// caller holds catalogMu.
func (s *Set) fitNight(i int) {
	type slot struct {
		// order is where the catalog puts it, 0 if it does not know it.
		order int
		place *int
	}
	for _, first := range []bool{true, false} {
		night := func(firstNight, otherNights *int) *int {
			if first {
				return firstNight
			}
			return otherNights
		}
		own := night(&s.Roles[i].FirstNight, &s.Roles[i].OtherNights)
		if *own == 0 {
			continue
		}
		var slots []slot
		for j := range s.NightSteps {
			step, known := &s.NightSteps[j], catalog.nightSteps[s.NightSteps[j].ID]
			if place := night(&step.FirstNight, &step.OtherNights); *place > 0 {
				slots = append(slots, slot{*night(&known.FirstNight, &known.OtherNights), place})
			}
		}
		for j := range s.Roles {
			r, known := &s.Roles[j], catalog.roles[s.Roles[j].ID]
			if place := night(&r.FirstNight, &r.OtherNights); j != i && *place > 0 {
				slots = append(slots, slot{*night(&known.FirstNight, &known.OtherNights), place})
			}
		}
		slices.SortStableFunc(slots, func(a, b slot) int { return cmp.Compare(*a.place, *b.place) })
		at := 10
		if len(slots) > 0 {
			at = *slots[len(slots)-1].place + 10
		}
		for _, o := range slots {
			if o.order > *own {
				at = *o.place
				break
			}
		}
		for _, o := range slots {
			if *o.place >= at {
				*o.place += 10
			}
		}
		*own = at
	}
}

func errNoFit(id string) text.Error {
	return text.Err("server.roleset.noFit").With("id", id)
}

// Parse reads a role set, see docs/rolesets in the repository. Roles that it
// names by their id come from the catalog, with their groups if the set does
// not have them, and the pair rules of the catalog for them. Its errors are
// text.Error, for the game master.
func Parse(raw json.RawMessage) (*Set, error) {
	trimmed := bytes.TrimSpace(raw)
	if len(trimmed) == 0 {
		return nil, text.Err("server.roleset.missing")
	}
	if trimmed[0] != '{' {
		return nil, text.Err("server.roleset.notObject")
	}
	// The roles come one by one, as a role can also be the id of one in the
	// catalog.
	var doc struct {
		Set
		Roles []json.RawMessage `json:"roles"`
	}
	if err := json.Unmarshal(trimmed, &doc); err != nil {
		return nil, text.Err("server.roleset.badJSON").With("detail", jsonDetail(trimmed, err))
	}
	s := doc.Set
	for i, raw := range doc.Roles {
		r, err := parseRole(raw)
		if err != nil {
			return nil, text.Err("server.roleset.badJSON").With("detail", roleDetail(i, raw, err))
		}
		s.Roles = append(s.Roles, r)
	}
	if at := s.catalogText(); at != "" {
		return nil, text.Err("server.roleset.catalogText").With("field", at)
	}
	if err := s.fromCatalog(); err != nil {
		return nil, err
	}
	for i := range s.Roles {
		if r := &s.Roles[i]; r.Icon == "" && len(r.Image) == 0 {
			r.Icon = defaultIcons[r.ID]
		}
	}
	s.Complete()
	if err := s.Validate(); err != nil {
		return nil, err
	}
	return &s, nil
}

// DefaultIcon is the Lucide icon that the server knows for a role id, or ""
// if it knows none. Roles without an icon or picture of their own get it, see
// Parse.
func DefaultIcon(id string) string { return defaultIcons[id] }

// parseRole reads a role of a set, or the id of a role in the catalog.
func parseRole(raw json.RawMessage) (Role, error) {
	if t := bytes.TrimSpace(raw); len(t) > 0 && t[0] == '"' {
		var id string
		err := json.Unmarshal(t, &id)
		return Role{ID: id, fromCatalog: true}, err
	}
	var r Role
	err := json.Unmarshal(raw, &r)
	return r, err
}

// roleDetail is jsonDetail for the role at i, with the field in the whole set.
func roleDetail(i int, raw []byte, err error) text.Text {
	var kind *json.UnmarshalTypeError
	if errors.As(err, &kind) {
		field := fmt.Sprintf("roles.%d", i)
		if kind.Field != "" {
			field += "." + kind.Field
		}
		return text.Key("server.json.kind").With("field", field)
	}
	return jsonDetail(raw, err)
}

// fromCatalog takes the roles that s names by their id from the catalog, and
// the groups that s does not have itself but its roles name. The pair rules of
// the catalog come along for the roles of s that the catalog knows.
func (s *Set) fromCatalog() error {
	catalogMu.RLock()
	defer catalogMu.RUnlock()
	if len(catalog.roles) == 0 && !slices.ContainsFunc(s.Roles, func(r Role) bool { return r.fromCatalog }) {
		return nil
	}
	for i, r := range s.Roles {
		if !r.fromCatalog {
			continue
		}
		known, ok := catalog.roles[r.ID]
		if !ok {
			return text.Err("server.roleset.unknownRole").With("id", r.ID)
		}
		s.Roles[i] = known
	}
	for _, r := range s.Roles {
		if g, ok := catalog.groups[r.Group]; ok && s.Group(r.Group) == nil {
			s.Groups = append(s.Groups, g)
		}
	}
	s.addCatalogPairRules()
	return nil
}

// jsonDetail says what is wrong with JSON that a game master loads: the line
// and column of a mistake, or the field whose value has the wrong type. The
// errors of encoding/json would name the types of the server instead. raw is
// the JSON that err is about.
func jsonDetail(raw []byte, err error) text.Text {
	var syntax *json.SyntaxError
	var kind *json.UnmarshalTypeError
	switch {
	case errors.As(err, &syntax):
		// The mistake is the last byte that was read.
		before := raw[:min(max(syntax.Offset-1, 0), int64(len(raw)))]
		line := bytes.Count(before, []byte("\n")) + 1
		column := utf8.RuneCount(before[bytes.LastIndexByte(before, '\n')+1:]) + 1
		return text.Key("server.json.syntax").With("line", line).With("column", column)
	case errors.As(err, &kind) && kind.Field != "":
		return text.Key("server.json.kind").With("field", kind.Field)
	case errors.Is(err, text.ErrNotText):
		return text.Key("server.json.text")
	default:
		return text.Key("server.json.form")
	}
}
