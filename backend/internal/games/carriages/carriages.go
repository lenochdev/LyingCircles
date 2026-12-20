// Package carriages is a game without a leader in which everybody is in one of
// two spaces that cannot hear each other. When the clock runs out, each
// carriage sends some people to the other one. In the end it only matters
// whether two people are in the same carriage.
package carriages

import (
	"encoding/json"
	"fmt"
	"math/rand/v2"
	"slices"
	"strings"
	"time"

	"lyingcircles.com/internal/ballot"
	"lyingcircles.com/internal/table"
	"lyingcircles.com/internal/text"
)

type Phase string

const (
	Talk     Phase = "talk"
	Exchange Phase = "exchange"
)

type Team string

const (
	Escort Team = "escort" // wins if the courier is away from the igniter
	Sparks Team = "sparks" // wins if they are together
	Nobody Team = "nobody"
)

type Role string

const (
	Courier  Role = "courier"
	Igniter  Role = "igniter"
	Stowaway Role = "stowaway" // wins by being where the courier is
	Member   Role = "member"
)

type Card struct {
	Team Team `json:"team"`
	Role Role `json:"role,omitempty"` // empty if only the team is known
}

const exchangeTime = time.Minute

var paces = map[string]float64{"short": 0.5, "normal": 1, "long": 1.5}

// plan is how long people can talk in each round, and how many leave each
// carriage after it.
type plan struct {
	minutes  []int
	hostages []int
}

func planFor(players int) plan {
	switch {
	case players <= 10:
		return plan{[]int{4, 3, 2}, []int{1, 1, 1}}
	case players <= 15:
		return plan{[]int{5, 4, 3, 2}, []int{2, 2, 1, 1}}
	default:
		return plan{[]int{5, 4, 3, 2}, []int{3, 2, 2, 1}}
	}
}

// level is how much of a card somebody has seen.
type level int

const (
	team level = iota + 1
	full
)

func levelOf(isFull bool) level {
	if isFull {
		return full
	}
	return team
}

type player struct {
	*table.Person
	card  Card
	car   *car
	ready bool
	seen  map[string]level // what this player has seen of others
	// offers are trades this player has proposed to others.
	offers map[string]level
}

type car struct {
	id      string
	name    text.Text
	leader  string
	votes   ballot.Ballot
	leaving []string // chosen by the leader, nil until then
}

// swap is who has changed the carriage after a round.
type swap struct {
	Round int      `json:"round"`
	Front []string `json:"front"` // those who left it
	Rear  []string `json:"rear"`
}

type Game struct {
	table.Base
	table *table.Table
	pace  string

	phase    Phase
	plan     plan
	round    int // counts from 1
	deadline time.Time
	players  []*player
	cars     [2]*car
	swaps    []swap
	winner   Team
	stowaway bool // whether the stowaway has won as well
}

func Kind() *table.Kind {
	return &table.Kind{
		ID: "waggons", Engine: "carriages", Name: text.Key("server.carriages.name"), Min: 6, Max: 20,
		Text: text.Key("server.carriages.text"),
		New: func(t *table.Table) table.Game {
			g := &Game{table: t, pace: "normal"}
			g.Reset()
			return g
		},
	}
}

func (g *Game) Reset() {
	g.phase, g.deadline = "", time.Time{}
	g.table.SetSpaces(table.Space{ID: table.Hall, Name: text.Key("server.carriages.platform")})
}

func (g *Game) AllowComm() bool { return false }

func (g *Game) CommState() table.CommState {
	return table.CommState{Day: true, Free: g.phase == "" || g.phase == Talk}
}

func (g *Game) Start() error {
	people := g.table.Players()
	n := len(people)
	g.plan, g.round, g.swaps, g.winner, g.stowaway = planFor(n), 0, nil, "", false
	g.cars = [2]*car{
		{id: "front", name: text.Key("server.carriages.front"), votes: ballot.Ballot{}},
		{id: "rear", name: text.Key("server.carriages.rear"), votes: ballot.Ballot{}},
	}
	compartments := 2
	if n > 10 {
		compartments = 3
	}
	spaces := []table.Space{
		// Keep a neutral hidden platform at index 0 so the gallery is never placed inside a carriage.
		{ID: table.Hall, Name: text.Key("server.carriages.platform"), Hidden: true},
	}
	for _, c := range g.cars {
		spaces = append(spaces, table.Space{ID: c.id, Name: c.name})
		for i := range compartments {
			spaces = append(spaces, table.Space{
				ID:   fmt.Sprintf("%s-%d", c.id, i+1),
				Name: text.Key("server.carriages.compartment").With("number", i+1),
			})
		}
	}
	g.table.SetSpaces(spaces...)

	cards := deck(n)
	seats := rand.Perm(n)
	odd := rand.IntN(2)
	g.players = nil
	for i, p := range people {
		c := g.cars[(seats[i]+odd)%2]
		g.players = append(g.players, &player{
			Person: p, card: cards[i], car: c, seen: map[string]level{}, offers: map[string]level{},
		})
		g.table.Put(p, c.id)
	}
	g.nextRound()
	return nil
}

