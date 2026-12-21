package script

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
	"slices"
	"strings"
	"testing"

	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/text"
)

func read(t *testing.T, name string) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join("testdata", name))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// library reads files of testdata into a library.
func library(t *testing.T, files ...string) *Library {
	t.Helper()
	lib := NewLibrary()
	for _, f := range files {
		if err := lib.Add(read(t, f)); err != nil {
			t.Fatalf("%s: %v", f, err)
		}
	}
	return lib
}

// convertTestScript converts testdata/script.json with the characters of
// files in testdata, and loads the result as the server would.
func convertTestScript(t *testing.T, opts Options, files ...string) *roleset.Set {
	t.Helper()
	s, err := Parse(read(t, "script.json"), "script")
	if err != nil {
		t.Fatal(err)
	}
	set, err := s.Convert(library(t, files...), opts)
	if err != nil {
		t.Fatal(err)
	}
	raw, err := json.Marshal(set)
	if err != nil {
		t.Fatal(err)
	}
	out, err := roleset.Parse(raw)
	if err != nil {
		t.Fatalf("the server does not take the set: %v\n%s", err, raw)
	}
	return out
}

func nightOf(s *roleset.Set, first bool) []string {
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
	slices.SortFunc(night, func(a, b entry) int { return a.place - b.place })
	var ids []string
	for _, e := range night {
		ids = append(ids, e.id)
	}
	return ids
}

func ids[T any](list []T, id func(T) string) []string {
	var out []string
	for _, x := range list {
		out = append(out, id(x))
	}
	return out
}

func groupID(g roleset.Group) string { return g.ID }

// ordered adds to lib that there are no jinxes and an empty order of the
// nights, which a script needs to be converted.
func ordered(t *testing.T, lib *Library) *Library {
	t.Helper()
	for _, f := range []string{`[{"id": "nobody", "jinx": []}]`, `{"firstNight": [], "otherNight": []}`} {
		if err := lib.Add([]byte(f)); err != nil {
			t.Fatal(err)
		}
	}
	return lib
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}

func errKey(err error) string {
	t, _ := TextOf(err)
	return t.Key
}

