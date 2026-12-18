package text

import (
	"encoding/json"
	"io/fs"
	"os"
	"path/filepath"
	"regexp"
	"strings"
	"testing"
)

// The catalog lives with the page, in frontend/public/i18n.
const catalogDir = "../../../frontend/public/i18n"

var keyUse = regexp.MustCompile(`text\.(?:Key|Err)\("([^"]+)"\)`)

// Every key that the server names has a message in every language.
func TestCatalogHasEveryKey(t *testing.T) {
	langs := map[string]map[string]bool{}
	for _, lang := range []string{"en", "de"} {
		data, err := os.ReadFile(filepath.Join(catalogDir, lang+".json"))
		if err != nil {
			t.Skipf("no catalog next to the server: %v", err)
		}
		var tree map[string]any
		if err := json.Unmarshal(data, &tree); err != nil {
			t.Fatalf("%s.json: %v", lang, err)
		}
		langs[lang] = map[string]bool{}
		flatten(tree, "", langs[lang])
	}
	used := 0
	err := filepath.WalkDir("../..", func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() || !strings.HasSuffix(path, ".go") || strings.HasSuffix(path, "_test.go") {
			return err
		}
		src, err := os.ReadFile(path)
		if err != nil {
			return err
		}
		for _, m := range keyUse.FindAllStringSubmatch(string(src), -1) {
			used++
			for lang, keys := range langs {
				if !keys[m[1]] {
					t.Errorf("%s: %s.json has no %s", filepath.ToSlash(path), lang, m[1])
				}
			}
		}
		return nil
	})
	if err != nil {
		t.Fatal(err)
	}
	if used == 0 {
		t.Error("found no keys in the code")
	}
}

func flatten(tree map[string]any, at string, out map[string]bool) {
	for name, v := range tree {
		key := name
		if at != "" {
			key = at + "." + name
		}
		if sub, ok := v.(map[string]any); ok {
			flatten(sub, key, out)
		} else {
			out[key] = true
		}
	}
}
