package text

import (
	"encoding/json"
	"errors"
	"fmt"
	"testing"
)

func TestUnmarshal(t *testing.T) {
	for in, want := range map[string]Text{
		`"Seer"`:                        {En: "Seer"},
		`{"en":"Seer","de":"Seherin"}`:  {En: "Seer", De: "Seherin"},
		`{"en":"Seer"}`:                 {En: "Seer"},
		`{"de":"Seherin"}`:              {En: "Seherin"},
		` "Seer" `:                      {En: "Seer"},
		`{"en":"Seer","de":"Seherin"} `: {En: "Seer", De: "Seherin"},
		`{"key":"server.x"}`:            Key("server.x"),
		`{"key":"server.x","args":{"b":2,"a":"A"}}`: Key("server.x").With("a", "A").With("b", 2),
	} {
		var got Text
		if err := json.Unmarshal([]byte(in), &got); err != nil {
			t.Fatalf("%s: %v", in, err)
		}
		if got != want {
			t.Errorf("%s: got %#v, want %#v", in, got, want)
		}
	}
	for _, in := range []string{`3`, `{"key":"x","args":[1]}`, `{"en":3}`, `["Seer"]`} {
		var got Text
		if err := json.Unmarshal([]byte(in), &got); !errors.Is(err, ErrNotText) {
			t.Errorf("%s is not a text: %v", in, err)
		}
	}
}

func TestMarshal(t *testing.T) {
	for in, want := range map[Text]string{
		{En: "Seer", De: "Seherin"}: `{"en":"Seer","de":"Seherin"}`,
		Same("Ann"):                 `{"en":"Ann"}`,
		Key("server.x"):             `{"key":"server.x"}`,
		Key("server.x").With("name", "Ann").With("role", Text{En: "Seer", De: "Seherin"}).With("n", 3): `{"key":"server.x","args":{"n":3,"name":"Ann","role":{"de":"Seherin","en":"Seer"}}}`,
	} {
		got, err := json.Marshal(in)
		if err != nil || string(got) != want {
			t.Errorf("%#v: got %s, %v, want %s", in, got, err, want)
		}
	}
}

func TestWith(t *testing.T) {
	base := Key("server.x").With("a", 1)
	more := base.With("b", 2)
	if base == more || base.Args()["b"] != nil || more.Args()["a"] != 1.0 {
		t.Errorf("With must not change the text it starts from: %v, %v", base, more)
	}
	if more.String() != `server.x {"a":1,"b":2}` {
		t.Errorf("got %s", more)
	}
}

func TestError(t *testing.T) {
	errPhase := Err("server.table.notNow")
	wrapped := fmt.Errorf("apply: %w", errPhase)
	if !errors.Is(wrapped, errPhase) {
		t.Error("a wrapped error is still the same")
	}
	var e Error
	if !errors.As(wrapped, &e) || e.Text().Key != "server.table.notNow" {
		t.Errorf("got %#v", e)
	}
	got := Err("server.table.tooManySeats").With("most", 3)
	if got.Error() != `server.table.tooManySeats {"most":3}` {
		t.Errorf("got %s", got)
	}
	b, _ := json.Marshal(got)
	if string(b) != `{"key":"server.table.tooManySeats","args":{"most":3}}` {
		t.Errorf("got %s", b)
	}
}

func TestLen(t *testing.T) {
	if n := (Text{En: "Hut", De: "Hütte"}).Len(); n != 5 {
		t.Errorf("got %d", n)
	}
}
