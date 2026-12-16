// Package ballot counts votes in which everybody names one person at the same
// time. Nobody sees a vote before it is counted.
package ballot

import "slices"

// Ballot maps voters to whom they vote for.
type Ballot map[string]string

// Cast replaces the vote of a person; an empty choice takes it back.
func (b Ballot) Cast(voter, choice string) {
	if choice == "" {
		delete(b, voter)
	} else {
		b[voter] = choice
	}
}

// Count returns the votes for everybody who got one.
func (b Ballot) Count() map[string]int {
	n := map[string]int{}
	for _, choice := range b {
		n[choice]++
	}
	return n
}

// Top returns everybody with the most votes, sorted. More than one is a tie.
func (b Ballot) Top() []string {
	best, top := 0, []string{}
	for choice, n := range b.Count() {
		switch {
		case n > best:
			best, top = n, []string{choice}
		case n == best:
			top = append(top, choice)
		}
	}
	slices.Sort(top)
	return top
}

// Winner returns the person with the most votes, or "" for a tie or no votes.
func (b Ballot) Winner() string {
	if top := b.Top(); len(top) == 1 {
		return top[0]
	}
	return ""
}

// Voters returns who has voted, sorted so that the order says nothing.
func (b Ballot) Voters() []string {
	ids := make([]string, 0, len(b))
	for id := range b {
		ids = append(ids, id)
	}
	slices.Sort(ids)
	return ids
}