func TestConvert(t *testing.T) {
	s := convertTestScript(t, Options{}, "characters.json", "catalog.json")
	if s.ID != "lantern-night" || s.Name != text.Same("Lantern Night") || s.Author != "Tests" || s.Text.En != "Script by Tests." {
		t.Errorf("about the set: %q %+v %q %+v", s.ID, s.Name, s.Author, s.Text)
	}
	if got, want := ids(s.Roles, func(r roleset.Role) string { return r.ID }),
		[]string{"lampwick", "nightowl", "baker", "shadow", "whisperer", "stranger", "wanderer", "atheist", "gardener"}; !slices.Equal(got, want) {
		t.Errorf("roles: %v", got)
	}
	if got, want := ids(s.Groups, groupID), []string{"townsfolk", "outsider", "minion", "demon", "traveller", "fabled"}; !slices.Equal(got, want) ||
		s.RoleKind("wanderer") != roleset.GroupTraveller || s.RoleKind("gardener") != roleset.GroupGlobal {
		t.Errorf("groups: %v", got)
	}

	// Texts from the files of characters keep their languages, those of the
	// script are the same in every language.
	if r := s.Role("nightowl"); r.Name != (text.Text{En: "Night Owl", De: "Nachteule"}) || r.Reminders[0] != (text.Text{En: "Seen", De: "Gesehen"}) {
		t.Errorf("the night owl: %+v", r)
	}
	if r := s.Role("lampwick"); r.Name != text.Same("Lampwick") || r.FirstNightReminder != text.Same("Point to a player.") || r.Icon != "" {
		t.Errorf("the lampwick: %+v", r)
	}
	if r := s.Role("baker"); !slices.Equal(r.Image, []string{"https://example.org/baker.png"}) || r.Icon != "" || r.Reminders[0] != text.Same("Baked") {
		t.Errorf("the baker: %+v", r)
	}
	if r := s.Role("wanderer"); len(r.Image) != 0 {
		t.Errorf("only pictures from the web: %+v", r.Image)
	}
	if !s.Role("atheist").LeadersNominable || s.Role("baker").LeadersNominable {
		t.Error("the atheist lets the game masters be nominated")
	}
	if m := s.Role("gardener").Modifiers; !slices.Equal(m, []string{roleset.ByHand}) {
		t.Errorf("the gardener has the game master hand out the roles: %v", m)
	}

	// The night: in the order of the script where it has one, else by the
	// numbers, and dusk first.
	if got, want := nightOf(s, true), []string{"dusk", "whisperer", "lampwick", "minioninfo", "demoninfo", "nightowl", "dawn"}; !slices.Equal(got, want) {
		t.Errorf("first night: %v", got)
	}
	// Nothing puts dawn into the other nights.
	if got, want := nightOf(s, false), []string{"dusk", "shadow", "baker"}; !slices.Equal(got, want) {
		t.Errorf("other nights: %v", got)
	}
	if s.NightSteps[0].Name != (text.Text{En: "Evening", De: "Abend"}) || s.NightSteps[3].Name.De != "Morgendämmerung" {
		t.Errorf("night steps: %+v", s.NightSteps)
	}

	if len(s.PairRules) != 2 || s.PairRules[0].Roles != [2]string{"baker", "shadow"} || s.PairRules[1].Roles != [2]string{"lampwick", "nightowl"} ||
		s.PairRules[1].Text.De != "Sie treffen sich nie." {
		t.Errorf("pair rules: %+v", s.PairRules)
	}
	if len(s.SpecialRules) != 1 || s.SpecialRules[0] != text.Same("Nobody may say their character aloud.") {
		t.Errorf("special rules: %+v", s.SpecialRules)
	}
	// Four townsfolk and one outsider are enough for 5 and 6 players.
	if len(s.Setup) != 2 || s.Setup[6]["outsider"] != 1 || s.Setup[5]["townsfolk"] != 3 {
		t.Errorf("setup: %v", s.Setup)
	}
	if r := s.Rules; r.Vote != roleset.Nominations || !r.Travellers || !r.NominateDead || !r.Bluffs {
		t.Errorf("rules: %+v", r)
	}
	if s.Words.Hall.En != "Town Square" || s.Sides[roleset.Good].En != "Good" || len(s.Impairments) != 2 {
		t.Errorf("words, sides, impairments: %+v %+v %+v", s.Words.Hall, s.Sides, s.Impairments)
	}
}

func TestConvertWithoutImages(t *testing.T) {
	s := convertTestScript(t, Options{NoImages: true}, "characters.json", "catalog.json")
	if r := s.Role("baker"); len(r.Image) != 0 {
		t.Errorf("the baker: %+v", r)
	}
}

// A role set among the files brings its roles and the rules of the game, as
// far as it gives them.
func TestARoleSetBringsRolesAndRules(t *testing.T) {
	s := convertTestScript(t, Options{}, "characters.json", "catalog.json", "rules.json")
	// The later file describes the lampwick in place of the earlier one.
	if r := s.Role("lampwick"); r.Name != (text.Text{En: "Lampwick", De: "Dochtmacher"}) || r.Icon != "lamp" || !r.FirstNightReminder.IsZero() {
		t.Errorf("the lampwick of the role set: %+v", r)
	}
	if s.Role("ferryman") != nil {
		t.Error("only the roles of the script")
	}
	if s.Groups[0].Name.En != "Lamplighters" || s.Groups[1].Name.En != "Outsiders" || s.Groups[2].Name.En != "Smoke" {
		t.Errorf("groups: %+v", s.Groups)
	}
	if s.Words.Hall.En != "Harbour" || s.Rules.Vote != roleset.Ballot || s.Rules.Travellers || s.Sides[roleset.Evil].De != "Dunkel" ||
		s.Intro.En != "The lanterns must stay lit." || len(s.Impairments) != 1 || s.Impairments[0].En != "Soaked" {
		t.Errorf("rules of the role set: %+v %+v %+v %+v %+v", s.Words.Hall, s.Rules, s.Sides, s.Intro, s.Impairments)
	}
	if got := ids(s.SpecialRules, func(r text.Text) string { return r.En }); !slices.Equal(got, []string{"Lanterns stay lit.", "Nobody may say their character aloud."}) {
		t.Errorf("special rules: %v", got)
	}
	if len(s.Setup) != 1 || s.Setup[5]["townsfolk"] != 3 {
		t.Errorf("the setup of the role set, as far as the script fits it: %v", s.Setup)
	}
	if got := nightOf(s, false); !slices.Contains(got, "tide") || s.NightSteps[0].Name.En != "Lights out" {
		t.Errorf("night steps of the role set: %v %+v", got, s.NightSteps[0])
	}
}