// deck returns shuffled cards: two teams of the same size and, for an odd
// number of players, somebody who belongs to neither.
func deck(players int) []Card {
	cards := []Card{{Escort, Courier}, {Sparks, Igniter}}
	if players%2 == 1 {
		cards = append(cards, Card{Nobody, Stowaway})
	}
	for len(cards) < players {
		cards = append(cards, Card{Escort, Member}, Card{Sparks, Member})
	}
	rand.Shuffle(len(cards), func(i, j int) { cards[i], cards[j] = cards[j], cards[i] })
	return cards
}

func (g *Game) nextRound() {
	g.round++
	g.phase = Talk
	minutes := float64(g.plan.minutes[g.round-1]) * paces[g.pace]
	g.deadline = time.Now().Add(time.Duration(minutes * float64(time.Minute)))
	for _, p := range g.players {
		p.ready = false
	}
}

func (g *Game) hostages() int { return g.plan.hostages[g.round-1] }

func (g *Game) player(id string) *player {
	for _, p := range g.players {
		if p.ID == id {
			return p
		}
	}
	return nil
}

func (g *Game) inside(c *car) []*player {
	return slices.DeleteFunc(slices.Clone(g.players), func(p *player) bool { return p.car != c })
}

func (g *Game) Apply(actor *table.Person, raw json.RawMessage) error {
	var c struct {
		Type    string   `json:"type"`
		Pace    string   `json:"pace"`
		Target  string   `json:"target"`
		Targets []string `json:"targets"`
		Full    bool     `json:"full"`
		On      bool     `json:"on"`
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return table.ErrCommand
	}
	if c.Type == "setPace" {
		return g.setPace(actor, c.Pace)
	}
	if g.table.Stage() != table.Running {
		return table.ErrPhase
	}
	p := g.player(actor.ID)
	switch c.Type {
	case "ready":
		return g.setReady(p, c.On)
	case "vote":
		return g.vote(p, c.Target)
	case "show":
		return g.show(p, c.Target, levelOf(c.Full))
	case "offer":
		return g.offer(p, c.Target, levelOf(c.Full), c.On)
	case "choose":
		return g.choose(p, c.Targets)
	}
	return table.ErrCommand
}

func (g *Game) setPace(actor *table.Person, pace string) error {
	if !actor.Host {
		return table.ErrHostOnly
	}
	if g.table.Stage() != table.Lobby {
		return table.ErrPhase
	}
	if _, ok := paces[pace]; !ok {
		return table.ErrCommand
	}
	g.pace = pace
	return nil
}

// --- talking ---

// setReady lets a round end early once everybody agrees.
func (g *Game) setReady(p *player, on bool) error {
	if g.phase != Talk {
		return table.ErrPhase
	}
	p.ready = on
	if !slices.ContainsFunc(g.players, func(p *player) bool { return !p.ready }) {
		g.stopTalking()
	}
	return nil
}

// vote is for the leader of a carriage. It stays open during a round, and
// whoever has the most votes leads. A tie changes nothing.
func (g *Game) vote(p *player, target string) error {
	if g.phase != Talk {
		return table.ErrPhase
	}
	if t := g.player(target); target != "" && (t == nil || t.car != p.car) {
		return text.Err("server.carriages.notInYourCarriage")
	}
	p.car.votes.Cast(p.ID, target)
	p.car.elect()
	return nil
}

func (c *car) elect() {
	if w := c.votes.Winner(); w != "" {
		c.leader = w
	}
}

// near returns somebody in the same space, because cards are shown in person.
func (g *Game) near(p *player, target string) (*player, error) {
	t := g.player(target)
	if t == nil || t == p || t.Free {
		return nil, table.ErrPerson
	}
	if t.car != p.car {
		return nil, text.Err("server.carriages.otherCarriageOnlyWhenChanging")
	}
	if t.Space != p.Space {
		return nil, text.Err("server.carriages.sameRoomOnly")
	}
	return t, nil
}

// show lets somebody see the own card. Cards never change, so this is for good.
func (g *Game) show(p *player, target string, l level) error {
	t, err := g.near(p, target)
	if err != nil {
		return err
	}
	t.seen[p.ID] = max(t.seen[p.ID], l)
	return nil
}

// offer proposes that both show the same part of their cards. It happens once
// both have offered it.
func (g *Game) offer(p *player, target string, l level, on bool) error {
	t, err := g.near(p, target)
	if err != nil {
		return err
	}
	if !on {
		delete(p.offers, t.ID)
		return nil
	}
	if t.offers[p.ID] != l {
		p.offers[t.ID] = l
		return nil
	}
	delete(t.offers, p.ID)
	delete(p.offers, t.ID)
	t.seen[p.ID] = max(t.seen[p.ID], l)
	p.seen[t.ID] = max(p.seen[t.ID], l)
	return nil
}

