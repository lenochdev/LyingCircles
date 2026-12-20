// Package council is a game without a leader about a town council in which a
// minority of smugglers knows each other. Every turn a chair proposes somebody
// for the harbour office. If the council agrees, the two of them choose a
// decree from a few that are drawn, and nobody else knows what they could
// choose from.
package council

import (
	"encoding/json"
	"math/rand/v2"
	"slices"

	"lyingcircles.com/internal/table"
	"lyingcircles.com/internal/text"
)

type Faction string

const (
	Pilots    Faction = "pilots"
	Smugglers Faction = "smugglers"
)

type Role string

const (
	Pilot    Role = "pilot"
	Smuggler Role = "smuggler"
	Crow     Role = "crow" // leads the smugglers
)

func (r Role) faction() Faction {
	if r == Pilot {
		return Pilots
	}
	return Smugglers
}

type Decree string

const (
	Light Decree = "light"
	Fog   Decree = "fog"
)

const (
	lightCards, fogCards = 6, 11
	lightToWin, fogToWin = 5, 6
	// crowFrom is how many fog decrees it takes until the crow wins by getting
	// the office.
	crowFrom = 3
	// vetoFrom is how many fog decrees it takes until a veto is possible.
	vetoFrom = 5
	// maxFailed is how many elections in a row can fail.
	maxFailed = 3
	drawn     = 3
)

type Phase string

const (
	Nominate Phase = "nominate" // the chair proposes somebody for the office
	Vote     Phase = "vote"     // everybody votes on it
	Discard  Phase = "discard"  // the chair takes one of three decrees away
	Enact    Phase = "enact"    // the office enacts one of the other two
	Veto     Phase = "veto"     // the chair decides whether both are dropped
	Use      Phase = "use"      // the chair uses a power
)

// Power is what a chair gets for a fog decree.
type Power string

const (
	Check   Power = "check"   // see the faction of somebody
	Peek    Power = "peek"    // see the next decrees
	Appoint Power = "appoint" // choose the next chair
	Expel   Power = "expel"   // remove somebody from the council
)

// smugglers is how many there are besides the crow. Up to 10 players the
// numbers are well tried, beyond that they are a guess.
var smugglers = map[int]int{5: 1, 6: 1, 7: 2, 8: 2, 9: 3, 10: 3, 11: 3, 12: 4, 13: 4, 14: 5}

// powersFor returns the power that comes with each fog decree.
func powersFor(players int) [fogToWin]Power {
	switch {
	case players <= 6:
		return [fogToWin]Power{"", "", Peek, Expel, Expel, ""}
	case players <= 8:
		return [fogToWin]Power{"", Check, Appoint, Expel, Expel, ""}
	default:
		return [fogToWin]Power{Check, Check, Appoint, Expel, Expel, ""}
	}
}

// crowKnows reports whether the crow knows the other smugglers.
func crowKnows(players int) bool { return players <= 6 }

type player struct {
	id      string
	role    Role
	out     bool
	checked bool               // can only happen once
	knows   map[string]Faction // from checking others
}

// turn is what the council remembers of one proposal.
type turn struct {
	Chair  string   `json:"chair"`
	Office string   `json:"office"`
	Yes    []string `json:"yes"`
	No     []string `json:"no"`
	Passed bool     `json:"passed"`
	// Decree is empty if there was none.
	Decree Decree `json:"decree,omitempty"`
	// Forced decrees come from the pile after too many failed elections.
	Forced bool `json:"forced,omitempty"`
	Vetoed bool `json:"vetoed,omitempty"`
	// Power was used on Target, if it is about somebody.
	Power  Power  `json:"power,omitempty"`
	Target string `json:"target,omitempty"`
}

type Reason string

const (
	ByLight    Reason = "light"
	ByFog      Reason = "fog"
	ByCrow     Reason = "crow"     // the crow got the office
	ByExpelled Reason = "expelled" // the crow had to leave
)

type Game struct {
	table.Base
	table   *table.Table
	players []*player // in the order they sit

	phase   Phase
	seat    int     // of the last regular chair
	next    *player // an appointed chair, who comes first
	chair   *player
	office  *player // proposed or elected
	last    [2]*player
	votes   map[string]bool
	pile    []Decree
	dropped []Decree
	hand    []Decree
	light   int
	fog     int
	failed  int
	refused bool // the chair has refused a veto this turn
	power   Power
	turns   []turn
	winner  Faction
	reason  Reason
}

func Kind() *table.Kind {
	return &table.Kind{
		ID: "hafenrat", Engine: "council", Name: text.Key("server.council.name"), Min: 5, Max: 14,
		Text: text.Key("server.council.text"),
		New: func(t *table.Table) table.Game {
			t.SetSpaces(table.Space{ID: table.Hall, Name: text.Key("server.council.chamber")})
			return &Game{table: t}
		},
	}
}

// CommState makes free time of proposing somebody and of using a power, so
// that chats and talks that the hosts allow only then stop while the council
// votes and while the two in charge choose a decree.
func (g *Game) CommState() table.CommState {
	return table.CommState{Day: true, Free: g.phase == Nominate || g.phase == Use}
}