// A role set that only describes roles leaves the rules of a converted set.
func TestARoleSetWithoutRules(t *testing.T) {
	lib := library(t, "characters.json", "catalog.json")
	if err := lib.Add([]byte(`{"id": "x", "name": "X", "sides": {"good": "G", "evil": "E"},
		"groups": [{"id": "townsfolk", "name": "Folk", "side": "good"}],
		"roles": [{"id": "baker", "name": "Baker", "group": "townsfolk", "ability": "Bake.", "icon": "flame"}]}`)); err != nil {
		t.Fatal(err)
	}
	s, _ := Parse(read(t, "script.json"), "")
	set, err := s.Convert(lib, Options{})
	if err != nil {
		t.Fatal(err)
	}
	if set.Rules.Vote != roleset.Nominations || set.Words.Hall.En != "Town Square" || set.Groups[0].Name.En != "Folk" ||
		set.Sides[roleset.Good].En != "G" || len(set.Setup) != 2 {
		t.Errorf("%+v %+v %+v %+v %v", set.Rules, set.Words.Hall, set.Groups[0], set.Sides, set.Setup)
	}
	// The picture of the script wins over the icon of the file.
	if r := set.Roles[2]; r.ID != "baker" || r.Icon != "flame" || len(r.Image) != 1 {
		t.Errorf("the baker: %+v", r)
	}
}

// The catalog of the server describes roles as well.
func TestTheCatalogDescribesRoles(t *testing.T) {
	lib := NewLibrary()
	lib.AddSet(&roleset.Set{
		Groups: []roleset.Group{{ID: "townsfolk", Name: text.Same("Folk"), Side: roleset.Good}},
		Roles:  []roleset.Role{{ID: "lampwick", Name: text.Same("Wick"), Group: "townsfolk", Ability: text.Same("Burn.")}},
	})
	s, err := Parse([]byte(`["lamp_wick", {"id": "imp", "name": "Imp", "team": "demon", "ability": "Kill."}]`), "")
	if err != nil {
		t.Fatal(err)
	}
	if got := s.Roles(lib); len(got) != 2 || !got[0].Found || got[0].Name.En != "Wick" || got[0].ID != "lampwick" || !got[1].Found {
		t.Errorf("%+v", got)
	}
	// The jinxes and the night order come from people, not from the catalog.
	lib.AddSet(&roleset.Set{PairRules: []roleset.PairRule{{Roles: [2]string{"imp", "lampwick"}, Text: text.Same("No.")}},
		NightSteps: []roleset.NightStep{{ID: "dusk", Name: text.Same("Dusk"), FirstNight: 1}}})
	if s.PairRulesGiven(lib) || s.NightOrderGiven(lib) {
		t.Error("the catalog gives the jinxes or the night order")
	}
	set, err := s.Convert(ordered(t, lib), Options{})
	if err != nil {
		t.Fatal(err)
	}
	if set.Roles[0].Ability.En != "Burn." || set.Groups[0].Name.En != "Folk" {
		t.Errorf("%+v %+v", set.Roles[0], set.Groups[0])
	}
}

