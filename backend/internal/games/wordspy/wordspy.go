// Package wordspy is a short game without a leader: everybody knows a secret
// word except for the spies. One after another people give a hint, then they
// vote somebody out. A spy who is caught may still guess the word.
package wordspy

import (
	_ "embed"
	"encoding/json"
	"math/rand/v2"
	"slices"
	"strings"

	"lyingcircles.com/internal/ballot"
	"lyingcircles.com/internal/table"
	"lyingcircles.com/internal/text"
)

type Phase string

const (
	Hints Phase = "hints"
	Vote  Phase = "vote"
	Guess Phase = "guess"
)

const (
	GroupWins = "group"
	SpiesWin  = "spies"

	// guessOptions is how many words a caught spy can choose from.
	guessOptions = 8
)

// topic is a list of words that belong together. Every word has the same
// meaning in each language, so that everybody can be told it in their own.
type topic struct {
	ID    string      `json:"id"`
	Name  text.Text   `json:"name"`
	Words []text.Text `json:"words"`
}

//go:embed words.json
var wordsJSON []byte

var topics = func() (list []topic) {
	if err := json.Unmarshal(wordsJSON, &list); err != nil {
		panic("wordspy: " + err.Error())
	}
	return list
}()

func Kind() *table.Kind {
	return &table.Kind{
		ID: "wortspion", Engine: "wordspy", Name: text.Key("server.wordspy.name"), Min: 3, Max: 20,
		Text: text.Key("server.wordspy.text"),
		New: func(t *table.Table) table.Game {
			t.SetSpaces(table.Space{ID: table.Hall, Name: text.Key("server.wordspy.table")})
			return &Game{table: t, used: map[text.Text]bool{}}
		},
	}
}

type player struct {
	id       string
	spy, out bool
}

// result is how a vote went. Out is empty after a tie.
type result struct {
	Round int               `json:"round"`
	Votes map[string]string `json:"votes"`
	Out   string            `json:"out,omitempty"`
}

type Game struct {
	table.Base
	table *table.Table
	topic string             // the id picked by the host, or "" for any
	used  map[text.Text]bool // words this room has had

	phase   Phase
	round   int
	theme   text.Text
	word    text.Text
	players []*player // in the order they sit
	first   int       // who starts the round, an index of players
	queue   []*player // who still has to give a hint
	ballot  ballot.Ballot
	results []result
	caught  *player
	options []text.Text
	guess   text.Text
	winner  string
}

// spies is how many there are in a group.
func spies(players int) int {
	switch {
	case players <= 6:
		return 1
	case players <= 12:
		return 2
	default:
		return 3
	}
}

// CommState makes free time of the hints, so that chats and talks that the
// hosts allow only then stop for the vote and for the guess of a spy.
func (g *Game) CommState() table.CommState {
	return table.CommState{Day: true, Free: g.phase == Hints}
}

func (g *Game) Start() error {
	g.pickWord()
	g.round, g.results, g.caught, g.guess, g.winner = 0, nil, nil, text.Text{}, ""
	g.players = nil
	for _, p := range g.table.Players() {
		g.players = append(g.players, &player{id: p.ID})
	}
	for _, i := range rand.Perm(len(g.players))[:spies(len(g.players))] {
		g.players[i].spy = true
	}
	g.first = rand.IntN(len(g.players))
	g.nextRound()
	return nil
}

func (g *Game) pickWord() {
	list := topics
	if g.topic != "" {
		list = slices.DeleteFunc(slices.Clone(topics), func(t topic) bool { return t.ID != g.topic })
	}
	t := list[rand.IntN(len(list))]
	fresh := slices.DeleteFunc(slices.Clone(t.Words), func(w text.Text) bool { return g.used[w] })
	if len(fresh) == 0 {
		for _, w := range t.Words {
			delete(g.used, w)
		}
		fresh = t.Words
	}
	g.theme, g.word = t.Name, fresh[rand.IntN(len(fresh))]
	g.used[g.word] = true

	others := slices.DeleteFunc(slices.Clone(t.Words), func(w text.Text) bool { return w == g.word })
	rand.Shuffle(len(others), func(i, j int) { others[i], others[j] = others[j], others[i] })
	g.options = append(others[:guessOptions-1:guessOptions-1], g.word)
	// The page sorts them again in the language of each person.
	slices.SortFunc(g.options, func(a, b text.Text) int { return strings.Compare(a.En, b.En) })
}

func (g *Game) nextRound() {
	g.round++
	g.phase, g.ballot, g.caught, g.queue = Hints, ballot.Ballot{}, nil, nil
	n := len(g.players)
	for g.players[g.first].out {
		g.first = (g.first + 1) % n
	}
	for i := range n {
		if p := g.players[(g.first+i)%n]; !p.out {
			g.queue = append(g.queue, p)
		}
	}
	g.first = (g.first + 1) % n
}

