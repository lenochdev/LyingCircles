package led

import (
	"slices"
	"strings"
	"time"
	"unicode/utf8"

	"lyingcircles.com/internal/ballot"
	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
	"lyingcircles.com/internal/text"
)

var (
	errVoteOpen   = text.Err("server.led.voteOpen")
	errNoVote     = text.Err("server.led.noVote")
	errJudgeFirst = text.Err("server.led.judgeFirst")
	errNoVerdict  = text.Err("server.led.noVerdict")

	errNoVotesLeft = text.Err("server.led.noVotesLeft")

	errLeadersNominate = text.Err("server.led.leadersNominate")
	errOnBehalf        = text.Err("server.led.onBehalf")

	errVoteSeconds = text.Err("server.led.voteSeconds")
)

// After a nomination that could send somebody away, the game masters accept
// it or not. Whoever an accepted nomination is about goes at the end of the
// day, unless another accepted one has more votes. Each new nomination needs
// one vote more than the last accepted one, and half of the living at least;
// as many as the last accepted one make a tie, and a tie saves everybody.
type verdict int

const (
	// noVerdict: the vote is open, or it could not send anybody away.
	noVerdict verdict = iota
	// judging: the game masters have yet to accept or reject it.
	judging
	accepted
	rejected
)

func (v verdict) String() string {
	switch v {
	case judging:
		return "judging"
	case accepted:
		return "accepted"
	case rejected:
		return "rejected"
	}
	return ""
}

type nomination struct {
	// round is the day it was made on.
	round      int
	by, target string
	exile      bool
	blind      bool
	// needed is how many votes it takes: base, or one more than bar.
	needed int
	// base is half of the living, or what the game masters set instead.
	base int
	// bar is how many votes the last accepted nomination had before this one
	// began, 0 for none. As many make a tie.
	bar      int
	verdict  verdict
	hands    map[string]bool
	order    []string      // clockwise seat order starting after target, ending on target
	locked   int           // number of seats in order already locked
	running  bool          // clockwise timer active
	perSeat  time.Duration // time per seat
	tickFrom time.Time     // when the time of order[locked] began
	nextTick time.Time     // when order[locked] will lock automatically
	// countFrom is when counting begins after the countdown, see countdown;
	// zero before a countdown. With closing, every hand is counted at once
	// then, otherwise the clock begins.
	countFrom time.Time
	closing   bool
	open      bool
	// worths is how each raised hand counted when its seat was counted.
	worths map[string]int
	votes  int
	// spent are those whose vote the count used up, to give it back when the
	// nomination is called off afterwards, see undo.
	spent []string
}

// poll is a vote in which everybody names somebody (or a custom option) at the same time.
type poll struct {
	round int // the day of the poll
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
	if !g.running() {
		return table.ErrPhase
	}
	if vp.MinVotes < 0 || vp.MinVotes > maxPlayers {
		return text.Err("server.led.badMinVotes")
	}
	g.votePolicy = *vp
	return nil
}

