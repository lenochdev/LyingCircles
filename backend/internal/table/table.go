// Package table is what all games have in common: the people in a room, who
// hosts it, where they sit and the spaces they talk in. It is a plain state
// machine without I/O or locks, so callers have to serialise access.
package table

import (
	crand "crypto/rand"
	"encoding/base64"
	"encoding/json"
	"errors"
	"math/rand/v2"
	"slices"
	"strings"
	"time"
	"unicode"
	"unicode/utf8"

	"lyingcircles.com/internal/text"
)

type Stage string

const (
	Lobby   Stage = "lobby"
	Running Stage = "running"
	Ended   Stage = "ended"
)

const (
	MaxPeople = 22
	MaxHosts  = 2
	// MaxGallery is how many people can watch without a seat.
	MaxGallery = 20
	// MaxRoom is how many people can be in a room at all, seated, leading and
	// watching together; free seats do not count.
	MaxRoom = 25

	// startSeats is how many seats a new room has for those who join.
	startSeats = 8
	maxNameLen = 24
)

// Error is a rule violation whose text can be shown to the person.
type Error = text.Error

// IsRuleError reports whether err is safe and useful to show to a person.
func IsRuleError(err error) bool {
	var e Error
	return errors.As(err, &e)
}

// RuleText returns what to tell the person about err, if it is a rule error.
func RuleText(err error) (text.Text, bool) {
	var e Error
	if errors.As(err, &e) {
		return e.Text(), true
	}
	return text.Text{}, false
}

var (
	ErrLeaderOnly = text.Err("server.table.leaderOnly")
	ErrHostOnly   = text.Err("server.table.hostOnly")
	ErrPlayerOnly = text.Err("server.table.playerOnly")
	ErrPhase      = text.Err("server.table.notNow")
	ErrPerson     = text.Err("server.table.noPerson")
	ErrRunning    = text.Err("server.table.running")
	ErrFull       = text.Err("server.table.full")
	ErrName       = text.Err("server.table.name").With("max", maxNameLen)
	ErrNameTaken  = text.Err("server.table.nameTaken")
	ErrCommand    = text.Err("server.table.unknownCommand")
	ErrCharacter  = text.Err("server.table.noCharacter")
	ErrGallery    = text.Err("server.table.galleryOnly")
	ErrSpectator  = text.Err("server.table.spectatorSits")
	ErrSawAll     = text.Err("server.table.sawAllSits")
	ErrOwnSeat    = text.Err("server.table.ownSeatOnly")

	errNoSeat = text.Err("server.table.noSeat")
)

// Characters are the pictures people show of themselves when their camera is off
// and at night. They say nothing about the role. The frontend has the same list in
// room/characters.ts, and a picture for each in public/characters.
var Characters = []string{
	"analyst", "deceiver", "detective", "infiltrator", "informant",
	"mastermind", "protector", "saboteur", "trickster", "witness",
}

// Person is somebody in the room. Games identify people by ID.
//
// People who come in watch from the gallery until they sit down. Whoever stands
// up during a game leaves a free seat behind: the person stays in the game with
// their role, and the one who stood up goes on as somebody new in the gallery,
// see Handover. Whoever sits down there later becomes that person.
type Person struct {
	ID, Name string
	// Host is set for those who run the room. In a led game they lead it and
	// know everything. In all others they play along like everybody else.
	Host bool
	// Space is where the person is. Use Put to change it.
	Space string
	// Character is one of Characters, picked at random when the person came.
	Character string
	// Free is set for a seat that waits for somebody to take it over.
	Free bool
	// Spectator is set for somebody in the gallery whom the hosts let see
	// everything. They cannot sit down during a game, and it ends with it.
	Spectator bool
	// Asking is set for somebody in the gallery who wants to see everything.
	Asking bool

	// sawAll is set for whoever has seen everything during the game that
	// runs: they cannot sit down before it is over, even once the hosts
	// have taken it back.
	sawAll bool
	// ownSeat is the seat somebody has left during the game that runs. Until
	// it is over, they may sit down there again, and nowhere else.
	ownSeat string
	// follows is the leader or player whom somebody in the gallery who sees
	// everything goes along with, see settleFollowers.
	follows string
}

// Handover tells that the person who was From is now To.
type Handover struct{ From, To string }

// NewID returns a random id for a person.
func NewID() string {
	b := make([]byte, 9)
	crand.Read(b)
	return base64.RawURLEncoding.EncodeToString(b)
}