func (g *Game) player(id string) *player {
	for _, p := range g.players {
		if p.id == id {
			return p
		}
	}
	return nil
}

func (g *Game) Apply(actor *table.Person, raw json.RawMessage) error {
	var c struct {
		Type   string `json:"type"`
		Target string `json:"target"`
		Topic  string `json:"topic"`
		Index  int    `json:"index"`
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return table.ErrCommand
	}
	if c.Type == "setTopic" {
		return g.setTopic(actor, c.Topic)
	}
	if g.table.Stage() != table.Running {
		return table.ErrPhase
	}
	p := g.player(actor.ID)
	switch c.Type {
	case "done":
		if g.phase != Hints || g.queue[0] != p {
			return text.Err("server.wordspy.notYourTurn")
		}
		g.done()
	case "cast":
		return g.cast(p, c.Target)
	case "guess":
		if g.phase != Guess || g.caught != p {
			return text.Err("server.wordspy.noGuessNow")
		}
		if c.Index < 0 || c.Index >= len(g.options) {
			return text.Err("server.wordspy.notAChoice")
		}
		g.takeGuess(g.options[c.Index])
	default:
		return table.ErrCommand
	}
	return nil
}

func (g *Game) setTopic(actor *table.Person, id string) error {
	if !actor.Host {
		return table.ErrHostOnly
	}
	if g.table.Stage() != table.Lobby {
		return table.ErrPhase
	}
	if id != "" && !slices.ContainsFunc(topics, func(t topic) bool { return t.ID == id }) {
		return text.Err("server.wordspy.noTopic")
	}
	g.topic = id
	return nil
}

func (g *Game) done() {
	g.queue = g.queue[1:]
	if len(g.queue) == 0 {
		g.phase = Vote
	}
}

// cast votes for somebody. The votes are counted as soon as everybody has
// one, so people can talk for as long as somebody waits.
func (g *Game) cast(p *player, target string) error {
	if g.phase != Vote {
		return table.ErrPhase
	}
	if p.out {
		return text.Err("server.wordspy.out")
	}
	if target != "" {
		if t := g.player(target); t == nil || t.out || t == p {
			return text.Err("server.wordspy.cannotVoteFor")
		}
	}
	g.ballot.Cast(p.id, target)
	if len(g.missing()) == 0 {
		g.count()
	}
	return nil
}

// missing returns everybody who has not voted yet.
func (g *Game) missing() []string {
	var ids []string
	for _, p := range g.players {
		if !p.out && g.ballot[p.id] == "" {
			ids = append(ids, p.id)
		}
	}
	return ids
}

func (g *Game) count() {
	r := result{Round: g.round, Votes: g.ballot, Out: g.ballot.Winner()}
	g.results = append(g.results, r)
	p := g.player(r.Out)
	if p == nil {
		g.nextRound()
		return
	}
	if p.spy {
		g.phase, g.caught = Guess, p
		return
	}
	p.out = true
	g.goOn()
}

func (g *Game) takeGuess(word text.Text) {
	g.guess = word
	g.caught.out = true
	if word == g.word {
		g.end(SpiesWin)
		return
	}
	// A spy who is caught later does not choose from words already ruled out.
	g.options = slices.DeleteFunc(g.options, func(w text.Text) bool { return w == word })
	g.goOn()
}

// goOn starts another round unless one side has won.
func (g *Game) goOn() {
	spies, others := 0, 0
	for _, p := range g.players {
		switch {
		case p.out:
		case p.spy:
			spies++
		default:
			others++
		}
	}
	switch {
	case spies == 0:
		g.end(GroupWins)
	case spies >= others:
		g.end(SpiesWin)
	default:
		g.nextRound()
	}
}

func (g *Game) end(winner string) {
	g.winner, g.phase = winner, ""
	g.table.End()
}

func (g *Game) Waiting() []string {
	switch g.phase {
	case Hints:
		return []string{g.queue[0].id}
	case Vote:
		return g.missing()
	case Guess:
		return []string{g.caught.id}
	}
	return nil
}

func (g *Game) Skip(person *table.Person) error {
	switch g.phase {
	case Hints:
		g.done()
	case Vote:
		var others []string
		for _, p := range g.players {
			if !p.out && p.id != person.ID {
				others = append(others, p.id)
			}
		}
		return g.cast(g.player(person.ID), others[rand.IntN(len(others))])
	case Guess:
		g.takeGuess(g.options[rand.IntN(len(g.options))])
	}
	return nil
}
