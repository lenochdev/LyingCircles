package led

import (
	"slices"

	"lyingcircles.com/internal/ballot"
	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
)

const (
	errVoteOpen = table.Error("Es läuft noch eine Abstimmung.")
	errNoVote   = table.Error("Es läuft keine Abstimmung.")

	errNoVotesLeft = table.Error("Du hast keine Stimme mehr.")
)

type nomination struct {
	by, target string
	hands      map[string]bool
	open       bool
	votes      int
}

// poll is a vote in which everybody names somebody at the same time.
type poll struct {
	votes ballot.Ballot
	open  bool
}

// voting reports whether any kind of vote is going on.
func (g *Game) voting() bool { return g.vote() != nil || g.poll() != nil }

func (g *Game) poll() *poll {
	if n := len(g.polls); n > 0 && g.polls[n-1].open {
		return g.polls[n-1]
	}
	return nil
}

func (g *Game) openPoll() error {
	if g.phase != Day || g.rules.Vote != roleset.Ballot {
		return table.ErrPhase
	}
	if g.poll() != nil {
		return errVoteOpen
	}
	g.polls = append(g.polls, &poll{votes: ballot.Ballot{}, open: true})
	g.table.Gather()
	return nil
}

// cast votes for somebody, or takes the vote back if target is empty.
func (g *Game) cast(p *player, target string) error {
	v := g.poll()
	if v == nil {
		return errNoVote
	}
	if !p.alive && p.ghostVotes == 0 {
		return errNoVotesLeft
	}
	if target != "" {
		if t := g.player(target); t == nil || !t.alive {
			return table.Error("Für diese Person kannst du nicht stimmen.")
		}
	}
	v.votes.Cast(p.ID, target)
	return nil
}

func (g *Game) vote() *nomination {
	for _, n := range g.nominations {
		if n.open {
			return n
		}
	}
	return nil
}

// openNominations calls everybody together, where they stay until closed.
func (g *Game) openNominations(open bool) error {
	if g.phase != Day || g.rules.Vote != roleset.Nominations {
		return table.ErrPhase
	}
	if g.vote() != nil {
		return errVoteOpen
	}
	g.nominationsOpen = open
	if open {
		g.table.Gather()
	}
	return nil
}

func (g *Game) nominate(by, target *player) error {
	if !g.nominationsOpen {
		return table.Error("Nominierungen sind gerade nicht offen.")
	}
	if g.vote() != nil {
		return errVoteOpen
	}
	if !by.alive || !target.alive {
		return table.Error("Nur wer noch im Spiel ist, kann nominieren und nominiert werden.")
	}
	for _, n := range g.nominations {
		if n.by == by.ID {
			return table.Error("Du hast heute schon nominiert.")
		}
		if n.target == target.ID {
			return table.Error("Diese Person war heute schon nominiert.")
		}
	}
	g.nominations = append(g.nominations, &nomination{
		by: by.ID, target: target.ID, open: true, hands: map[string]bool{},
	})
	return nil
}

func (g *Game) raiseHand(p *player, up bool) error {
	v := g.vote()
	if v == nil {
		return errNoVote
	}
	if up && !p.alive && p.ghostVotes == 0 {
		return errNoVotesLeft
	}
	if up {
		v.hands[p.ID] = true
	} else {
		delete(v.hands, p.ID)
	}
	return nil
}

func (g *Game) closeVote() error {
	var voters []string
	if v := g.vote(); v != nil {
		for id := range v.hands {
			voters = append(voters, id)
		}
		v.open, v.votes = false, len(v.hands)
	} else if v := g.poll(); v != nil {
		voters = v.votes.Voters()
		v.open = false
	} else {
		return errNoVote
	}
	for _, id := range voters {
		if p := g.player(id); p != nil && !p.alive {
			p.ghostVotes--
		}
	}
	return nil
}

// cancelVote removes the vote. After a nomination both people count as not
// nominated.
func (g *Game) cancelVote() error {
	if !g.voting() {
		return errNoVote
	}
	g.polls = slices.DeleteFunc(g.polls, func(v *poll) bool { return v.open })
	g.nominations = slices.DeleteFunc(g.nominations, func(n *nomination) bool { return n.open })
	return nil
}

// votesNeeded is half of the players still in the game, rounded up.
func (g *Game) votesNeeded() int {
	alive := 0
	for _, p := range g.players() {
		if p.alive {
			alive++
		}
	}
	return max(1, (alive+1)/2)
}

// candidate is the person to be banished today; a tie at the top saves everyone.
func (g *Game) candidate() string {
	if g.rules.Vote == roleset.Ballot {
		if n := len(g.polls); n > 0 && !g.polls[n-1].open {
			return g.polls[n-1].votes.Winner()
		}
		return ""
	}
	best, id := 0, ""
	for _, n := range g.nominations {
		switch {
		case n.open || n.votes < g.votesNeeded():
		case n.votes > best:
			best, id = n.votes, n.target
		case n.votes == best:
			id = ""
		}
	}
	return id
}

func (g *Game) banish() error {
	if g.phase != Day {
		return table.ErrPhase
	}
	if g.voting() {
		return errVoteOpen
	}
	p := g.player(g.candidate())
	if p == nil || !p.alive {
		return table.Error("Heute trifft es niemanden.")
	}
	g.nominationsOpen = false
	return g.setAlive(p.ID, false)
}