type Table struct {
	kinds  []*Kind
	kind   *Kind
	game   Game
	stage  Stage
	people []*Person // in the order they came
	// seats has the same people in the order they sit, and nil for empty seats.
	// Leaders keep theirs for games in which they play along, see around.
	seats []*Person
	// sameView shows the circle to everybody in the same way, which new rooms
	// do. Otherwise it is turned so that people see themselves at the bottom.
	sameView bool
	spaces   []*Space // never empty, people gather in the first one
	frozen   *frozen
	online   func(id string) bool
	// away is since when somebody has had no connection, see Away. Whoever
	// has never had one counts from created.
	away    map[string]time.Time
	created time.Time
	comm    Comm
	chats   map[[2]string][]ChatMessage
	// gallery are the messages of the people in the gallery and the leaders.
	gallery []ChatMessage
	// public are the messages of the players and the leaders to all of them.
	public []ChatMessage
	// whispers are the latest messages between neighbors that everybody sees
	// being written, see Whisper.
	whispers    []Whisper
	talkInvites []TalkInvite
	talks       []*privateTalk
	// talkSerial numbers the spaces of talks, so that each has its own.
	talkSerial int
	// hands are those who ask for the word, in the order they asked, see hands.go.
	hands []string
	// calls counts how often the gong has sounded, called who it asks back.
	calls     int
	called    map[string]bool
	handovers []Handover
	// notes are the tokens each player has set, by player and then by person,
	// and marks the reminders they have put, see notes.go.
	notes map[string]map[string]string
	marks map[string]map[string][]Mark
}

// New opens a room with its first host and picks the first kind of game.
func New(kinds []*Kind, hostID, hostName string, online func(id string) bool) (*Table, error) {
	name, err := cleanName(hostName)
	if err != nil {
		return nil, err
	}
	p := &Person{ID: hostID, Name: name, Host: true}
	t := &Table{
		kinds: kinds, stage: Lobby, seats: make([]*Person, 1+startSeats), sameView: true, online: online,
		away: map[string]time.Time{}, created: time.Now(),
	}
	p.Character = t.freeCharacter()
	t.people = []*Person{p}
	t.seats[0] = p
	if err := t.pick(kinds[0].ID); err != nil {
		return t, err
	}
	t.settleSeats()
	return t, nil
}

// freeCharacter picks a character nobody in the room has, or any once all are taken.
func (t *Table) freeCharacter() string {
	free := slices.DeleteFunc(slices.Clone(Characters), func(c string) bool {
		return slices.ContainsFunc(t.people, func(p *Person) bool { return p.Character == c })
	})
	if len(free) == 0 {
		free = Characters
	}
	return free[rand.IntN(len(free))]
}

func (t *Table) setCharacter(p *Person, character string) error {
	if !slices.Contains(Characters, character) {
		return ErrCharacter
	}
	p.Character = character
	return nil
}

// rename gives somebody another name, at any time, as long as nobody else in
// the room is called so.
func (t *Table) rename(p *Person, name string) error {
	name, err := cleanName(name)
	if err != nil {
		return err
	}
	for _, o := range t.people {
		if o != p && strings.EqualFold(o.Name, name) {
			return ErrNameTaken
		}
	}
	p.Name = name
	return nil
}

func sanitize(s string, allowNewline bool) (string, bool) {
	if !utf8.ValidString(s) {
		return "", false
	}
	return strings.Map(func(r rune) rune {
		if unicode.Is(unicode.Cf, r) {
			return -1
		}
		if unicode.IsControl(r) && !(allowNewline && r == '\n') {
			return -1
		}
		return r
	}, s), true
}

func cleanName(s string) (string, error) {
	clean, ok := sanitize(s, false)
	if !ok {
		return "", ErrName
	}
	s = strings.Join(strings.Fields(clean), " ")
	if n := utf8.RuneCountInString(s); n < 1 || n > maxNameLen {
		return "", ErrName
	}
	return s, nil
}

func (t *Table) Stage() Stage { return t.stage }

func (t *Table) Game() Game { return t.game }

// Joinable reports whether people from the gallery may join the game now: in
// the lobby, or on a new seat if the running game allows that.
func (t *Table) Joinable() bool {
	return t.stage == Lobby || t.stage == Running && t.game.CanJoin()
}

// Open reports whether there is room for somebody new: in the room, see
// MaxRoom, and in its gallery.
func (t *Table) Open() bool {
	present := 0
	for _, p := range t.people {
		if !p.Free {
			present++
		}
	}
	return present < MaxRoom && len(t.Gallery()) < MaxGallery
}