func (g *Game) CanEnter(p *table.Person, space string) error {
	if g.table.Stage() != table.Running {
		return nil
	}
	if g.phase == Exchange {
		return text.Err("server.carriages.togetherWhileChanging")
	}
	if c := g.player(p.ID).car; space != c.id && !strings.HasPrefix(space, c.id+"-") {
		return text.Err("server.carriages.otherCarriageOnlyWhenChanging")
	}
	return nil
}

func (g *Game) Moved(p *table.Person) {
	if g.table.Stage() == table.Running {
		g.dropOffers()
	}
}

// dropOffers forgets offers between people who are not together any more.
func (g *Game) dropOffers() {
	for _, p := range g.players {
		for id := range p.offers {
			if g.player(id).Space != p.Space {
				delete(p.offers, id)
			}
		}
	}
}

// Sees is about compartments. Who is in which carriage is known to everybody.
// The gallery sees nobody's compartment, and nobody sees into the gallery.
func (g *Game) Sees(viewer, p *table.Person) bool {
	me, o := g.player(viewer.ID), g.player(p.ID)
	return me != nil && o != nil && me.car == o.car
}

// --- changing carriages ---

func (g *Game) stopTalking() {
	g.phase = Exchange
	g.deadline = time.Now().Add(exchangeTime)
	for _, p := range g.players {
		g.table.Put(p.Person, p.car.id)
	}
	g.dropOffers()
	for _, c := range g.cars {
		c.leaving = nil
		if c.leader == "" {
			all := g.inside(c)
			c.leader = all[rand.IntN(len(all))].ID
		}
	}
}

// choose decides who leaves a carriage. Only its leader can do that.
func (g *Game) choose(p *player, targets []string) error {
	c := p.car
	if g.phase != Exchange {
		return table.ErrPhase
	}
	if c.leader != p.ID {
		return text.Err("server.carriages.leaderDecides")
	}
	if c.leaving != nil {
		return text.Err("server.carriages.alreadyChosen")
	}
	if len(targets) != g.hostages() {
		return text.Err("server.carriages.chooseExactly").With("count", g.hostages())
	}
	for i, id := range targets {
		t := g.player(id)
		if t == nil || t.car != c || slices.Contains(targets[:i], id) {
			return text.Err("server.carriages.badChoice")
		}
		if t == p {
			return text.Err("server.carriages.leaderStays")
		}
	}
	c.leaving = slices.Clone(targets)
	g.exchange()
	return nil
}

func (g *Game) chooseAtRandom(c *car) {
	var ids []string
	for _, p := range g.inside(c) {
		if p.ID != c.leader {
			ids = append(ids, p.ID)
		}
	}
	rand.Shuffle(len(ids), func(i, j int) { ids[i], ids[j] = ids[j], ids[i] })
	c.leaving = ids[:g.hostages()]
	g.exchange()
}

// exchange happens as soon as both leaders have chosen.
func (g *Game) exchange() {
	front, rear := g.cars[0], g.cars[1]
	if front.leaving == nil || rear.leaving == nil {
		return
	}
	g.swaps = append(g.swaps, swap{g.round, front.leaving, rear.leaving})
	g.send(front, rear)
	g.send(rear, front)
	front.elect()
	rear.elect()
	g.dropOffers()
	if g.round < len(g.plan.minutes) {
		g.nextRound()
		return
	}
	g.finish()
}

func (g *Game) send(from, to *car) {
	for _, id := range from.leaving {
		p := g.player(id)
		p.car = to
		g.table.Put(p.Person, to.id)
		delete(from.votes, id)
		for voter, choice := range from.votes {
			if choice == id {
				delete(from.votes, voter)
			}
		}
	}
}

func (g *Game) finish() {
	where := map[Role]*car{}
	for _, p := range g.players {
		where[p.card.Role] = p.car
	}
	g.winner = Escort
	if where[Courier] == where[Igniter] {
		g.winner = Sparks
	}
	g.stowaway = where[Stowaway] == where[Courier]
	g.Reset()
	g.table.End()
}

func (g *Game) Deadline() time.Time { return g.deadline }

func (g *Game) Expire() {
	switch g.phase {
	case Talk:
		g.stopTalking()
	case Exchange:
		for _, c := range g.cars {
			if g.phase == Exchange && c.leaving == nil {
				g.chooseAtRandom(c)
			}
		}
	}
}

// Waiting is whoever is not ready yet while people talk, as a round only ends
// early once everybody is, and the leaders who have not chosen yet during the
// exchange.
func (g *Game) Waiting() []string {
	var ids []string
	switch g.phase {
	case Talk:
		for _, p := range g.players {
			if !p.ready {
				ids = append(ids, p.ID)
			}
		}
	case Exchange:
		for _, c := range g.cars {
			if c.leaving == nil {
				ids = append(ids, c.leader)
			}
		}
	}
	return ids
}

// Skip makes somebody who is gone ready while people talk, so that a seat
// nobody has taken over does not keep the others waiting for the clock.
// During the exchange it chooses at random for a leader who is gone.
func (g *Game) Skip(p *table.Person) error {
	if g.phase == Talk {
		return g.setReady(g.player(p.ID), true)
	}
	g.chooseAtRandom(g.player(p.ID).car)
	return nil
}
