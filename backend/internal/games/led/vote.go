package led

import (
	"slices"

	"lyingcircles.com/internal/table"
)

const (
	errVoteOpen = table.Error("Es läuft noch eine Abstimmung.")
	errNoVote   = table.Error("Es läuft keine Abstimmung.")
)

type nomination struct {
	by, target string
	hands      map[string]bool
	open       bool
	votes      int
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
	if g.phase != Day {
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
		return table.Error("Du hast keine Stimme mehr.")
	}
	if up {
		v.hands[p.ID] = true
	} else {
		delete(v.hands, p.ID)
	}
	return nil
}

func (g *Game) closeVote() error {
	v := g.vote()
	if v == nil {
		return errNoVote
	}
	v.open, v.votes = false, len(v.hands)
	for id := range v.hands {
		if p := g.player(id); p != nil && !p.alive {
			p.ghostVotes--
		}
	}
	return nil
}

// cancelVote removes the nomination, so both people count as not nominated.
func (g *Game) cancelVote() error {
	if g.vote() == nil {
		return errNoVote
	}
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
	if g.vote() != nil {
		return errVoteOpen
	}
	p := g.player(g.candidate())
	if p == nil || !p.alive {
		return table.Error("Heute trifft es niemanden.")
	}
	g.nominationsOpen = false
	return g.setAlive(p.ID, false)
}