// Enter lets somebody into the gallery.
func (t *Table) Enter(id, name string) error {
	name, err := cleanName(name)
	if err != nil {
		return err
	}
	if !t.Open() {
		return text.Err("server.table.galleryFull")
	}
	for _, p := range t.people {
		if strings.EqualFold(p.Name, name) {
			return ErrNameTaken
		}
	}
	t.people = append(t.people, &Person{ID: id, Name: name, Space: t.spaces[0].ID, Character: t.freeCharacter()})
	return nil
}

// Join lets somebody in who sits down at once on the first free seat, as in
// tests. During a game that only works if the game allows it.
func (t *Table) Join(id, name string) error {
	if err := t.Enter(id, name); err != nil {
		return err
	}
	p := t.Person(id)
	if err := t.sit(p, -1); err != nil {
		t.people = slices.DeleteFunc(t.people, func(o *Person) bool { return o == p })
		return err
	}
	return nil
}

// RemovePlayer removes a non-host player from the room, even during a running
// game (for example when a traveller leaves). The game is not told, so only a
// game that removes the player itself may call it while it runs, as led does
// with travellers.
func (t *Table) RemovePlayer(id string) error {
	p := t.Person(id)
	if p == nil || p.Host {
		return ErrPerson
	}
	t.people = slices.DeleteFunc(t.people, func(o *Person) bool { return o == p })
	if i := slices.Index(t.seats, p); i >= 0 && t.keepsEmptySeats() {
		// Their seat goes with them, as a traveller's does.
		t.seats = slices.Delete(t.seats, i, i+1)
	} else if i >= 0 {
		t.seats[i] = nil
	}
	if t.frozen != nil {
		t.frozen.seats = slices.DeleteFunc(t.frozen.seats, func(o *Person) bool { return o == p })
	}
	t.cleanupPersonComm(p.ID)
	t.deleteChatsOf(p.ID)
	t.deleteNotesOf(p.ID)
	chamber := ChamberPrefix + p.ID
	for _, o := range t.people {
		if o.Space == chamber {
			t.Put(o, t.spaces[0].ID)
		}
	}
	return nil
}

// Person returns nil if there is no such person.
func (t *Table) Person(id string) *Person { return find(t.people, id) }

// Everybody is in the room, whether they play or not.
func (t *Table) Everybody() []*Person { return slices.Clone(t.people) }

// Players are the people who play, in the order they sit.
func (t *Table) Players() []*Person {
	return slices.DeleteFunc(t.around(t.seats), func(p *Person) bool { return p == nil })
}

// around leaves out the seats of leaders, who do not sit in the circle.
func (t *Table) around(seats []*Person) []*Person {
	return slices.DeleteFunc(slices.Clone(seats), func(p *Person) bool { return p != nil && t.Leads(p) })
}

// Player returns nil if there is no such player.
func (t *Table) Player(id string) *Person { return find(t.Players(), id) }

// Leads reports whether a person leads the game and may know everything.
func (t *Table) Leads(p *Person) bool { return p.Host && t.kind.Led }

// InGallery reports whether somebody watches without a seat. Leaders never do.
func (t *Table) InGallery(p *Person) bool { return !t.Leads(p) && !slices.Contains(t.seats, p) }

// Gallery are the people who watch, in the order they came.
func (t *Table) Gallery() []*Person {
	return slices.DeleteFunc(slices.Clone(t.people), func(p *Person) bool { return !t.InGallery(p) })
}

// SeesAll reports whether somebody may know everything about the game.
func (t *Table) SeesAll(p *Person) bool { return t.Leads(p) || p.Spectator && t.InGallery(p) }

// Listens reports whether somebody may hear and see the first space but not
// send sound or pictures to it, which is how the gallery takes part, visitors
// and spectators alike. Whoever sits down speaks.
func (t *Table) Listens(p *Person) bool { return t.InGallery(p) }

// Lingers is the space whose voice room somebody keeps without being there,
// or empty. Whoever has gone from the first space into a talk, a den or
// another room stays connected to it, sending silence and hearing nothing:
// at night, so that nobody there notices who leaves, not even in the
// browser's developer tools, and always, so that coming back takes no new
// connection, which phones and headsets are slow to make.
func (t *Table) Lingers(p *Person) string {
	hall := t.spaces[0].ID
	if p.Free || p.Space == hall {
		return ""
	}
	return hall
}

// Handovers returns who has become somebody else since the last call.
func (t *Table) Handovers() []Handover {
	h := t.handovers
	t.handovers = nil
	return h
}

func find(people []*Person, id string) *Person {
	for _, p := range people {
		if p.ID == id {
			return p
		}
	}
	return nil
}

