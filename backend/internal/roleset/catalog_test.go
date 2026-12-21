package roleset

import (
	"encoding/json"
	"errors"
	"os"
	"path/filepath"
	"slices"
	"testing"

	"lyingcircles.com/internal/text"
)

// withCatalog loads testdata/catalog.json as the catalog of the server, and
// empties it again after the test.
func withCatalog(t *testing.T) {
	t.Helper()
	resetCatalog()
	t.Cleanup(resetCatalog)
	if err := LoadCatalogFile(filepath.Join("testdata", "catalog.json")); err != nil {
		t.Fatal(err)
	}
}

func nightOf(s *Set, first bool) []string {
	type entry struct {
		id    string
		place int
	}
	var night []entry
	add := func(id string, firstNight, otherNights int) {
		if place := map[bool]int{true: firstNight, false: otherNights}[first]; place > 0 {
			night = append(night, entry{id, place})
		}
	}
	for _, n := range s.NightSteps {
		add(n.ID, n.FirstNight, n.OtherNights)
	}
	for _, r := range s.Roles {
		add(r.ID, r.FirstNight, r.OtherNights)
	}
	slices.SortStableFunc(night, func(a, b entry) int { return a.place - b.place })
	var ids []string
	for _, e := range night {
		ids = append(ids, e.id)
	}
	return ids
}

func errKey(err error) string {
	var e text.Error
	if errors.As(err, &e) {
		return e.Key
	}
	return ""
}

// The server brings no roles along: the catalog is what its operator loads.
func TestTheCatalogIsEmptyUntilLoaded(t *testing.T) {
	resetCatalog()
	if got := CatalogRoles(""); got == nil || len(got) != 0 {
		t.Errorf("roles of the empty catalog: %v", got)
	}
	if _, err := Parse(json.RawMessage(`{"id": "x", "name": "X", "sides": {"good": "G", "evil": "E"}, "roles": ["lehrling"]}`)); errKey(err) != "server.roleset.unknownRole" {
		t.Errorf("a role the catalog does not have: %v", err)
	}
}

func TestCatalogListsTravellersAndGlobalRoles(t *testing.T) {
	withCatalog(t)
	ids := func(roles []Role) []string {
		var out []string
		for _, r := range roles {
			out = append(out, r.ID)
		}
		return out
	}
	if got := ids(CatalogRoles(GroupTraveller)); !slices.Equal(got, []string{"laufbursche", "dieb"}) {
		t.Errorf("travellers: %v", got)
	}
	if got := ids(CatalogRoles(GroupGlobal)); !slices.Equal(got, []string{"schutzengel", "spielzeug"}) {
		t.Errorf("global roles: %v", got)
	}
	if got := ids(CatalogRoles("")); len(got) != 6 || got[0] != "lehrling" {
		t.Errorf("all roles, in the order of their groups: %v", got)
	}
	if got := CatalogRoles("nothing"); got == nil || len(got) != 0 {
		t.Errorf("roles of an unknown kind: %v", got)
	}
}

func TestCatalogSet(t *testing.T) {
	withCatalog(t)
	s := CatalogSet()
	if len(s.Groups) != 4 || s.Groups[0].ID != "dorf" || len(s.Roles) != 6 || s.Roles[0].ID != "dieb" ||
		len(s.PairRules) != 1 || len(s.NightSteps) != 1 {
		t.Errorf("%+v", s)
	}
}

// A set can name roles of the catalog by their id. They come with their groups
// and the pair rules of the catalog for them.
func TestASetNamesRolesOfTheCatalog(t *testing.T) {
	withCatalog(t)
	s, err := Parse(json.RawMessage(`{
		"id": "kurz", "name": "Short", "sides": {"good": "Good", "evil": "Evil"},
		"groups": [{"id": "dorf", "name": "Our village", "side": "good"}],
		"roles": ["lehrling", "meister", {"id": "wache", "name": "Guard", "group": "dorf", "ability": "Watch."}]
	}`))
	if err != nil {
		t.Fatal(err)
	}
	if r := s.Role("meister"); r == nil || r.Ability != text.Same("Teach.") || r.Icon != "crown" || s.Group("nacht") == nil {
		t.Errorf("the master and the group of the night: %+v, %+v", r, s.Groups)
	}
	if g := s.Group("dorf"); g.Name != text.Same("Our village") || len(s.Groups) != 2 {
		t.Errorf("the set keeps its own group: %+v", s.Groups)
	}
	if len(s.PairRules) != 1 || s.PairRules[0].Roles != [2]string{"lehrling", "meister"} {
		t.Errorf("pair rules: %+v", s.PairRules)
	}
}

