// Package text holds what people read. The page keeps every message in one
// catalog per language, frontend/public/i18n/<lang>.json. The server names a
// message by its key and fills in its values, and each person reads it in
// their own language. Role sets and word lists bring their own translations
// instead, and names that people give read the same in every language.
package text

import (
	"bytes"
	"encoding/json"
	"errors"
	"fmt"
	"unicode/utf8"
)

// Text is something people read. In JSON it is either a message of the
// catalog, {"key": "server.table.doorLocked", "args": {"name": "Ada"}}, or a
// text with its own translations, {"en": "Seer", "de": "Seherin"}. Role sets
// that people write may give a plain string instead, which reads the same in
// every language.
//
// Texts can be compared with ==.
type Text struct {
	Key string
	En  string
	De  string
	// args holds the values to fill in as a JSON object with sorted names, so
	// that equal texts stay equal.
	args string
}

// Key returns the message of the catalog with this key.
func Key(key string) Text { return Text{Key: key} }

// Same returns a text that reads the same in every language, such as a name.
func Same(s string) Text { return Text{En: s} }

// With returns t with a value to fill in: a string, a number or another Text,
// which is then shown in the language of the reader as well.
func (t Text) With(name string, value any) Text {
	args := t.Args()
	args[name] = value
	b, err := json.Marshal(args)
	if err != nil {
		panic(fmt.Sprintf("text %s: value %s: %v", t.Key, name, err))
	}
	t.args = string(b)
	return t
}

// Args returns the values to fill in. Numbers come back as float64.
func (t Text) Args() map[string]any {
	args := map[string]any{}
	if t.args != "" {
		_ = json.Unmarshal([]byte(t.args), &args)
	}
	return args
}

// String returns the key and its values, or the English text, for logs and tests.
func (t Text) String() string {
	if t.Key == "" {
		return t.En
	}
	if t.args == "" {
		return t.Key
	}
	return t.Key + " " + t.args
}

// IsZero reports whether there is nothing to read.
func (t Text) IsZero() bool { return t.Key == "" && t.En == "" && t.De == "" }

// Or returns t, or fallback if t is empty.
func (t Text) Or(fallback Text) Text {
	if t.IsZero() {
		return fallback
	}
	return t
}

// Len returns the length of the longest translation in runes. Messages of the
// catalog count as empty: people do not write them.
func (t Text) Len() int {
	return max(utf8.RuneCountInString(t.En), utf8.RuneCountInString(t.De))
}

// Map applies f to every translation that is not empty.
func (t Text) Map(f func(string) string) Text {
	if t.En != "" {
		t.En = f(t.En)
	}
	if t.De != "" {
		t.De = f(t.De)
	}
	if t.En == "" {
		t.En, t.De = t.De, ""
	}
	return t
}

type wire struct {
	Key  string          `json:"key,omitempty"`
	Args json.RawMessage `json:"args,omitempty"`
	En   string          `json:"en,omitempty"`
	De   string          `json:"de,omitempty"`
}

func (t Text) MarshalJSON() ([]byte, error) {
	return json.Marshal(wire{Key: t.Key, Args: json.RawMessage(t.args), En: t.En, De: t.De})
}

// ErrNotText is what reading a text from JSON fails with when it has neither
// of the forms that Text describes.
var ErrNotText = errors.New("a text must be a string or an object with en and de, or a key and its args")

func (t *Text) UnmarshalJSON(data []byte) error {
	if bytes.HasPrefix(bytes.TrimSpace(data), []byte(`"`)) {
		*t = Text{}
		if err := json.Unmarshal(data, &t.En); err != nil {
			return ErrNotText
		}
		return nil
	}
	var w wire
	if err := json.Unmarshal(data, &w); err != nil {
		return ErrNotText
	}
	if w.En == "" {
		// A text in German only is shown to everybody.
		w.En, w.De = w.De, ""
	}
	*t = Text{Key: w.Key, En: w.En, De: w.De}
	if len(w.Args) > 0 && !bytes.Equal(w.Args, []byte("null")) {
		var args map[string]any
		if err := json.Unmarshal(w.Args, &args); err != nil {
			return ErrNotText
		}
		if len(args) > 0 {
			b, err := json.Marshal(args)
			if err != nil {
				return err
			}
			t.args = string(b)
		}
	}
	return nil
}

// Error is a mistake that the person who made it may read about. Other errors
// are only logged.
type Error Text

// Err returns an error that people read as the message of the catalog with this key.
func Err(key string) Error { return Error(Key(key)) }

// With returns e with a value to fill in, see Text.With.
func (e Error) With(name string, value any) Error { return Error(Text(e).With(name, value)) }

func (e Error) Error() string { return Text(e).String() }

// Text returns what the person reads.
func (e Error) Text() Text { return Text(e) }

func (e Error) MarshalJSON() ([]byte, error) { return Text(e).MarshalJSON() }