// Apply runs a command on behalf of a person. What the table does not know is
// up to the game.
func (t *Table) Apply(actorID string, raw json.RawMessage) error {
	err := t.apply(actorID, raw)
	t.settleSeats()
	t.settleFollowers()
	t.settleInvites()
	return err
}

// TimeUp lets the game go on once its time is up, see Game.Deadline.
func (t *Table) TimeUp() {
	t.game.Expire()
	t.settleFollowers()
	t.settleInvites()
}

func (t *Table) apply(actorID string, raw json.RawMessage) error {
	actor := t.Person(actorID)
	if actor == nil || actor.Free {
		return ErrPerson
	}
	var c struct {
		Type   string `json:"type"`
		Target string `json:"target"`
		Other  string `json:"other"`
		Space  string `json:"space"`
		Game   string `json:"game"`
		Text   string `json:"text"`
		On     bool   `json:"on"`
		Seat   int    `json:"seat"`
		Count  int    `json:"count"`
		Comm   *Comm  `json:"comm"`
		// Character is the new one for setCharacter, and Name for rename.
		Character string `json:"character"`
		Name      string `json:"name"`
		// Role is what a note takes somebody for.
		Role string `json:"role"`
	}
	if err := json.Unmarshal(raw, &c); err != nil {
		return ErrCommand
	}
	var run func() error
	switch c.Type {
	case "setCharacter":
		return t.setCharacter(actor, c.Character)
	case "rename":
		return t.rename(actor, c.Name)
	case "move":
		if t.InGallery(actor) {
			return t.listenIn(actor, c.Space)
		}
		return t.Move(actor, c.Space, t.Leads(actor))
	case "follow":
		return t.follow(actor, c.Target)
	case "sendChat":
		return t.sendChat(actor, c.Target, c.Text)
	case "sendGallery":
		return t.sendGallery(actor, c.Text)
	case "sendPublic":
		return t.sendPublic(actor, c.Text)
	case "sendTalk":
		return t.sendTalk(actor, c.Text)
	case "inviteTalk":
		return t.inviteTalk(actor, c.Target)
	case "acceptTalk":
		return t.acceptTalk(actor, c.Target)
	case "declineTalk":
		return t.declineTalk(actor, c.Target)
	case "leaveTalk":
		return t.leaveTalk(actor)
	case "setComm":
		run = func() error { return t.setComm(c.Comm) }
	case "sit":
		if c.Seat < 0 {
			return errNoSeat
		}
		if c.Target == "" || c.Target == actor.ID {
			return t.sit(actor, c.Seat)
		}
		run = func() error { return t.seat(c.Target, c.Seat) }
	case "stand":
		if c.Target == "" || c.Target == actor.ID {
			return t.stand(actor)
		}
		run = func() error { return t.send(c.Target) }
	case "takeOver":
		return t.takeOver(actor, c.Target)
	case "askToSee":
		return t.askToSee(actor, c.On)
	case "hand":
		return t.hand(actor, c.On)
	case "note":
		return t.note(actor, c.Target, c.Role)
	case "mark":
		return t.mark(actor, c.Target, c.Role, c.Text, c.On)
	case "letSee":
		run = func() error { return t.letSee(actor, c.Target, c.On) }
	case "setSeats":
		run = func() error { return t.setSeats(c.Count) }
	case "setSameView":
		run = func() error { t.sameView = c.On; return nil }
	case "pick":
		run = func() error { return t.pick(c.Game) }
	case "kick":
		run = func() error { return t.kick(c.Target) }
	case "removeSeat":
		run = func() error { return t.removeSeat(c.Target) }
	case "claimHost":
		return t.claimHost(actor)
	case "promote":
		run = func() error { return t.promote(c.Target) }
	case "demote":
		run = func() error { return t.demote(c.Target) }
	case "leaveLead":
		run = func() error { return t.leaveLead(actor) }
	case "swapSeats":
		run = func() error { return t.swapSeats(c.Target, c.Other) }
	case "start":
		run = t.start
	case "reset":
		run = t.reset
	case "skip":
		run = func() error { return t.skip(c.Target) }
	default:
		// Only hosts set up games from the gallery, nobody plays from there.
		if (t.InGallery(actor) || actor.Free) && !(actor.Host && t.stage == Lobby) {
			return ErrPlayerOnly
		}
		return t.game.Apply(actor, raw)
	}
	if !actor.Host {
		if t.kind.Led {
			return ErrLeaderOnly
		}
		return ErrHostOnly
	}
	return run()
}

// --- lobby ---