func (g *Game) Start() error {
	people := g.table.Players()
	n := len(people)
	roles := []Role{Crow}
	for range smugglers[n] {
		roles = append(roles, Smuggler)
	}
	for len(roles) < n {
		roles = append(roles, Pilot)
	}
	rand.Shuffle(n, func(i, j int) { roles[i], roles[j] = roles[j], roles[i] })
	*g = Game{table: g.table, seat: rand.IntN(n)}
	for i, p := range people {
		g.players = append(g.players, &player{id: p.ID, role: roles[i], knows: map[string]Faction{}})
	}
	for range lightCards {
		g.dropped = append(g.dropped, Light)
	}
	for range fogCards {
		g.dropped = append(g.dropped, Fog)
	}
	g.refill()
	g.nextTurn()
	return nil
}

// refill shuffles the dropped decrees back in when too few are left.
func (g *Game) refill() {
	if len(g.pile) >= drawn {
		return
	}
	g.pile = append(g.pile, g.dropped...)
	g.dropped = nil
	rand.Shuffle(len(g.pile), func(i, j int) { g.pile[i], g.pile[j] = g.pile[j], g.pile[i] })
}

func (g *Game) nextTurn() {
	g.phase, g.office, g.hand, g.power, g.refused = Nominate, nil, nil, "", false
	if g.next != nil {
		g.chair, g.next = g.next, nil
		return
	}
	for {
		g.seat = (g.seat + 1) % len(g.players)
		if !g.players[g.seat].out {
			break
		}
	}
	g.chair = g.players[g.seat]
}

func (g *Game) player(id string) *player {
	for _, p := range g.players {
		if p.id == id {
			return p
		}
	}
	return nil
}

// inCouncil counts those who have not been expelled.
func (g *Game) inCouncil() int {
	n := 0
	for _, p := range g.players {
		if !p.out {
			n++
		}
	}
	return n
}

// barred reports whether somebody must not get the office now. Those who were
// elected last have to wait; in a small council only the office has to.
func (g *Game) barred(p *player) bool {
	return p.out || p == g.chair || p == g.last[1] || p == g.last[0] && g.inCouncil() > 5
}

func (g *Game) Apply(actor *table.Person, raw json.RawMessage) error {
	var c struct {
		Type   string `json:"type"`
		Target string `json:"target"`
		Index  int    `json:"index"`
		On     bool   `json:"on"`
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return table.ErrCommand
	}
	if g.table.Stage() != table.Running {
		return table.ErrPhase
	}
	p := g.player(actor.ID)
	switch c.Type {
	case "nominate":
		return g.nominate(p, c.Target)
	case "vote":
		return g.vote(p, c.On)
	case "discard":
		return g.discard(p, c.Index)
	case "enact":
		return g.enact(p, c.Index)
	case "veto":
		return g.veto(p)
	case "answer":
		return g.answer(p, c.On)
	case "use":
		return g.use(p, c.Target)
	}
	return table.ErrCommand
}

// turnOf checks that it is up to a person to do something in a phase.
func (g *Game) turnOf(p, who *player, phase Phase) error {
	if g.phase != phase {
		return table.ErrPhase
	}
	if p != who {
		return text.Err("server.council.notYourCall")
	}
	return nil
}

func (g *Game) nominate(p *player, target string) error {
	if err := g.turnOf(p, g.chair, Nominate); err != nil {
		return err
	}
	t := g.player(target)
	if t == nil || g.barred(t) {
		return text.Err("server.council.cannotBeHarbormaster")
	}
	g.phase, g.office, g.votes = Vote, t, map[string]bool{}
	return nil
}

// vote can be changed until the last person has voted.
func (g *Game) vote(p *player, yes bool) error {
	if g.phase != Vote {
		return table.ErrPhase
	}
	if p.out {
		return text.Err("server.council.offCouncil")
	}
	g.votes[p.id] = yes
	if len(g.votes) == g.inCouncil() {
		g.count()
	}
	return nil
}

func (g *Game) count() {
	t := turn{Chair: g.chair.id, Office: g.office.id, Yes: []string{}, No: []string{}}
	for _, p := range g.players {
		if p.out {
			continue
		}
		if g.votes[p.id] {
			t.Yes = append(t.Yes, p.id)
		} else {
			t.No = append(t.No, p.id)
		}
	}
	t.Passed = len(t.Yes) > len(t.No)
	g.turns = append(g.turns, t)
	if !t.Passed {
		g.fail()
		return
	}
	g.last = [2]*player{g.chair, g.office}
	if g.fog >= crowFrom && g.office.role == Crow {
		g.end(Smugglers, ByCrow)
		return
	}
	g.phase = Discard
	g.hand, g.pile = slices.Clone(g.pile[:drawn]), g.pile[drawn:]
}

// turn returns the current turn, which exists once the votes were counted.
func (g *Game) turn() *turn { return &g.turns[len(g.turns)-1] }

