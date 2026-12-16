package led

import (
	"slices"
	"strings"
	"time"
	"unicode/utf8"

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
	by, target  string
	exile       bool
	blind       bool
	needed      int
	hands       map[string]bool
	order       []string  // clockwise seat order starting after target, ending on target
	locked      int       // number of seats in order already locked
	running     bool      // clockwise timer active
	voteSeconds int       // seconds per seat when running (0 = manual step)
	nextTick    time.Time // when order[locked] will lock automatically
	open        bool
	votes       int
}

// poll is a vote in which everybody names somebody (or a custom option) at the same time.
type poll struct {
	votes ballot.Ballot
	// text is the question. Without one, the poll decides whom to banish.
	text      string
	options   []string
	allowDead bool
	open      bool
}

// voting reports whether any kind of vote is going on.
func (g *Game) voting() bool { return g.vote() != nil || g.poll() != nil }

func (g *Game) poll() *poll {
	if n := len(g.polls); n > 0 && g.polls[n-1].open {
		return g.polls[n-1]
	}
	return nil
}

func (g *Game) setVotePolicy(vp *VotePolicy) error {
	if vp == nil {
		return table.ErrCommand
	}
	if vp.MinVotes < 0 || vp.MinVotes > maxPlayers {
		return table.Error("Ungültige Mindeststimmenzahl.")
	}
	g.votePolicy = *vp
	return nil
}

func (g *Game) openPoll(text string, options []string, allowDead bool) error {
	if g.phase != Day {
		return table.ErrPhase
	}
	if g.voting() {
		return errVoteOpen
	}
	text = strings.TrimSpace(text)
	if utf8.RuneCountInString(text) > maxPollTextLen {
		return table.Error("Die Frage ist zu lang.")
	}
	if len(options) > maxPollOptions {
		return table.Error("Zu viele Auswahlmöglichkeiten.")
	}
	var clean []string
	for _, opt := range options {
		opt = strings.TrimSpace(opt)
		if opt == "" || utf8.RuneCountInString(opt) > 60 {
			return table.Error("Ungültige Auswahlmöglichkeit.")
		}
		if !slices.Contains(clean, opt) {
			clean = append(clean, opt)
		}
	}
	g.polls = append(g.polls, &poll{
		votes:     ballot.Ballot{},
		text:      text,
		options:   clean,
		allowDead: allowDead,
		open:      true,
	})
	g.table.Gather()
	return nil
}

// pollError tells why a player must not take part in a poll, or nil.
func (g *Game) pollError(v *poll, p *player) error {
	if !v.allowDead && !p.alive && p.ghostVotes == 0 {
		return errNoVotesLeft
	}
	return nil
}