func (t *Table) pick(id string) error {
	if t.stage != Lobby {
		return ErrPhase
	}
	i := slices.IndexFunc(t.kinds, func(k *Kind) bool { return k.ID == id })
	if i < 0 {
		return text.Err("server.table.noGame")
	}
	t.kind = t.kinds[i]
	t.game = t.kind.New(t)
	t.comm = t.game.DefaultComm()
	t.chats = map[[2]string][]ChatMessage{}
	t.ClearNotes()
	t.endForbiddenTalks()
	t.gather(true, false, false, nil)
	for _, p := range t.people {
		if t.InGallery(p) && p.Space != t.spaces[0].ID {
			t.cleanupPersonComm(p.ID)
			t.Put(p, t.spaces[0].ID)
		}
	}
	return nil
}

// kick sends somebody out of the room: anybody in the lobby, and somebody in
// the gallery at any time. During the game a player goes to the gallery first,
// see send, so that their seat stays.
func (t *Table) kick(target string) error {
	p := t.Person(target)
	if p == nil || p.Host || p.Free {
		return ErrPerson
	}
	if t.stage != Lobby && !t.InGallery(p) {
		return text.Err("server.table.galleryFirst").With("name", p.Name)
	}
	t.people = slices.DeleteFunc(t.people, func(o *Person) bool { return o == p })
	if i := slices.Index(t.seats, p); i >= 0 && t.keepsEmptySeats() {
		// The seat stays with its role, under a new id: the old one is theirs.
		t.seats[i] = t.newEmptySeat()
		t.passSeat(p, t.seats[i])
	} else if i >= 0 {
		t.seats[i] = nil
	}
	t.cleanupPersonComm(p.ID)
	t.deleteChatsOf(p.ID)
	return nil
}

// promote makes somebody another host. This only works in the lobby, because a
// leader gets to know every secret of a running game.
func (t *Table) promote(target string) error {
	if t.stage != Lobby {
		return ErrPhase
	}
	p := t.Person(target)
	if p == nil || p.Host || p.Free {
		return ErrPerson
	}
	if t.hosts() >= MaxHosts {
		return text.Err("server.table.tooManyLeaders")
	}
	t.makeHost(p)
	return nil
}

// makeHost lets somebody run the room. In a led game a player leaves the circle
// for it, and the circle keeps as many seats as it had.
func (t *Table) makeHost(p *Person) {
	seats := len(t.around(t.seats))
	p.Host, p.Spectator, p.Asking = true, false, false
	t.resize(seats)
}

// HostAway is how long every host has to be gone before anybody else may take
// over the room, so that it does not stand still without them.
const HostAway = 3 * time.Minute

// Away tells the table since when somebody has had no connection, or with a
// zero time that they have one again.
func (t *Table) Away(id string, since time.Time) {
	if since.IsZero() {
		delete(t.away, id)
	} else {
		t.away[id] = since
	}
}

// HostsGoneAt is when anybody may take over the room because no host has
// been here for HostAway, or zero while a host is here.
func (t *Table) HostsGoneAt() time.Time {
	var since time.Time
	for _, p := range t.people {
		if !p.Host {
			continue
		}
		if t.online(p.ID) {
			return time.Time{}
		}
		at, ok := t.away[p.ID]
		if !ok {
			at = t.created
		}
		if at.After(since) {
			since = at
		}
	}
	if since.IsZero() {
		// Nobody leads, as after the last one stood up: anybody may at once.
		return t.created
	}
	return since.Add(HostAway)
}

// mayClaimHost tells whether somebody may take over the room now. During a
// game with a game master only somebody from the gallery may: a player would
// get to know every secret of the game they play in.
func (t *Table) mayClaimHost(p *Person) error {
	at := t.HostsGoneAt()
	switch {
	case p.Host || p.Free:
		return ErrPerson
	case at.IsZero() || time.Now().Before(at):
		return text.Err("server.table.hostsHere")
	case t.stage == Running && t.kind.Led && !t.InGallery(p):
		return text.Err("server.table.playerCannotLead")
	}
	return nil
}

// claimHost makes somebody a host once the hosts have all been gone for a
// while, see HostAway. Whoever asks first gets it; the hosts who come back
// stay hosts.
func (t *Table) claimHost(p *Person) error {
	if err := t.mayClaimHost(p); err != nil {
		return err
	}
	t.makeHost(p)
	return nil
}