func (g *Game) openPoll(question string, options []string, allowDead bool) error {
	if g.phase != Day {
		return table.ErrPhase
	}
	if g.voting() {
		return errVoteOpen
	}
	question = strings.TrimSpace(question)
	if utf8.RuneCountInString(question) > maxPollTextLen {
		return text.Err("server.led.questionTooLong")
	}
	if len(options) > maxPollOptions {
		return text.Err("server.led.tooManyOptions")
	}
	var clean []string
	for _, opt := range options {
		opt = strings.TrimSpace(opt)
		if opt == "" || utf8.RuneCountInString(opt) > 60 {
			return text.Err("server.led.badOption")
		}
		if !slices.Contains(clean, opt) {
			clean = append(clean, opt)
		}
	}
	g.polls = append(g.polls, &poll{
		round:     g.round,
		votes:     ballot.Ballot{},
		text:      question,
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
	if target != "" {
		if err := g.pollError(v, p); err != nil {
			return err
		}
		if len(v.options) > 0 {
			if !slices.Contains(v.options, target) {
				return text.Err("server.led.noOption")
			}
		} else if t := g.player(target); t == nil || !t.alive {
			return text.Err("server.led.cannotVoteFor")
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

// leadersNominable reports whether the game masters can be nominated: with a
// role in the set that allows it, whether in play or not, as nobody may learn
// that from whether it is possible.
func (g *Game) leadersNominable() bool {
	return g.set != nil && slices.ContainsFunc(g.set.Roles, func(r roleset.Role) bool { return r.LeadersNominable })
}

// leader returns the game master with the id, or nil.
func (g *Game) leader(id string) *table.Person {
	if p := g.table.Person(id); p != nil && g.table.Leads(p) {
		return p
	}
	return nil
}

// nominable checks that somebody can be nominated: a player, or a game master
// if the script allows it. A game master does not die, see banish.
func (g *Game) nominable(id string) error {
	switch {
	case g.player(id) != nil:
		return nil
	case g.leader(id) == nil:
		return table.ErrPerson
	case g.leadersNominable():
		return nil
	}
	return text.Err("server.led.leadersNotNominable")
}

// nominate opens a nomination on behalf of a player. Only the game masters do,
// as the players tell them whom they nominate; the nominations open with it.
// The game sets no limit on who nominates how often or who is nominated more
// than once: the game masters see it and decide, as abilities change it.
func (g *Game) nominate(byID, targetID string) error {
	if g.phase != Day || g.rules.Vote != roleset.Nominations {
		return table.ErrPhase
	}
	if err := g.busy(); err != nil {
		return err
	}
	if g.player(byID) == nil {
		return errOnBehalf
	}
	if err := g.nominable(targetID); err != nil {
		return err
	}
	g.table.Gather()
	base, bar := g.effectiveVotesNeeded(), g.bar()
	v := &nomination{
		round:   g.round,
		by:      byID,
		target:  targetID,
		blind:   g.blindVotes(),
		needed:  max(base, bar+1),
		base:    base,
		bar:     bar,
		hands:   map[string]bool{},
		order:   g.clockwiseOrder(targetID),
		perSeat: perSeat(g.rules.VoteSeconds),
		open:    true,
	}
	g.nominations = append(g.nominations, v)
	g.keepHands(v)
	return nil
}

// keepHands lets the hands that are up when a vote begins stay up in it, as
// votes, for whoever may vote.
func (g *Game) keepHands(v *nomination) {
	for _, p := range g.players() {
		if g.handError(v, p) == nil && g.table.TakeHand(p.ID) {
			v.hands[p.ID] = true
		}
	}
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
		return text.Err("server.led.exileTravellers")
	}
	if !byLeader {
		for _, n := range g.nominations {
			if n.exile && n.target == target.ID {
				return text.Err("server.led.alreadyExiled")
			}
		}
	}
	g.table.Gather()
	byID := actor.ID
	if byLeader {
		byID = ""
	}
	v := &nomination{
		round:   g.round,
		by:      byID,
		target:  target.ID,
		exile:   true,
		needed:  g.exileNeeded(),
		hands:   map[string]bool{},
		order:   g.clockwiseOrder(target.ID),
		perSeat: perSeat(g.rules.VoteSeconds),
		open:    true,
	}
	g.nominations = append(g.nominations, v)
	g.keepHands(v)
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
		return text.Err("server.led.voteFixed")
	case v.exile:
		return nil
	case g.votePolicy.AliveCannotVote && p.alive && !p.freeVote:
		return text.Err("server.led.livingMayNotVote")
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

// dropLostVotes takes back the hands and votes of those who may no longer
// vote, but no hand whose seat has already been counted.
func (g *Game) dropLostVotes() {
	if v := g.vote(); v != nil {
		for id := range v.hands {
			if p := g.player(id); p == nil || !v.counted(p) && g.handError(v, p) != nil {
				delete(v.hands, id)
			}
		}
	}
	if v := g.poll(); v != nil {
		for _, id := range v.votes.Voters() {
			if p := g.player(id); p == nil || g.pollError(v, p) != nil {
				v.votes.Cast(id, "")
			}
		}
	}
}

func (g *Game) raiseHand(p *player, up bool) error {
	v := g.vote()
	if v == nil {
		return errNoVote
	}
	if v.counted(p) {
		return text.Err("server.led.voteFixed")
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

// perSeat is how long each seat has in a clockwise vote.
func perSeat(seconds float64) time.Duration {
	return time.Duration(roleset.NearestVoteSeconds(seconds) * float64(time.Second))
}

// startVote starts or resumes the clockwise voting clock for the open
// nomination, with another time per seat if seconds is not zero.
// countdown is how long everybody sees 3, 2, 1 before the hands of a vote
// begin to count.
const countdown = 3 * time.Second

func (g *Game) startVote(seconds float64) error {
	v := g.vote()
	if v == nil {
		return errNoVote
	}
	if seconds != 0 && !roleset.ValidVoteSeconds(seconds) {
		return errVoteSeconds
	}
	if seconds != 0 {
		v.perSeat = perSeat(seconds)
	}
	v.running = true
	if v.locked >= len(v.order) {
		g.finishNomination(v)
		return nil
	}
	// Before the first seat, everybody counts down together.
	if v.locked == 0 && v.countFrom.IsZero() {
		v.countFrom = g.clock().Add(countdown)
	}
	g.tick(v)
	return nil
}

// tick gives the next seat its time, if the clock runs, once the countdown
// is over.
func (g *Game) tick(v *nomination) {
	if !v.running {
		v.tickFrom, v.nextTick = time.Time{}, time.Time{}
		return
	}
	v.tickFrom = g.clock()
	if v.countFrom.After(v.tickFrom) {
		v.tickFrom = v.countFrom
	}
	v.nextTick = v.tickFrom.Add(v.perSeat)
}

// counting tells how long the countdown of a vote has to go, or 0.
func (g *Game) counting(v *nomination) time.Duration {
	if v.countFrom.IsZero() {
		return 0
	}
	return max(0, v.countFrom.Sub(g.clock()))
}

// setVoteSpeed changes the time per seat, for the next votes and for the one
// going on: the seat being counted keeps the time it has already had.
func (g *Game) setVoteSpeed(seconds float64) error {
	if !roleset.ValidVoteSeconds(seconds) {
		return errVoteSeconds
	}
	g.rules.VoteSeconds = seconds
	v := g.vote()
	if v == nil {
		return nil
	}
	v.perSeat = perSeat(seconds)
	switch {
	case !v.running:
	case v.tickFrom.IsZero():
		g.tick(v)
	default:
		v.nextTick = v.tickFrom.Add(v.perSeat)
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
	// Paused during the countdown, it counts down again when it goes on.
	if v.locked == 0 {
		v.countFrom = time.Time{}
	}
	g.tick(v)
	return nil
}

// stepVote locks the next seat in clockwise order and advances, once its time
// is up.
func (g *Game) stepVote() error {
	v := g.vote()
	if v == nil {
		return errNoVote
	}
	if v.locked < len(v.order) {
		g.count(v, v.order[v.locked])
		v.locked++
	}
	v.votes = v.tally()
	if v.locked >= len(v.order) {
		g.finishNomination(v)
		return nil
	}
	g.tick(v)
	return nil
}

// Deadline returns when the next seat in a clockwise vote locks, or when a
// vote counted at once is counted after its countdown, or zero.
func (g *Game) Deadline() time.Time {
	v := g.vote()
	switch {
	case v == nil:
	case v.closing:
		return v.countFrom
	case v.running && !v.nextTick.IsZero():
		return v.nextTick
	}
	return time.Time{}
}

// Expire advances a running clockwise vote when its per-seat deadline is
// reached, and counts a vote at once when its countdown is over.
func (g *Game) Expire() {
	v := g.vote()
	switch {
	case v == nil:
	case v.closing && !g.clock().Before(v.countFrom):
		g.finishNomination(v)
	case v.running && !v.nextTick.IsZero() && !g.clock().Before(v.nextTick):
		_ = g.stepVote()
	}
}

// count fixes how the hand of id counts, at the moment it is counted: what
// changes the vote, such as a marker, is worked out only then.
func (g *Game) count(v *nomination, id string) {
	if !v.hands[id] {
		return
	}
	if v.worths == nil {
		v.worths = map[string]int{}
	}
	v.worths[id] = g.worth(v, id)
}

// worth is how the hand of id would count right now.
func (g *Game) worth(v *nomination, id string) int {
	if v.exile {
		return 1
	}
	p := g.player(id)
	if p == nil {
		return 0
	}
	w := p.voteWeight
	for _, m := range p.markers {
		if m.Votes != nil {
			w *= *m.Votes
		}
	}
	return w
}

// counts is how far the count had come after each seat whose hand was counted,
// in the order of the seats.
func (v *nomination) counts() map[string]int {
	var out map[string]int
	total := 0
	for _, id := range v.order[:min(v.locked, len(v.order))] {
		w, ok := v.worths[id]
		if !ok {
			continue
		}
		total += w
		if out == nil {
			out = map[string]int{}
		}
		out[id] = max(0, total)
	}
	return out
}

// tally adds up the hands counted so far.
func (v *nomination) tally() int {
	total := 0
	for _, w := range v.worths {
		total += w
	}
	return max(0, total)
}

// expected is what the vote would come to if all hands were counted now.
func (g *Game) expected(v *nomination) int {
	total := 0
	for id := range v.hands {
		if w, ok := v.worths[id]; ok {
			total += w
		} else {
			total += g.worth(v, id)
		}
	}
	return max(0, total)
}

func (g *Game) finishNomination(v *nomination) {
	v.locked = len(v.order)
	v.running = false
	v.tickFrom, v.nextTick = time.Time{}, time.Time{}
	v.countFrom, v.closing = time.Time{}, false
	v.open = false
	for id := range v.hands {
		if _, ok := v.worths[id]; !ok {
			g.count(v, id)
		}
	}
	v.votes = v.tally()
	if !v.exile {
		if v.votes >= v.needed || v.bar > 0 && v.votes == v.bar && v.votes >= v.base {
			v.verdict = judging
		}
		for id := range v.hands {
			p := g.player(id)
			if p == nil || p.ghostVotes <= 0 {
				continue
			}
			if p.alive && p.needsVoteToken || !p.alive && !p.freeVote && !g.votePolicy.FreeDeadVotes {
				p.ghostVotes--
				v.spent = append(v.spent, id)
			}
		}
	}
}

// closeVote counts every hand of the vote going on at once, after a
// countdown if one is asked for and nothing has been counted yet. Asked
// again during the countdown, or without one, it counts right away.
func (g *Game) closeVote(withCountdown bool) error {
	if v := g.vote(); v != nil {
		if withCountdown && v.locked == 0 && v.countFrom.IsZero() && !v.running {
			v.countFrom, v.closing = g.clock().Add(countdown), true
			return nil
		}
		g.finishNomination(v)
		return nil
	}
	if v := g.poll(); v != nil {
		voters := v.votes.Voters()
		v.open = false
		if v.text == "" && len(v.options) == 0 {
			g.candidateOverride = nil
		}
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
// nominated. A nomination counted already goes as well while the game masters
// have not decided on it, see undone, and gives back the votes it used up.
func (g *Game) cancelVote() error {
	if !g.voting() {
		if n := g.undone(); n != nil {
			g.undo(n)
			return nil
		}
		return errNoVote
	}
	g.polls = slices.DeleteFunc(g.polls, func(v *poll) bool { return v.open })
	g.nominations = slices.DeleteFunc(g.nominations, func(n *nomination) bool { return n.open })
	return nil
}

// restartVote begins the nomination going on, or the one counted last that
// the game masters have not decided on, all over again: by the same person
// about the same, with the hands that are up now.
func (g *Game) restartVote() error {
	n := g.vote()
	if n == nil {
		n = g.undone()
	}
	if n == nil || n.exile {
		return errNoVote
	}
	// Whatever has happened since, it can begin again before it goes.
	if g.player(n.by) == nil {
		return errOnBehalf
	}
	if err := g.nominable(n.target); err != nil {
		return err
	}
	g.undo(n)
	return g.nominate(n.by, n.target)
}

// undone is the last nomination of the day if it is counted, not about an
// exile, and the game masters have not decided on it yet, or nil.
func (g *Game) undone() *nomination {
	if len(g.nominations) == 0 {
		return nil
	}
	n := g.nominations[len(g.nominations)-1]
	if n.open || n.exile || n.round != g.round || n.verdict != noVerdict && n.verdict != judging {
		return nil
	}
	return n
}

// undo takes a nomination back, with the votes its count used up.
func (g *Game) undo(n *nomination) {
	for _, id := range n.spent {
		if p := g.player(id); p != nil {
			p.ghostVotes++
		}
	}
	g.nominations = slices.DeleteFunc(g.nominations, func(o *nomination) bool { return o == n })
}

// blindVotes tells whether the next vote is secret: because the game
// masters say so, or because of a role, see secretBy.
func (g *Game) blindVotes() bool { return g.votePolicy.Blind || g.secretBy() != "" }

// secretBy is the role that keeps the votes secret now, if any: one with
// SecretVotes that somebody alive has, unless an impairment lies on them.
func (g *Game) secretBy() string {
	for _, p := range g.players() {
		if r := g.set.Role(p.role); r != nil && r.SecretVotes && p.alive && !g.impaired(p) {
			return r.ID
		}
	}
	return ""
}

// impaired tells whether a reminder lies on somebody that takes their ability
// away, such as poisoned or drunk, see roleset.Set.Impairments.
func (g *Game) impaired(p *player) bool {
	return slices.ContainsFunc(p.markers, func(m Marker) bool {
		return slices.ContainsFunc(g.set.Impairments, func(t text.Text) bool {
			return strings.EqualFold(m.Text, t.En) || strings.EqualFold(m.Text, t.De)
		})
	})
}

// busy tells why the day cannot go on right now: a vote going on, or a
// nomination the game masters have yet to accept or reject.
func (g *Game) busy() error {
	if g.voting() {
		return errVoteOpen
	}
	if g.judging() != nil {
		return errJudgeFirst
	}
	return nil
}

// judging is the nomination the game masters have yet to accept or reject.
func (g *Game) judging() *nomination {
	for _, n := range g.nominations {
		if n.verdict == judging {
			return n
		}
	}
	return nil
}

// judge accepts or rejects the nomination that waits for it. The game
// masters can also accept the last one of the day when it had too few votes,
// as long as no other has begun since: that puts its target on the block,
// even with fewer votes than whoever was there.
func (g *Game) judge(accept bool) error {
	v := g.judging()
	anyway := false
	if v == nil && accept {
		v = g.tooFew()
		anyway = v != nil
	}
	if v == nil {
		return errNoVerdict
	}
	v.verdict = rejected
	if accept {
		v.verdict = accepted
		g.candidateOverride = nil
		if anyway {
			target := v.target
			g.candidateOverride = &target
		}
	}
	return nil
}

// tooFew is the last nomination of the day if it is over and had too few
// votes to send anybody away, or nil.
func (g *Game) tooFew() *nomination {
	if len(g.nominations) == 0 {
		return nil
	}
	n := g.nominations[len(g.nominations)-1]
	if n.open || n.exile || n.verdict != noVerdict {
		return nil
	}
	return n
}

// bar is how many votes the last accepted nomination had, which the next one
// has to beat; 0 for none.
func (g *Game) bar() int {
	bar := 0
	for _, n := range g.accepted() {
		bar = max(bar, n.votes)
	}
	return bar
}

// accepted are the nominations of the day that the game masters accepted,
// about people who are still there.
func (g *Game) accepted() []*nomination {
	var out []*nomination
	for _, n := range g.nominations {
		if !n.exile && n.verdict == accepted && (g.player(n.target) != nil || g.leader(n.target) != nil) {
			out = append(out, n)
		}
	}
	return out
}

// nextNeeded is how many votes the next nomination needs, for everybody to
// see, and the half of the living alone for players while the votes are
// secret.
func (g *Game) nextNeeded(leads bool) int {
	base := g.effectiveVotesNeeded()
	for _, n := range g.accepted() {
		if n.blind && !leads {
			return base
		}
	}
	return max(base, g.bar()+1)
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
	if err := g.busy(); err != nil {
		return err
	}
	if clear {
		g.candidateOverride = nil
		return nil
	}
	if target != "" {
		if err := g.nominable(target); err != nil {
			return err
		}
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
			if v.text == "" && len(v.options) == 0 && !v.open {
				return v.votes.Winner(), false
			}
		}
		return "", false
	}
	// Accepted with too few votes, even none at all, it still counts.
	best := -1
	for _, n := range g.accepted() {
		switch {
		case n.votes > best:
			best, id, blind = n.votes, n.target, n.blind
		case n.votes == best:
			id, blind = "", false
		}
	}
	return id, blind
}

// tied tells whether the accepted nominations came to a tie, as far as the
// viewer may know: players do not learn it from secret votes.
func (g *Game) tied(leads bool) bool {
	accepted := g.accepted()
	if g.candidateOverride != nil || len(accepted) == 0 || g.candidate() != "" {
		return false
	}
	return leads || !slices.ContainsFunc(accepted, func(n *nomination) bool { return n.blind })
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
	if err := g.busy(); err != nil {
		return err
	}
	if g.executeLeader(g.candidate()) {
		return nil
	}
	p := g.player(g.candidate())
	if p == nil || !p.alive {
		return text.Err("server.led.nobodyHit")
	}
	g.executed = append(g.executed, p.ID)
	return g.setAlive(p.ID, false)
}

// executeLeader records the execution of a game master, if it hits one. Nobody
// dies; what follows, such as good winning, the game master decides.
func (g *Game) executeLeader(id string) bool {
	if g.leader(id) == nil || !g.leadersNominable() {
		return false
	}
	g.executed = append(g.executed, id)
	return true
}

// execute records an execution (defaulting to the current candidate) without
// requiring the target to be alive (some roles only seem dead) and optionally letting them
// survive (e.g. Fool, Sailor, Devil's Advocate, Pacifist).
func (g *Game) execute(target string, survives bool) error {
	if g.phase != Day {
		return table.ErrPhase
	}
	if err := g.busy(); err != nil {
		return err
	}
	if target == "" {
		target = g.candidate()
	}
	if g.executeLeader(target) {
		return nil
	}
	p := g.player(target)
	if p == nil {
		return text.Err("server.led.nobodyHit")
	}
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
		return text.Err("server.led.exileTravellers")
	}
	p.exiled = true
	return g.setAlive(p.ID, false)
}