// Roles lists the roles of the script and whether they are described, for the
// page to ask for the files that are missing.
func TestRoles(t *testing.T) {
	s, err := Parse(read(t, "script.json"), "")
	if err != nil {
		t.Fatal(err)
	}
	roles := s.Roles(NewLibrary())
	var missing []string
	for _, r := range roles {
		if !r.Found {
			missing = append(missing, r.Name.En)
		}
	}
	if len(roles) != 9 || !slices.Equal(missing, []string{"lamp_wick", "night_owl"}) || roles[2].Name.En != "Baker" {
		t.Errorf("%+v", roles)
	}
	roles = s.Roles(library(t, "characters.json", "catalog.json"))
	if !roles[0].Found || roles[0].Name.En != "Lampwick" || !roles[1].Found || roles[1].Name.De != "Nachteule" {
		t.Errorf("%+v", roles)
	}
}

// A script can describe the characters of another one.
func TestAScriptAsAFileOfCharacters(t *testing.T) {
	lib := library(t, "script.json")
	s, err := Parse([]byte(`["baker", "shadow"]`), "")
	if err != nil {
		t.Fatal(err)
	}
	set, err := s.Convert(lib, Options{})
	if err != nil || set.Roles[0].Ability.En != "Each night, learn a number." || len(set.PairRules) != 1 {
		t.Errorf("%v %+v", err, set)
	}
}

// The files must say what the jinxes are and give the order of the nights:
// the server knows neither.
func TestJinxesAndTheNightOrderAreNeeded(t *testing.T) {
	s, err := Parse([]byte(`[{"id": "imp", "name": "Imp", "team": "demon", "ability": "Kill.", "otherNight": 5},
		{"id": "spy", "name": "Spy", "team": "minion", "ability": "Look.", "firstNight": 3},
		{"id": "chef", "name": "Chef", "team": "townsfolk", "ability": "Count.", "firstNight": 4}]`), "")
	if err != nil {
		t.Fatal(err)
	}
	lib := NewLibrary()
	if _, err := s.Convert(lib, Options{}); errKey(err) != "server.script.noPairRules" || s.PairRulesGiven(lib) {
		t.Errorf("without jinxes: %v", err)
	}
	// A list of jinxes alone, as {"id": …, "jinx": […]}.
	if err := lib.Add([]byte(`[{"id": "spy", "jinx": [{"id": "chef", "reason": "The Chef counts the Spy."}]}]`)); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Convert(lib, Options{}); errKey(err) != "server.script.noNightOrder" || !s.PairRulesGiven(lib) || s.NightOrderGiven(lib) {
		t.Errorf("without the night order: %v", err)
	}
	// The order of the nights alone, with steps of other names.
	if err := lib.Add([]byte(`{"firstNight": ["DUSK", "chef", "MINION", "spy", "DAWN"], "otherNight": ["dusk", "imp"]}`)); err != nil {
		t.Fatal(err)
	}
	set, err := s.Convert(lib, Options{})
	if err != nil {
		t.Fatal(err)
	}
	out, err := roleset.Parse(must(json.Marshal(set)))
	if err != nil {
		t.Fatal(err)
	}
	if got, want := nightOf(out, true), []string{"dusk", "chef", "minioninfo", "spy", "dawn"}; !slices.Equal(got, want) {
		t.Errorf("first night: %v", got)
	}
	if got, want := nightOf(out, false), []string{"dusk", "imp"}; !slices.Equal(got, want) {
		t.Errorf("other nights: %v", got)
	}
	if got := ids(out.NightSteps, func(n roleset.NightStep) string { return n.ID }); !slices.Equal(got, []string{"dusk", "minioninfo", "dawn"}) {
		t.Errorf("steps without a place are left out: %v", got)
	}
	if len(out.PairRules) != 1 || out.PairRules[0].Roles != [2]string{"chef", "spy"} {
		t.Errorf("pair rules: %+v", out.PairRules)
	}
}

