package limit

import (
	"testing"
	"time"
)

func TestBucketsFillUpAgain(t *testing.T) {
	l := New(3, time.Second)
	now := time.Unix(1000, 0)
	for i := range 3 {
		if !l.allowAt("a", now) {
			t.Fatalf("request %d must pass", i+1)
		}
	}
	if l.allowAt("a", now) {
		t.Fatal("the fourth request at once must wait")
	}
	if !l.allowAt("b", now) {
		t.Fatal("somebody else has a bucket of their own")
	}
	if !l.allowAt("a", now.Add(time.Second)) || l.allowAt("a", now.Add(time.Second)) {
		t.Fatal("after a second, exactly one more")
	}
	// Full buckets are forgotten.
	l.allowAt("c", now.Add(time.Hour))
	if _, ok := l.buckets["a"]; ok {
		t.Error("the full bucket of a is kept")
	}
}

func TestKey(t *testing.T) {
	for addr, want := range map[string]string{
		"203.0.113.7:443":              "203.0.113.7",
		"[::ffff:203.0.113.7]:443":     "203.0.113.7",
		"[2001:db8:1:2:3:4:5:6]:443":   "2001:db8:1:2::/64",
		"[2001:db8:1:2:aaaa::1]:51000": "2001:db8:1:2::/64",
	} {
		if got, limited := Key(addr); got != want || !limited {
			t.Errorf("Key(%s) = %q, %v; want %q", addr, got, limited, want)
		}
	}
	for _, addr := range []string{"127.0.0.1:5000", "[::1]:5000"} {
		if _, limited := Key(addr); limited {
			t.Errorf("%s is this machine and must not be limited", addr)
		}
	}
}

func TestCounter(t *testing.T) {
	c := NewCounter(3, 2)
	if !c.Acquire("a") || !c.Acquire("a") || c.Acquire("a") {
		t.Fatal("two per key")
	}
	if !c.Acquire("b") || c.Acquire("c") {
		t.Fatal("three in all")
	}
	c.Release("a")
	if !c.Acquire("c") {
		t.Fatal("a released one")
	}
	c.Release("a")
	c.Release("b")
	c.Release("c")
	if c.n != 0 || len(c.per) != 0 {
		t.Errorf("left over: %d, %v", c.n, c.per)
	}
}
