package ballot

import (
	"slices"
	"testing"
)

func TestBallot(t *testing.T) {
	b := Ballot{}
	if b.Winner() != "" || len(b.Top()) != 0 {
		t.Error("an empty ballot has no winner")
	}
	b.Cast("a", "x")
	b.Cast("b", "y")
	if b.Winner() != "" || !slices.Equal(b.Top(), []string{"x", "y"}) {
		t.Errorf("tie: %v", b.Top())
	}
	b.Cast("b", "x")
	b.Cast("c", "y")
	b.Cast("c", "")
	if b.Winner() != "x" || b.Count()["x"] != 2 || !slices.Equal(b.Voters(), []string{"a", "b"}) {
		t.Errorf("winner %q, votes %v, voters %v", b.Winner(), b.Count(), b.Voters())
	}
}
