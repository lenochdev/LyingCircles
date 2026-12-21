package roleset

import (
	"encoding/json"
	"os"
	"path/filepath"
	"reflect"
	"slices"
	"strings"
	"testing"
)

// docs is where the role sets are documented, with their schema and examples.
var docs = filepath.Join("..", "..", "..", "docs", "rolesets")

func readDoc(t *testing.T, name string) []byte {
	t.Helper()
	b, err := os.ReadFile(filepath.Join(docs, name))
	if err != nil {
		t.Fatal(err)
	}
	return b
}

// The examples of the documentation load as they say.
func TestExamples(t *testing.T) {
	resetCatalog()
	t.Cleanup(resetCatalog)
	for _, name := range []string{"minimal.json", "fog-ferry.json"} {
		if _, err := Parse(readDoc(t, filepath.Join("examples", name))); err != nil {
			t.Errorf("%s: %v", name, err)
		}
	}
	if _, err := Parse(readDoc(t, filepath.Join("examples", "from-catalog.json"))); err == nil {
		t.Error("from-catalog.json needs the catalog")
	}
	if err := MergeCatalog(readDoc(t, filepath.Join("examples", "catalog.json"))); err != nil {
		t.Fatal(err)
	}
	s, err := Parse(readDoc(t, filepath.Join("examples", "from-catalog.json")))
	if err != nil {
		t.Fatal(err)
	}
	if s.Group("gang") == nil || s.Role("gangboss") == nil || len(s.PairRules) != 1 || s.Group("harbourfolk").Name.En != "Our harbour" {
		t.Errorf("the set with roles of the catalog: %+v", s)
	}
	if r := CatalogRoles(GroupTraveller); len(r) != 1 || r[0].ID != "deckhand" {
		t.Errorf("travellers of the catalog: %+v", r)
	}
}

// The schema describes every field of a role set that the server reads, and
// no other.
func TestSchemaCoversTheSet(t *testing.T) {
	var schema struct {
		Properties map[string]json.RawMessage `json:"properties"`
		Defs       map[string]struct {
			Properties map[string]json.RawMessage `json:"properties"`
		} `json:"$defs"`
	}
	if err := json.Unmarshal(readDoc(t, "roleset.schema.json"), &schema); err != nil {
		t.Fatal(err)
	}
	keys := func(m map[string]json.RawMessage) []string {
		var out []string
		for k := range m {
			if k != "$schema" {
				out = append(out, k)
			}
		}
		slices.Sort(out)
		return out
	}
	fields := func(v any) []string {
		var out []string
		typ := reflect.TypeOf(v)
		for i := range typ.NumField() {
			f := typ.Field(i)
			if name, _, _ := strings.Cut(f.Tag.Get("json"), ","); f.IsExported() && name != "" && name != "-" {
				out = append(out, name)
			}
		}
		slices.Sort(out)
		return out
	}
	for name, v := range map[string]any{
		"":          Set{},
		"role":      Role{},
		"group":     Group{},
		"rules":     Rules{},
		"words":     Words{},
		"nightStep": NightStep{},
		"pairRule":  PairRule{},
	} {
		props := schema.Properties
		if name != "" {
			props = schema.Defs[name].Properties
		}
		if got, want := keys(props), fields(v); !slices.Equal(got, want) {
			t.Errorf("schema %q has %v, the server reads %v", name, got, want)
		}
	}
	for _, m := range Modifiers {
		if !strings.Contains(string(schema.Defs["role"].Properties["modifiers"]), `"`+m+`"`) {
			t.Errorf("the schema lacks the modifier %s", m)
		}
	}
}

// Roles name icons of Lucide, all of which the page has, see
// frontend/scripts/role-icons.mjs.
func TestIconsAreLucide(t *testing.T) {
	b, err := os.ReadFile(filepath.Join("..", "..", "..", "frontend", "src", "app", "room", "lucide-icons.ts"))
	if err != nil {
		t.Fatal(err)
	}
	src := string(b)
	start, end := strings.Index(src, "JSON.parse(")+len("JSON.parse("), strings.LastIndex(src, ",")
	var literal string
	if err := json.Unmarshal([]byte(strings.TrimSpace(src[start:end])), &literal); err != nil {
		t.Fatal(err)
	}
	var lucide map[string]json.RawMessage
	if err := json.Unmarshal([]byte(literal), &lucide); err != nil {
		t.Fatal(err)
	}
	if len(lucide) < 1000 {
		t.Fatalf("only %d icons", len(lucide))
	}
	check := func(where, icon string) {
		if _, ok := lucide[icon]; icon != "" && !ok {
			t.Errorf("%s: Lucide has no icon %q", where, icon)
		}
	}
	for _, s := range Builtin() {
		for _, r := range s.Roles {
			check(s.ID+"."+r.ID, r.Icon)
		}
	}
	for id, icon := range defaultIcons {
		check("default icon of "+id, icon)
	}
	examples, _ := filepath.Glob(filepath.Join(docs, "examples", "*.json"))
	for _, path := range examples {
		var s struct {
			Roles []json.RawMessage `json:"roles"`
		}
		if err := json.Unmarshal(must(os.ReadFile(path)), &s); err != nil {
			t.Fatal(err)
		}
		for _, raw := range s.Roles {
			var r struct{ ID, Icon string }
			if json.Unmarshal(raw, &r) == nil {
				check(filepath.Base(path)+"."+r.ID, r.Icon)
			}
		}
	}
}

func must[T any](v T, err error) T {
	if err != nil {
		panic(err)
	}
	return v
}