func (t *Table) demote(target string) error {
	if t.stage != Lobby {
		return ErrPhase
	}
	p := t.Person(target)
	if p == nil || !p.Host {
		return ErrPerson
	}
	if t.hosts() == 1 {
		return text.Err("server.table.needLeader")
	}
	seats := len(t.around(t.seats))
	p.Host = false
	t.resize(seats)
	if t.InGallery(p) {
		t.cleanupPersonComm(p.ID)
		t.Put(p, t.spaces[0].ID)
	} else if !t.Leads(p) && !t.meets(p.Space) {
		t.Put(p, t.spaces[0].ID)
	}
	t.game.Demoted()
	return nil
}

// leaveLead lets a host stand up from their chair, also the last one: then
// nobody leads until somebody takes it, see mayClaimHost. In a game with a
// game master they go to the gallery; during the game they see everything
// there, but may not sit down any more, since they know every secret.
func (t *Table) leaveLead(p *Person) error {
	if !p.Host {
		return ErrPerson
	}
	if !t.kind.Led {
		p.Host = false
		return nil // they play in the circle like everybody else
	}
	// Not back to a seat they kept from before they led.
	t.seats = slices.DeleteFunc(t.seats, func(o *Person) bool { return o == p })
	if t.frozen != nil {
		t.frozen.seats = slices.DeleteFunc(t.frozen.seats, func(o *Person) bool { return o == p })
	}
	p.Host = false
	if t.stage == Running {
		p.Spectator, p.sawAll = true, true
	}
	t.cleanupPersonComm(p.ID)
	t.Put(p, t.spaces[0].ID)
	if t.stage == Lobby {
		t.game.Demoted()
	}
	return nil
}

func (t *Table) hosts() int {
	n := 0
	for _, p := range t.people {
		if p.Host {
			n++
		}
	}
	return n
}

// setSeats changes how many people can sit in the circle: in the lobby, and
// during games whose empty seats belong to them, see keepsEmptySeats. Only
// empty and free seats go.
func (t *Table) setSeats(n int) error {
	if t.stage != Lobby && (t.stage != Running || !t.keepsEmptySeats()) {
		return ErrPhase
	}
	if n < t.occupied() {
		return text.Err("server.table.tooFewSeats")
	}
	if t.stage == Running && n < len(t.around(t.seats)) {
		// What is left of a seat in the game goes with it, as a traveller does.
		return text.Err("server.table.seatsStay")
	}
	reserved := 0
	if t.kind.Led {
		reserved = t.hosts()
	}
	if most := MaxPeople - reserved; n > most {
		return text.Err("server.table.tooManySeats").With("most", most)
	}
	t.resize(n)
	return nil
}

// resize gets as close as it can to n seats in the circle. New ones come last,
// and nobody has to stand up.
func (t *Table) resize(n int) {
	keep := t.keepsEmptySeats()
	for len(t.around(t.seats)) < n && len(t.seats) < MaxPeople {
		var p *Person
		if keep {
			p = t.newEmptySeat()
			if t.frozen != nil {
				t.frozen.seats = append(t.frozen.seats, p)
			}
		}
		t.seats = append(t.seats, p)
		if p != nil && t.stage == Running {
			// A seat added during the game is one for a traveller.
			t.game.Joined(p)
		}
	}
	for i := len(t.seats) - 1; i >= 0 && len(t.around(t.seats)) > n; i-- {
		if p := t.seats[i]; p == nil || keep && p.Free {
			t.seats = slices.Delete(t.seats, i, i+1)
			if p != nil {
				t.dropPerson(p)
			}
		}
	}
}

// seat lets a host move somebody to an empty seat in the lobby.
func (t *Table) seat(target string, seat int) error {
	p := t.Person(target)
	if p == nil {
		return ErrPerson
	}
	if t.stage != Lobby {
		return ErrPhase
	}
	return t.sit(p, seat)
}

// sit moves somebody to an empty seat, counted like View.Seats, or to the first
// one if seat is negative. Players change their seat in the lobby, and people
// from the gallery sit down. During a game they get a new seat if the game
// lets people join; free seats are taken over instead, see takeOver.
func (t *Table) sit(p *Person, seat int) error {
	if t.Leads(p) {
		return text.Err("server.table.leadersStand")
	}
	switch t.stage {
	case Lobby:
		return t.sitInLobby(p, seat)
	case Running:
	default:
		return ErrPhase
	}
	if !t.InGallery(p) {
		return ErrGallery
	}
	if err := t.mayTakeSeat(p, ""); err != nil {
		return err
	}
	if !t.game.CanJoin() {
		return ErrRunning
	}
	var i int
	if len(t.seats) < MaxPeople {
		t.seats = append(t.seats, nil)
		i = len(t.seats) - 1
	} else if hole := slices.Index(t.seats, nil); hole >= 0 {
		t.seats = slices.Delete(t.seats, hole, hole+1)
		t.seats = append(t.seats, nil)
		i = len(t.seats) - 1
	} else {
		return ErrFull
	}
	t.seats[i], p.Asking = p, false
	if t.frozen != nil {
		t.frozen.seats = append(t.frozen.seats, p)
	}
	t.game.Joined(p)
	return nil
}