// A role from the catalog goes where the catalog puts it in the night, among
// the roles it knows, and at the end of a set whose roles it does not know.
func TestWithCatalogRoleFitsTheNight(t *testing.T) {
	withCatalog(t)
	s, err := Parse(json.RawMessage(`{
		"id": "nacht", "name": "Night", "sides": {"good": "Good", "evil": "Evil"},
		"nightSteps": [{"id": "erwachen", "name": "Waking", "firstNight": 10}],
		"roles": ["lehrling", "meister"]
	}`))
	if err != nil {
		t.Fatal(err)
	}
	next := s
	for _, add := range []struct {
		id   string
		kind GroupKind
	}{{"laufbursche", GroupTraveller}, {"dieb", GroupTraveller}, {"spielzeug", GroupGlobal}} {
		if next, _, err = next.WithCatalogRole(add.id, add.kind); err != nil {
			t.Fatal(err)
		}
	}
	if got := nightOf(next, true); !slices.Equal(got, []string{"erwachen", "laufbursche", "lehrling"}) {
		t.Errorf("first night: %v", got)
	}
	if got := nightOf(next, false); !slices.Equal(got, []string{"dieb", "laufbursche", "meister", "spielzeug"}) {
		t.Errorf("other nights: %v", got)
	}
	if got := nightOf(s, false); !slices.Equal(got, []string{"meister"}) || next == s {
		t.Errorf("the set itself changed: %v", got)
	}
	if _, _, err := s.WithCatalogRole("lehrling", GroupTraveller); errKey(err) != "server.roleset.noFit" {
		t.Errorf("a role of the wrong kind: %v", err)
	}
	if _, _, err := s.WithCatalogRole("niemand", GroupTraveller); errKey(err) != "server.led.noRole" {
		t.Errorf("a role nobody knows: %v", err)
	}

	own, _, err := sternwarte.WithCatalogRole("laufbursche", GroupTraveller)
	if err != nil {
		t.Fatal(err)
	}
	for _, first := range []bool{true, false} {
		mine := slices.DeleteFunc(nightOf(own, first), func(id string) bool { return id == "laufbursche" })
		if night := nightOf(own, first); night[len(night)-1] != "laufbursche" || !slices.Equal(mine, nightOf(sternwarte, first)) {
			t.Errorf("first night %v: %v", first, night)
		}
	}
}

// Later files replace roles of earlier ones, and a broken file names itself.
func TestLoadCatalogDir(t *testing.T) {
	resetCatalog()
	t.Cleanup(resetCatalog)
	dir := t.TempDir()
	write := func(name, content string) {
		if err := os.WriteFile(filepath.Join(dir, name), []byte(content), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	base, _ := os.ReadFile(filepath.Join("testdata", "catalog.json"))
	write("1-base.json", string(base))
	write("2-more.json", `{"id": "mehr", "name": "More", "sides": {"good": "G", "evil": "E"},
		"roles": [{"id": "dieb", "name": "Burglar", "group": "reisende", "ability": "Steal more."}]}`)
	write("notes.txt", "not a role set")
	if err := LoadCatalogDir(dir); err != nil {
		t.Fatal(err)
	}
	if r := CatalogRoles(GroupTraveller); len(r) != 2 || !slices.ContainsFunc(r, func(r Role) bool { return r.Name == text.Same("Burglar") }) {
		t.Errorf("travellers: %+v", r)
	}
	write("3-broken.json", `{"id": "kaputt"`)
	if err := LoadCatalogDir(dir); err == nil || errKey(err) != "server.roleset.badJSON" {
		t.Errorf("a broken file: %v", err)
	}
}

// Roles without an icon or picture of their own get the icon the server knows
// for their id, if it knows one.
func TestRolesWithoutIconGetTheDefaultOne(t *testing.T) {
	var id, icon string
	for id, icon = range defaultIcons {
		break
	}
	s, err := Parse(json.RawMessage(`{"id": "x", "name": "X", "sides": {"good": "G", "evil": "E"},
		"groups": [{"id": "g", "name": "G", "side": "good"}],
		"roles": [{"id": "` + id + `", "name": "Somebody", "group": "g", "ability": "Be."},
			{"id": "own", "name": "Own", "group": "g", "ability": "Be.", "icon": "star"}]}`))
	if err != nil {
		t.Fatal(err)
	}
	if s.Role(id).Icon != icon || s.Role("own").Icon != "star" {
		t.Errorf("icons: %q, %q", s.Role(id).Icon, s.Role("own").Icon)
	}
}

func TestParseErrors(t *testing.T) {
	for raw, want := range map[string]string{
		``:                     "server.roleset.missing",
		`["seherin"]`:          "server.roleset.notObject",
		`{"id": "x", "name":}`: "server.roleset.badJSON",
		`{"id": "x", "name": "X", "sides": {"good": "G", "evil": "E"}, "roles": [{"id": "a", "name": "A", "group": "?", "ability": "B"}]}`: "server.roleset.unknownGroup",
	} {
		if _, err := Parse(json.RawMessage(raw)); errKey(err) != want {
			t.Errorf("%q: got %v, want %s", raw, err, want)
		}
	}
}

// Game masters learn where their JSON goes wrong, in their own language, and
// not in the words of encoding/json, which name the types of the server.
func TestJSONDetails(t *testing.T) {
	detail := func(key string) text.Text { return text.Key("server.json." + key) }
	bad := func(d text.Text) text.Error { return text.Err("server.roleset.badJSON").With("detail", d) }
	for raw, want := range map[string]text.Error{
		"{\"id\": \"x\",\n  \"roles\": [}":                bad(detail("syntax").With("line", 2).With("column", 13)),
		`{"id": "x", "roles": [{"id": "a", "max": "3"}]}`: bad(detail("kind").With("field", "roles.0.max")),
		`{"id": "x", "roles": [{"id": "a", "name": 5}]}`:  bad(detail("text")),
		`{"id": "x", "roles": [5]}`:                       bad(detail("kind").With("field", "roles.0")),
	} {
		_, err := Parse(json.RawMessage(raw))
		var e text.Error
		if !errors.As(err, &e) || e != want {
			t.Errorf("%s:\n got %v\nwant %v", raw, err, want)
		}
	}
}