// cast votes for somebody (or a poll option), or takes the vote back if target is empty.
func (g *Game) cast(p *player, target string) error {
	v := g.poll()
	if v == nil {
		return errNoVote
	}
	if err := g.pollError(v, p); err != nil {
		return err
	}
	if target != "" {
		if len(v.options) > 0 {
			if !slices.Contains(v.options, target) {
				return table.Error("Diese Auswahl gibt es nicht.")
			}
		} else if t := g.player(target); t == nil || !t.alive {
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

func (g *Game) clockwiseOrder(target string) []string {
	players := g.players()
	ids := make([]string, len(players))
	targetIdx := -1
	for i, p := range players {
		ids[i] = p.ID
		if p.ID == target {
			targetIdx = i
		}
	}
	if targetIdx < 0 || len(ids) == 0 {
		return ids
	}
	start := (targetIdx + 1) % len(ids)
	return append(ids[start:], ids[:start]...)
}

func (g *Game) effectiveMaxNominations(p *player) int {
	if p.maxNominations >= 0 {
		return p.maxNominations
	}
	if p.alive {
		return 1
	}
	return 0
}

// nominateError tells why a player cannot nominate anybody right now, or nil.
func (g *Game) nominateError(by *player) error {
	if !g.nominationsOpen {
		return table.Error("Nominierungen sind gerade nicht offen.")
	}
	if g.voting() {
		return errVoteOpen
	}
	if g.votePolicy.StorytellerOnly {
		return table.Error("Nur die Spielleitung darf nominieren.")
	}
	limit := g.effectiveMaxNominations(by)
	if limit == 0 {
		return table.Error("Du darfst heute nicht nominieren.")
	}
	used := 0
	for _, n := range g.nominations {
		if !n.exile && n.by == by.ID {
			used++
		}
	}
	if used >= limit {
		return table.Error("Du hast heute schon nominiert.")
	}
	return nil
}

func (g *Game) nominate(by, target *player) error {
	if err := g.nominateError(by); err != nil {
		return err
	}
	for _, n := range g.nominations {
		if !n.exile && n.target == target.ID {
			return table.Error("Diese Person war heute schon nominiert.")
		}
	}
	g.nominations = append(g.nominations, &nomination{
		by:          by.ID,
		target:      target.ID,
		blind:       g.votePolicy.Blind,
		needed:      g.effectiveVotesNeeded(),
		hands:       map[string]bool{},
		order:       g.clockwiseOrder(target.ID),
		voteSeconds: g.rules.VoteSeconds,
		open:        true,
	})
	return nil
}

// leaderNominate lets the storyteller open a nomination directly (for special
// abilities such as Bishop, Butcher, Riot, or Atheist nominating the storyteller).
func (g *Game) leaderNominate(byID, targetID string) error {
	if g.phase != Day || g.rules.Vote != roleset.Nominations {
		return table.ErrPhase
	}
	if g.voting() {
		return errVoteOpen
	}
	if byID != "" && g.player(byID) == nil {
		return table.ErrPerson
	}
	if targetID != "" && g.player(targetID) == nil {
		return table.ErrPerson
	}
	g.nominationsOpen = true
	g.table.Gather()
	g.nominations = append(g.nominations, &nomination{
		by:          byID,
		target:      targetID,
		blind:       g.votePolicy.Blind,
		needed:      g.effectiveVotesNeeded(),
		hands:       map[string]bool{},
		order:       g.clockwiseOrder(targetID),
		voteSeconds: g.rules.VoteSeconds,
		open:        true,
	})
	return nil
}

// callExile starts an exile vote against an alive traveller. Any player (alive
// or dead) or leader may call for an exile during the day; dead players may
// support an exile without spending their ghost vote.
func (g *Game) callExile(actor *table.Person, targetID string, byLeader bool) error {
	if g.phase != Day || g.rules.Vote != roleset.Nominations {
		return table.ErrPhase
	}
	if g.voting() {
		return errVoteOpen
	}
	target := g.player(targetID)
	if target == nil {
		return table.ErrPerson
	}
	if !target.traveller || !target.alive {
		return table.Error("Nur lebende Reisende können ins Exil geschickt werden.")
	}
	if !byLeader {
		for _, n := range g.nominations {
			if n.exile && n.target == target.ID {
				return table.Error("Für diese Person wurde heute schon ein Exil beantragt.")
			}
		}
	}
	g.table.Gather()
	byID := actor.ID
	if byLeader {
		byID = ""
	}
	g.nominations = append(g.nominations, &nomination{
		by:          byID,
		target:      target.ID,
		exile:       true,
		needed:      g.exileNeeded(),
		hands:       map[string]bool{},
		order:       g.clockwiseOrder(target.ID),
		voteSeconds: g.rules.VoteSeconds,
		open:        true,
	})
	return nil
}

// counted reports whether the seat of a player was already counted.
func (v *nomination) counted(p *player) bool {
	i := slices.Index(v.order, p.ID)
	return i >= 0 && i < v.locked
}

// handError tells why a player must not raise a hand, or nil.
func (g *Game) handError(v *nomination, p *player) error {
	switch {
	case v.counted(p):
		return table.Error("Deine Stimme steht bereits fest.")
	case v.exile:
		return nil
	case g.votePolicy.AliveCannotVote && p.alive && !p.freeVote:
		return table.Error("Lebende dürfen gerade nicht abstimmen.")
	case p.alive && p.needsVoteToken && p.ghostVotes == 0:
		return errNoVotesLeft
	case !p.alive && !p.freeVote && !g.votePolicy.FreeDeadVotes && p.ghostVotes == 0:
		return errNoVotesLeft
	}
	return nil
}

// mayVote reports whether a player can take part in the vote that is going on.
// Only the server knows, because leaders can make exceptions for somebody.
func (g *Game) mayVote(p *player) bool {
	if v := g.vote(); v != nil {
		return g.handError(v, p) == nil
	}
	if v := g.poll(); v != nil {
		return g.pollError(v, p) == nil
	}
	return false
}

func (g *Game) raiseHand(p *player, up bool) error {
	v := g.vote()
	if v == nil {
		return errNoVote
	}
	if v.counted(p) {
		return table.Error("Deine Stimme steht bereits fest.")
	}
	if up {
		if err := g.handError(v, p); err != nil {
			return err
		}
		v.hands[p.ID] = true
	} else {
		delete(v.hands, p.ID)
	}
	return nil
}

// startVote starts or resumes the clockwise voting clock for the open nomination.
func (g *Game) startVote(seconds int) error {
	v := g.vote()
	if v == nil {
		return errNoVote
	}
	if seconds < 0 || seconds > maxVoteSeconds {
		return table.Error("Die Abstimmungszeit muss zwischen 0 und 60 Sekunden liegen.")
	}
	if seconds > 0 {
		v.voteSeconds = seconds
	}
	v.running = true
	if v.locked >= len(v.order) {
		g.finishNomination(v)
		return nil
	}
	if v.voteSeconds > 0 {
		v.nextTick = g.clock().Add(time.Duration(v.voteSeconds) * time.Second)
	} else {
		v.nextTick = time.Time{}
	}
	return nil
}

// pauseVote pauses the clockwise voting clock.
func (g *Game) pauseVote() error {
	v := g.vote()
	if v == nil {
		return errNoVote
	}
	v.running = false
	v.nextTick = time.Time{}
	return nil
}

// stepVote immediately locks the next seat in clockwise order and advances.
func (g *Game) stepVote() error {
	v := g.vote()
	if v == nil {
		return errNoVote
	}
	if v.locked < len(v.order) {
		v.locked++
	}
	v.votes = g.countVotes(v, true)
	if v.locked >= len(v.order) {
		g.finishNomination(v)
		return nil
	}
	if v.running && v.voteSeconds > 0 {
		v.nextTick = g.clock().Add(time.Duration(v.voteSeconds) * time.Second)
	}
	return nil
}

// Deadline returns when the next seat in a clockwise vote locks, or zero.
func (g *Game) Deadline() time.Time {
	if v := g.vote(); v != nil && v.running && !v.nextTick.IsZero() {
		return v.nextTick
	}
	return time.Time{}
}

// Expire advances a running clockwise vote when its per-seat deadline is reached.
func (g *Game) Expire() {
	if v := g.vote(); v != nil && v.running && !v.nextTick.IsZero() && !g.clock().Before(v.nextTick) {
		_ = g.stepVote()
	}
}

func (g *Game) countVotes(v *nomination, lockedOnly bool) int {
	total := 0
	if lockedOnly {
		limit := min(v.locked, len(v.order))
		for _, id := range v.order[:limit] {
			if !v.hands[id] {
				continue
			}
			if v.exile {
				total++
			} else if p := g.player(id); p != nil {
				total += p.voteWeight
			}
		}
		return max(0, total)
	}
	for id := range v.hands {
		if v.exile {
			total++
		} else if p := g.player(id); p != nil {
			total += p.voteWeight
		}
	}
	return max(0, total)
}

func (g *Game) finishNomination(v *nomination) {
	v.locked = len(v.order)
	v.running = false
	v.nextTick = time.Time{}
	v.open = false
	v.votes = g.countVotes(v, false)
	if !v.exile {
		g.candidateOverride = nil
		for id := range v.hands {
			p := g.player(id)
			if p == nil || p.ghostVotes <= 0 {
				continue
			}
			if p.alive {
				if p.needsVoteToken {
					p.ghostVotes--
				}
			} else if !p.freeVote && !g.votePolicy.FreeDeadVotes {
				p.ghostVotes--
			}
		}
	}
}

func (g *Game) closeVote() error {
	if v := g.vote(); v != nil {
		g.finishNomination(v)
		return nil
	}
	if v := g.poll(); v != nil {
		voters := v.votes.Voters()
		v.open = false
		if !v.allowDead {
			for _, id := range voters {
				if p := g.player(id); p != nil && !p.alive && p.ghostVotes > 0 {
					p.ghostVotes--
				}
			}
		}
		return nil
	}
	return errNoVote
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

// votesNeeded is half of the players still alive, rounded up.
func (g *Game) votesNeeded() int {
	alive := 0
	for _, p := range g.players() {
		if p.alive {
			alive++
		}
	}
	return max(1, (alive+1)/2)
}

func (g *Game) effectiveVotesNeeded() int {
	if g.votePolicy.MinVotes > 0 {
		return g.votePolicy.MinVotes
	}
	return g.votesNeeded()
}

// exileNeeded is half of all players (alive and dead), rounded up.
func (g *Game) exileNeeded() int {
	return max(1, (len(g.players())+1)/2)
}

func (g *Game) setCandidate(target string, clear bool) error {
	if g.phase != Day {
		return table.ErrPhase
	}
	if g.voting() {
		return errVoteOpen
	}
	if clear {
		g.candidateOverride = nil
		return nil
	}
	if target != "" && g.player(target) == nil {
		return table.ErrPerson
	}
	val := target
	g.candidateOverride = &val
	return nil
}

func (g *Game) candidateResult() (id string, blind bool) {
	if g.candidateOverride != nil {
		return *g.candidateOverride, false
	}
	if g.rules.Vote == roleset.Ballot {
		for _, v := range slices.Backward(g.polls) {
			if v.text == "" && !v.open {
				return v.votes.Winner(), false
			}
		}
		return "", false
	}
	best := 0
	for _, n := range g.nominations {
		if n.exile || n.open {
			continue
		}
		needed := n.needed
		if needed <= 0 {
			needed = g.effectiveVotesNeeded()
		}
		switch {
		case n.votes < needed:
		case n.votes > best:
			best, id, blind = n.votes, n.target, n.blind
		case n.votes == best:
			id, blind = "", false
		}
	}
	return id, blind
}

// candidate is the person to be banished today; a tie at the top saves everyone.
func (g *Game) candidate() string {
	id, _ := g.candidateResult()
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
	g.executed = append(g.executed, p.ID)
	return g.setAlive(p.ID, false)
}

// execute records an execution (defaulting to the current candidate) without
// requiring the target to be alive (e.g. Zombuul) and optionally letting them
// survive (e.g. Fool, Sailor, Devil's Advocate, Pacifist).
func (g *Game) execute(target string, survives bool) error {
	if g.phase != Day {
		return table.ErrPhase
	}
	if g.voting() {
		return errVoteOpen
	}
	if target == "" {
		target = g.candidate()
	}
	p := g.player(target)
	if p == nil {
		return table.Error("Heute trifft es niemanden.")
	}
	g.nominationsOpen = false
	g.executed = append(g.executed, p.ID)
	if !survives && p.alive {
		return g.setAlive(p.ID, false)
	}
	return nil
}

// exile exiles a traveller (does not count as the day's execution).
func (g *Game) exile(target string) error {
	if g.phase != Day {
		return table.ErrPhase
	}
	if g.voting() {
		return errVoteOpen
	}
	p := g.player(target)
	if p == nil {
		return table.ErrPerson
	}
	if !p.traveller || !p.alive {
		return table.Error("Nur lebende Reisende können ins Exil geschickt werden.")
	}
	p.exiled = true
	return g.setAlive(p.ID, false)
}