func (t *Table) sitInLobby(p *Person, seat int) error {
	empty := -1
	for i, o := range t.seats {
		if o != nil && t.Leads(o) {
			continue
		}
		free := o == nil || o.Free
		if seat < 0 && free || seat == 0 {
			if !free {
				return text.Err("server.table.seatTaken")
			}
			empty = i
			break
		}
		seat--
	}
	if empty < 0 {
		if seat < 0 {
			return ErrFull
		}
		return errNoSeat
	}
	if o := t.seats[empty]; o != nil {
		return t.takeOverInLobby(p, o)
	}
	if i := slices.Index(t.seats, p); i >= 0 {
		t.seats[i] = nil
	} else {
		// There is nothing to see in the lobby, so nobody has to forget anything.
		p.Spectator, p.Asking = false, false
	}
	t.seats[empty] = p
	return nil
}

// stand takes somebody from the circle to the gallery. During a game the seat
// stays in the game until somebody takes it over, and the one who stood up
// goes on as somebody new.
func (t *Table) stand(p *Person) error {
	if t.Leads(p) {
		return text.Err("server.table.leadersStand")
	}
	i := slices.Index(t.seats, p)
	if i < 0 || p.Free {
		return ErrPerson
	}
	lobby := t.stage == Lobby
	switch {
	case lobby && !t.keepsEmptySeats():
		t.seats[i] = nil
		t.cleanupPersonComm(p.ID)
		t.Put(p, t.spaces[0].ID)
		return nil
	case lobby, t.stage == Running:
	default:
		return ErrPhase
	}
	watcher := &Person{ID: NewID(), Name: p.Name, Host: p.Host, Space: t.spaces[0].ID, Character: p.Character}
	if !lobby {
		watcher.ownSeat = p.ID
	}
	t.cleanupPersonComm(p.ID)
	t.rekey(p.ID, watcher.ID)
	p.Free, p.Host = true, false
	if lobby {
		// In the lobby the seat is simply empty again, with whatever role it got.
		p.Name, p.Character = "", ""
	}
	t.people = append(t.people, watcher)
	t.handovers = append(t.handovers, Handover{From: p.ID, To: watcher.ID})
	return nil
}

// send lets a host send somebody to the gallery: in the lobby, and during
// games whose seats belong to them, such as somebody who has long been away.
// Then the seat stays free with what belongs to it, for them to come back to
// or for somebody else to take over, see stand.
func (t *Table) send(target string) error {
	p := t.Person(target)
	if p == nil {
		return ErrPerson
	}
	if t.stage != Lobby && (t.stage != Running || !t.keepsEmptySeats()) {
		return ErrPhase
	}
	return t.stand(p)
}

// takeOver lets somebody from the gallery sit down on a free seat and play on
// with everything that belongs to it.
func (t *Table) takeOver(p *Person, target string) error {
	seat := t.Person(target)
	if seat == nil || !seat.Free || !slices.Contains(t.seats, seat) {
		return text.Err("server.table.seatTaken")
	}
	if t.stage == Lobby && t.keepsEmptySeats() {
		return t.takeOverInLobby(p, seat)
	}
	if t.stage != Running {
		return ErrPhase
	}
	if !t.InGallery(p) {
		return ErrGallery
	}
	if err := t.mayTakeSeat(p, seat.ID); err != nil {
		return err
	}
	t.takeSeat(p, seat)
	return nil
}

// mayTakeSeat tells whether somebody from the gallery may sit down during the
// game, on the free seat of the person seat, or on a new one if seat is empty.
// Whoever has seen everything waits for the next game, and whoever has stood
// up may only come back to their own seat: neither must bring what they know
// to another one.
func (t *Table) mayTakeSeat(p *Person, seat string) error {
	switch {
	case p.Spectator:
		return ErrSpectator
	case p.sawAll:
		return ErrSawAll
	case p.ownSeat != "" && p.ownSeat != seat:
		return ErrOwnSeat
	}
	return nil
}

// endRound forgets who has seen everything and who has left which seat, once
// a game is over: the next one starts afresh.
func (t *Table) endRound() {
	for _, p := range t.people {
		p.Spectator, p.Asking, p.sawAll, p.ownSeat = false, false, false, ""
	}
}