// fail is for turns without a decree. Too many in a row force one, which comes
// without a power and lets everybody be elected again.
func (g *Game) fail() {
	g.failed++
	if g.failed == maxFailed {
		g.refill()
		d := g.pile[0]
		g.pile = g.pile[1:]
		g.last = [2]*player{}
		g.turn().Forced = true
		if g.publish(d) {
			return
		}
	}
	g.refill()
	g.nextTurn()
}

// publish puts a decree into force and reports whether that ends the game.
func (g *Game) publish(d Decree) bool {
	g.failed = 0
	g.turn().Decree = d
	if d == Light {
		g.light++
	} else {
		g.fog++
	}
	switch {
	case g.light == lightToWin:
		g.end(Pilots, ByLight)
	case g.fog == fogToWin:
		g.end(Smugglers, ByFog)
	default:
		return false
	}
	return true
}

func (g *Game) take(i int) (Decree, error) {
	if i < 0 || i >= len(g.hand) {
		return "", text.Err("server.council.noDecree")
	}
	d := g.hand[i]
	g.hand = slices.Delete(g.hand, i, i+1)
	return d, nil
}

func (g *Game) discard(p *player, i int) error {
	if err := g.turnOf(p, g.chair, Discard); err != nil {
		return err
	}
	d, err := g.take(i)
	if err != nil {
		return err
	}
	g.dropped = append(g.dropped, d)
	g.phase = Enact
	return nil
}

func (g *Game) enact(p *player, i int) error {
	if err := g.turnOf(p, g.office, Enact); err != nil {
		return err
	}
	d, err := g.take(i)
	if err != nil {
		return err
	}
	g.drop()
	if g.publish(d) {
		return nil
	}
	g.refill()
	if d == Fog {
		g.power = powersFor(len(g.players))[g.fog-1]
	}
	if g.power == "" {
		g.nextTurn()
		return nil
	}
	g.phase = Use
	g.turn().Power = g.power
	return nil
}

func (g *Game) drop() {
	g.dropped = append(g.dropped, g.hand...)
	g.hand = nil
}

// veto asks the chair to drop both decrees.
func (g *Game) veto(p *player) error {
	if err := g.turnOf(p, g.office, Enact); err != nil {
		return err
	}
	if g.fog < vetoFrom {
		return text.Err("server.council.vetoTooEarly")
	}
	if g.refused {
		return text.Err("server.council.vetoRefused")
	}
	g.phase = Veto
	return nil
}

func (g *Game) answer(p *player, agree bool) error {
	if err := g.turnOf(p, g.chair, Veto); err != nil {
		return err
	}
	if !agree {
		g.phase, g.refused = Enact, true
		return nil
	}
	g.drop()
	g.refill()
	g.turn().Vetoed = true
	g.fail()
	return nil
}

// use applies the power. Peeking needs no target and just ends.
func (g *Game) use(p *player, target string) error {
	if err := g.turnOf(p, g.chair, Use); err != nil {
		return err
	}
	if g.power == Peek {
		g.nextTurn()
		return nil
	}
	t := g.player(target)
	if t == nil || !g.canTarget(t) {
		return text.Err("server.council.notWithPerson")
	}
	g.turn().Target = t.id
	switch g.power {
	case Check:
		t.checked = true
		p.knows[t.id] = t.role.faction()
	case Appoint:
		g.next = t
	case Expel:
		t.out = true
		if t.role == Crow {
			g.end(Pilots, ByExpelled)
			return nil
		}
	}
	g.nextTurn()
	return nil
}

func (g *Game) canTarget(t *player) bool {
	return !t.out && t != g.chair && (g.power != Check || !t.checked)
}

func (g *Game) end(winner Faction, reason Reason) {
	g.winner, g.reason, g.phase = winner, reason, ""
	g.table.End()
}

func (g *Game) Waiting() []string {
	switch g.phase {
	case Nominate, Discard, Veto, Use:
		return []string{g.chair.id}
	case Enact:
		return []string{g.office.id}
	case Vote:
		var ids []string
		for _, p := range g.players {
			if _, voted := g.votes[p.id]; !p.out && !voted {
				ids = append(ids, p.id)
			}
		}
		return ids
	}
	return nil
}

func (g *Game) Skip(person *table.Person) error {
	p := g.player(person.ID)
	anybody := func(ok func(*player) bool) string {
		var ids []string
		for _, t := range g.players {
			if ok(t) {
				ids = append(ids, t.id)
			}
		}
		if len(ids) == 0 {
			return ""
		}
		return ids[rand.IntN(len(ids))]
	}
	switch g.phase {
	case Nominate:
		return g.nominate(p, anybody(func(t *player) bool { return !g.barred(t) }))
	case Vote:
		return g.vote(p, rand.IntN(2) == 0)
	case Discard:
		return g.discard(p, rand.IntN(len(g.hand)))
	case Enact:
		return g.enact(p, rand.IntN(len(g.hand)))
	case Veto:
		return g.answer(p, rand.IntN(2) == 0)
	case Use:
		return g.use(p, anybody(g.canTarget))
	}
	return nil
}