// Characters known only by their id need a file that says what they are.
func TestUnknownCharacters(t *testing.T) {
	s, err := Parse([]byte(`["lamp_wick", {"id": "nobody"}, {"id": "own", "name": "Own"}]`), "")
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.Convert(NewLibrary(), Options{})
	if tx, _ := TextOf(err); tx.Key != "server.script.missing" || tx.Args()["ids"] != "lamp_wick, nobody, own" ||
		!strings.Contains(err.Error(), "lamp_wick, nobody, own") {
		t.Errorf("got %v", err)
	}
}

func TestScriptErrors(t *testing.T) {
	for script, want := range map[string]string{
		`{"id": "x"}`:                        "server.script.notScript",
		`[{"id": "_meta", "name": "Empty"}]`: "server.script.noCharacters",
		`[{"id": "a", "name": "A", "team": "aliens", "ability": "B"}]`: "server.script.unknownTeam",
		`[{"name": "Nameless", "team": "townsfolk"}]`:                  "server.script.noID",
		`[{"id": "a", "image": 3}]`:                                    "server.script.badEntry",
	} {
		if _, err := Parse([]byte(script), ""); errKey(err) != want {
			t.Errorf("%s: got %v, want %s", script, err, want)
		}
	}
}

func TestFileErrors(t *testing.T) {
	for file, want := range map[string]string{
		`"text"`:                   "server.script.badFile",
		`[{"id": 3}]`:              "server.script.badCharacters",
		`{"roles": {"a": 3}}`:      "server.script.badCharacters",
		`{"id": "x", "roles": []}`: "server.roleset.needIdAndName",
		`{"roles": [1]`:            "server.script.badFile",
		`{"firstNight": 3}`:        "server.script.badNightOrder",
	} {
		if err := NewLibrary().Add([]byte(file)); errKey(err) != want {
			t.Errorf("%s: got %v, want %s", file, err, want)
		}
	}
}

// A set that the server would not take is not made.
func TestNotAccepted(t *testing.T) {
	var b strings.Builder
	b.WriteString("[")
	for i := range 201 {
		if i > 0 {
			b.WriteString(",")
		}
		fmt.Fprintf(&b, `{"id": "c%d", "name": "C", "team": "townsfolk", "ability": "A."}`, i)
	}
	b.WriteString("]")
	s, err := Parse([]byte(b.String()), "")
	if err != nil {
		t.Fatal(err)
	}
	_, err = s.Convert(ordered(t, NewLibrary()), Options{})
	tx, _ := TextOf(err)
	if detail, _ := tx.Args()["detail"].(map[string]any); tx.Key != "server.script.notAccepted" || detail["key"] != "server.roleset.roleCount" {
		t.Errorf("got %v", err)
	}
}

// Without a name in the script, the set is named after the file, and the
// characters that the app knows get their icons.
func TestNameAndIcons(t *testing.T) {
	var id, icon string
	for _, candidate := range []string{"imp", "washerwoman", "poisoner"} {
		if icon = roleset.DefaultIcon(candidate); icon != "" {
			id = candidate
			break
		}
	}
	if id == "" {
		t.Skip("the server knows no icons")
	}
	s, err := Parse([]byte(`[{"id": "`+id+`", "name": "Somebody", "team": "demon", "ability": "Be."}]`), "Mein Abend")
	if err != nil {
		t.Fatal(err)
	}
	set, err := s.Convert(ordered(t, NewLibrary()), Options{})
	if err != nil {
		t.Fatal(err)
	}
	if set.ID != "mein-abend" || set.Name != text.Same("Mein Abend") || set.Roles[0].Icon != icon || set.Text.En != "A converted script." {
		t.Errorf("%q %+v %q %+v", set.ID, set.Name, set.Roles[0].Icon, set.Text)
	}
}