// takeOverInLobby sits somebody down on a free seat in the lobby. Players
// change places with it; whoever comes from the gallery takes it over with
// what the game keeps for it, see SeatKeeper.
func (t *Table) takeOverInLobby(p, seat *Person) error {
	if t.Leads(p) {
		return text.Err("server.table.leadersStand")
	}
	j := slices.Index(t.seats, seat)
	if i := slices.Index(t.seats, p); i >= 0 {
		t.seats[i], t.seats[j] = seat, p
		return nil
	}
	// There is nothing to see in the lobby, so nobody has to forget anything.
	p.Spectator, p.Asking = false, false
	t.seats[j] = p
	t.passSeat(seat, p)
	t.dropPerson(seat)
	return nil
}

// askToSee asks the hosts to let somebody in the gallery see everything, or
// takes that back.
func (t *Table) askToSee(p *Person, on bool) error {
	if !t.InGallery(p) {
		return ErrGallery
	}
	p.Asking = on && !p.Spectator
	return nil
}

// letSee lets somebody in the gallery see everything, or no longer.
func (t *Table) letSee(actor *Person, target string, on bool) error {
	p := t.Person(target)
	if p == nil || !t.InGallery(p) {
		return ErrPerson
	}
	if on && t.stage == Running && !t.kind.Led && actor == p {
		return ErrPhase
	}
	p.Spectator, p.Asking = on, false
	if on && t.stage == Running {
		p.sawAll = true
	}
	return nil
}

// clearFree empties the seats nobody has taken over, once there is no game.
func (t *Table) clearFree() {
	for i, p := range t.seats {
		if p != nil && p.Free {
			// Where the game keeps empty seats, settleSeats sets a new one.
			t.seats[i] = nil
			t.dropPerson(p)
		}
	}
}

// swapSeats is also possible during a led game, where some roles need it.
func (t *Table) swapSeats(a, b string) error {
	if t.stage == Ended || t.stage != Lobby && !t.kind.Led {
		return ErrPhase
	}
	p, q := t.Player(a), t.Player(b)
	if p == nil || q == nil {
		return ErrPerson
	}
	i, j := slices.Index(t.seats, p), slices.Index(t.seats, q)
	t.seats[i], t.seats[j] = q, p
	return nil
}

func (t *Table) start() error {
	if t.stage != Lobby {
		return ErrPhase
	}
	// A leader can make a game work with other numbers, the server can not.
	if n := len(t.Players()); !t.kind.Led && (n < t.kind.Min || n > t.kind.Max) {
		return text.Err("server.table.wrongCount").With("min", t.kind.Min).With("max", t.kind.Max).With("count", n)
	}
	before := make(map[string]string, len(t.people))
	for _, p := range t.people {
		before[p.ID] = p.Space
	}
	if err := t.game.Start(); err != nil {
		return err
	}
	t.chats = map[[2]string][]ChatMessage{}
	t.clearNotes()
	t.clearHands()
	t.stage = Running
	for _, p := range t.Gallery() {
		if p.Spectator {
			p.sawAll = true
		}
	}
	// Talks the game allows go on; the gong asks those still in them to come.
	// Where the game has just put everybody stays as it is.
	t.endForbiddenTalks()
	unmoved := make(map[string]bool, len(t.people))
	for _, p := range t.people {
		if p.Space == before[p.ID] {
			unmoved[p.ID] = true
		}
	}
	t.gather(false, true, false, unmoved)
	return nil
}

// End is called by the game when it is over. Everybody meets to talk about it.
func (t *Table) End() {
	t.stage, t.frozen = Ended, nil
	t.endRound()
	t.Gather()
}

// reset returns everybody to the lobby. Hosts can also give up a running game;
// a leader ends it instead, which names a winner.
func (t *Table) reset() error {
	if t.stage == Lobby || t.stage == Running && t.kind.Led {
		return ErrPhase
	}
	t.stage, t.frozen = Lobby, nil
	t.endRound()
	t.clearNotes()
	t.clearHands()
	t.clearFree()
	t.chats = map[[2]string][]ChatMessage{}
	t.game.Reset()
	t.Gather()
	return nil
}

// skip keeps a game going that waits for somebody who has gone.
func (t *Table) skip(target string) error {
	p := t.Player(target)
	if p == nil {
		return ErrPerson
	}
	if t.stage != Running {
		return ErrPhase
	}
	if t.online(p.ID) {
		return text.Err("server.table.connected")
	}
	if !slices.Contains(t.game.Waiting(), p.ID) {
		return text.Err("server.table.notAwaited")
	}
	return t.game.Skip(p)
}
