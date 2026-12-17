package table

import (
	"slices"
	"strings"
	"time"
	"unicode/utf8"
)

// TalkPrefix identifies dynamic 1-on-1 private conversation spaces.
const TalkPrefix = "talk-"

const (
	maxChatMessageLen = 1000
	maxChatMessages   = 200
)

// ChatScope controls who players may send text messages to.
type ChatScope string

const (
	ChatNone      ChatScope = "none"
	ChatNeighbors ChatScope = "neighbors"
	ChatAnyone    ChatScope = "anyone"
)

func (s ChatScope) Valid() bool {
	return s == ChatNone || s == ChatNeighbors || s == ChatAnyone
}

// CommWhen controls during which phase of a running game an action is allowed.
type CommWhen string

const (
	WhenNever  CommWhen = "never"
	WhenAlways CommWhen = "always"
	WhenDay    CommWhen = "day"
	WhenFree   CommWhen = "free"
)

func (w CommWhen) Valid() bool {
	return w == WhenNever || w == WhenAlways || w == WhenDay || w == WhenFree
}

// TalkMode controls how 1-on-1 private voice conversations work.
type TalkMode string

const (
	TalkOff      TalkMode = "off"
	TalkByInvite TalkMode = "invite"
	TalkDirect   TalkMode = "direct"
)

func (m TalkMode) Valid() bool {
	return m == TalkOff || m == TalkByInvite || m == TalkDirect
}

// Comm configures whether, when, and how players may text each other,
// text the leaders, and start 1-on-1 private voice conversations.
type Comm struct {
	PlayerChat      ChatScope `json:"playerChat"`
	PlayerChatWhen  CommWhen  `json:"playerChatWhen"`
	BlockChatInTalk bool      `json:"blockChatInTalk"`
	LeaderSeesChat  bool      `json:"leaderSeesChat"`
	LeaderChatWhen  CommWhen  `json:"leaderChatWhen"`
	PrivateTalk     TalkMode  `json:"privateTalk"`
	PrivateTalkWhen CommWhen  `json:"privateTalkWhen"`
	// ShowTalks tells everybody who talks with whom, not only the leaders.
	ShowTalks bool `json:"showTalks"`
}

// Validate checks that all policy fields contain known values.
func (c Comm) Validate() error {
	if !c.PlayerChat.Valid() {
		return Error("Ungültige Einstellung für Spieler-Chat.")
	}
	if !c.PlayerChatWhen.Valid() {
		return Error("Ungültiger Zeitpunkt für Spieler-Chat.")
	}
	if !c.LeaderChatWhen.Valid() {
		return Error("Ungültiger Zeitpunkt für Spielleitungs-Chat.")
	}
	if !c.PrivateTalk.Valid() {
		return Error("Ungültige Einstellung für Einzelgespräche.")
	}
	if !c.PrivateTalkWhen.Valid() {
		return Error("Ungültiger Zeitpunkt für Einzelgespräche.")
	}
	return nil
}

// CommState tells the table what the current game phase permits, independent
// of the configurable Comm policy.
type CommState struct {
	Day  bool
	Free bool
}

// Allowed tells what of Comm a player can do right now.
type Allowed struct {
	PlayerChat  bool `json:"playerChat"`
	LeaderChat  bool `json:"leaderChat"`
	PrivateTalk bool `json:"privateTalk"`
}

// ChatMessage is one text message between two people.
type ChatMessage struct {
	From string `json:"from"`
	To   string `json:"to"`
	Text string `json:"text"`
	At   int64  `json:"at"`

	// private messages were written while the leaders did not read along. They
	// stay so, even if the leaders turn that on later.
	private bool
}

// ChatThread is the private message history between two people.
type ChatThread struct {
	Peers    [2]string     `json:"peers"`
	Messages []ChatMessage `json:"messages"`
}

// TalkInvite is a pending invitation to start a 1-on-1 voice conversation.
type TalkInvite struct {
	From string `json:"from"`
	To   string `json:"to"`
}

// TalkView describes an active 1-on-1 private voice conversation.
type TalkView struct {
	Space string    `json:"space"`
	Peers [2]string `json:"peers"`
}

type privateTalk struct {
	space string
	peers [2]string
}

func canonicalPeers(a, b string) [2]string {
	if a > b {
		a, b = b, a
	}
	return [2]string{a, b}
}

func talkSpaceID(a, b string) string {
	p := canonicalPeers(a, b)
	return TalkPrefix + p[0] + "-" + p[1]
}

// Comm returns the active communication configuration.
func (t *Table) Comm() Comm { return t.comm }

// SetDefaultComm updates the table's communication settings when the game
// changes its ruleset or rules in the lobby.
func (t *Table) SetDefaultComm(c Comm) {
	if c.Validate() == nil {
		t.useComm(c)
	}
}

func (t *Table) useComm(c Comm) {
	t.comm = c
	if c.PrivateTalk == TalkOff {
		t.endTalks()
	}
}

func (t *Table) setComm(c *Comm) error {
	if t.stage != Lobby && !(t.stage == Running && t.kind.Led) {
		return ErrPhase
	}
	if c == nil {
		return ErrCommand
	}
	if err := c.Validate(); err != nil {
		return err
	}
	t.useComm(*c)
	return nil
}

func (t *Table) allowed() Allowed {
	return Allowed{
		PlayerChat:  t.comm.PlayerChat != ChatNone && t.allowedWhen(t.comm.PlayerChatWhen),
		LeaderChat:  t.CanLeaderChat(),
		PrivateTalk: t.comm.PrivateTalk != TalkOff && t.allowedWhen(t.comm.PrivateTalkWhen),
	}
}

func (t *Table) allowedWhen(when CommWhen) bool {
	switch when {
	case WhenNever, "":
		return false
	case WhenAlways:
		return true
	case WhenDay:
		return t.stage != Running || t.game.CommState().Day
	case WhenFree:
		return t.stage != Running || t.game.CommState().Free
	default:
		return false
	}
}

// CanLeaderChat reports whether players are currently allowed to text leaders.
func (t *Table) CanLeaderChat() bool {
	return t.allowedWhen(t.comm.LeaderChatWhen)
}

// visiblePlayers returns seated players in the publicly visible seat order
// (respecting frozen seats during the night so secret seat swaps are not leaked).
func (t *Table) visiblePlayers() []*Person {
	seats := t.seats
	if t.frozen != nil {
		seats = t.frozen.seats
	}
	return slices.DeleteFunc(t.around(seats), func(p *Person) bool { return p == nil })
}

// Neighbors returns the IDs of the direct seat neighbors of id in the circle.
func (t *Table) Neighbors(id string) []string {
	players := t.visiblePlayers()
	n := len(players)
	if n <= 1 {
		return nil
	}
	idx := slices.IndexFunc(players, func(p *Person) bool { return p.ID == id })
	if idx < 0 {
		return nil
	}
	if n == 2 {
		return []string{players[1-idx].ID}
	}
	left := players[(idx-1+n)%n].ID
	right := players[(idx+1)%n].ID
	return []string{left, right}
}

// InPrivateTalk reports whether id is currently inside an active 1-on-1 talk space.
func (t *Table) InPrivateTalk(id string) bool {
	tk := t.talkOf(id)
	if tk == nil {
		return false
	}
	p := t.Person(id)
	return p != nil && p.Space == tk.space
}

// talkOf returns the talk a person is in, or else the first one in which
// somebody waits for that person.
func (t *Table) talkOf(id string) *privateTalk {
	var waiting *privateTalk
	p := t.Person(id)
	for _, tk := range t.talks {
		if !slices.Contains(tk.peers[:], id) {
			continue
		}
		if p != nil && p.Space == tk.space {
			return tk
		}
		if waiting == nil {
			waiting = tk
		}
	}
	return waiting
}

func (t *Table) talkBySpace(space string) *privateTalk {
	for _, tk := range t.talks {
		if tk.space == space {
			return tk
		}
	}
	return nil
}

// seesTalk reports whether somebody may know who is in a talk.
func (t *Table) seesTalk(viewer *Person, tk *privateTalk) bool {
	if t.Leads(viewer) || slices.Contains(tk.peers[:], viewer.ID) {
		return true
	}
	if !t.comm.ShowTalks {
		return false
	}
	p := t.Person(tk.peers[0])
	return t.stage != Running || p != nil && t.game.Sees(viewer, p)
}

func (t *Table) clearCommState(clearChats bool) {
	t.endTalks()
	if clearChats {
		t.chats = map[[2]string][]ChatMessage{}
	}
}

func (t *Table) sendChat(actor *Person, targetID, text string) error {
	target := t.Person(targetID)
	if target == nil || target.ID == actor.ID {
		return ErrPerson
	}
	text = strings.TrimSpace(text)
	if text == "" || utf8.RuneCountInString(text) > maxChatMessageLen {
		return Error("Nachrichten dürfen 1 bis 1000 Zeichen lang sein.")
	}

	actorLeads := t.Leads(actor)
	targetLeads := t.Leads(target)

	switch {
	case actorLeads && targetLeads:
		// Co-leaders can always communicate with each other.
	case actorLeads || targetLeads:
		// Player <-> leader message.
		if !actorLeads && !t.allowedWhen(t.comm.LeaderChatWhen) {
			return Error("Du kannst der Spielleitung gerade nicht schreiben.")
		}
	default:
		// Player <-> player message.
		if t.comm.PlayerChat == ChatNone {
			return Error("Nachrichten zwischen Mitspielenden sind deaktiviert.")
		}
		if !t.allowedWhen(t.comm.PlayerChatWhen) {
			return Error("Ihr könnt euch gerade nicht schreiben.")
		}
		if t.comm.BlockChatInTalk {
			if t.InPrivateTalk(actor.ID) {
				return Error("Während eines Einzelgesprächs kannst du niemandem schreiben.")
			}
			if t.InPrivateTalk(target.ID) {
				return Error("Diese Person ist gerade in einem Einzelgespräch.")
			}
		}
		if t.comm.PlayerChat == ChatNeighbors && !slices.Contains(t.Neighbors(actor.ID), target.ID) {
			return Error("Du kannst nur deinen direkten Nachbarn schreiben.")
		}
	}

	pair := canonicalPeers(actor.ID, target.ID)
	if t.chats == nil {
		t.chats = map[[2]string][]ChatMessage{}
	}
	msgs := t.chats[pair]
	if len(msgs) >= maxChatMessages {
		msgs = slices.Delete(msgs, 0, 1)
	}
	t.chats[pair] = append(msgs, ChatMessage{
		From: actor.ID,
		To:   target.ID,
		Text: text,
		At:   time.Now().UnixMilli(),

		private: !t.comm.LeaderSeesChat,
	})
	return nil
}

func (t *Table) inviteTalk(actor *Person, targetID string) error {
	target := t.Person(targetID)
	if target == nil || target.ID == actor.ID {
		return ErrPerson
	}
	if t.comm.PrivateTalk == TalkOff {
		return Error("Einzelgespräche sind in diesem Spiel deaktiviert.")
	}
	if !t.allowedWhen(t.comm.PrivateTalkWhen) {
		return Error("Einzelgespräche sind gerade nicht möglich.")
	}
	if t.InPrivateTalk(actor.ID) {
		return Error("Du bist bereits in einem Einzelgespräch.")
	}
	if t.InPrivateTalk(target.ID) {
		return Error("Diese Person ist bereits in einem Einzelgespräch.")
	}

	// Direct mode opens the private space immediately and puts the initiator in it.
	if t.comm.PrivateTalk == TalkDirect {
		return t.openTalk(actor, target, false)
	}

	// If target already invited actor, accept automatically!
	if i := slices.IndexFunc(t.talkInvites, func(inv TalkInvite) bool {
		return inv.From == target.ID && inv.To == actor.ID
	}); i >= 0 {
		return t.openTalk(target, actor, true)
	}

	// Replace any previous outgoing invite from actor.
	t.talkInvites = slices.DeleteFunc(t.talkInvites, func(inv TalkInvite) bool {
		return inv.From == actor.ID
	})
	t.talkInvites = append(t.talkInvites, TalkInvite{From: actor.ID, To: target.ID})
	return nil
}

func (t *Table) acceptTalk(actor *Person, fromID string) error {
	if t.comm.PrivateTalk == TalkOff {
		return Error("Einzelgespräche sind in diesem Spiel deaktiviert.")
	}
	if !t.allowedWhen(t.comm.PrivateTalkWhen) {
		return Error("Einzelgespräche sind gerade nicht möglich.")
	}
	if t.InPrivateTalk(actor.ID) {
		return Error("Du bist bereits in einem Einzelgespräch.")
	}

	// In direct mode, allow joining a talk that the other person already opened for us.
	if t.comm.PrivateTalk == TalkDirect {
		for _, tk := range t.talks {
			other := ""
			if tk.peers[0] == actor.ID {
				other = tk.peers[1]
			} else if tk.peers[1] == actor.ID {
				other = tk.peers[0]
			}
			if other != "" && (fromID == "" || other == fromID) && actor.Space != tk.space {
				t.Put(actor, tk.space)
				t.game.Moved(actor)
				return nil
			}
		}
	}

	idx := -1
	for i, inv := range t.talkInvites {
		if inv.To != actor.ID {
			continue
		}
		if fromID == "" || inv.From == fromID {
			if idx >= 0 && fromID == "" {
				return Error("Bitte wähle aus, welche Einladung du annehmen möchtest.")
			}
			idx = i
		}
	}
	if idx < 0 {
		return Error("Es gibt keine offene Einladung.")
	}
	from := t.Person(t.talkInvites[idx].From)
	if from == nil {
		t.talkInvites = slices.Delete(t.talkInvites, idx, idx+1)
		return ErrPerson
	}
	if t.InPrivateTalk(from.ID) {
		t.talkInvites = slices.Delete(t.talkInvites, idx, idx+1)
		return Error("Diese Person ist bereits in einem Einzelgespräch.")
	}
	return t.openTalk(from, actor, true)
}

func (t *Table) openTalk(a, b *Person, moveBoth bool) error {
	// Drop any pending invites involving either participant.
	t.talkInvites = slices.DeleteFunc(t.talkInvites, func(inv TalkInvite) bool {
		return inv.From == a.ID || inv.To == a.ID || inv.From == b.ID || inv.To == b.ID
	})
	space := talkSpaceID(a.ID, b.ID)
	tk := &privateTalk{space: space, peers: canonicalPeers(a.ID, b.ID)}
	t.talks = append(t.talks, tk)
	t.Put(a, space)
	t.game.Moved(a)
	if moveBoth {
		t.Put(b, space)
		t.game.Moved(b)
	}
	return nil
}

// declineTalk takes an invitation back or turns it down, also that of somebody
// who has already gone ahead.
func (t *Table) declineTalk(actor *Person, otherID string) error {
	if tk := t.talkBySpace(talkSpaceID(actor.ID, otherID)); tk != nil && actor.Space != tk.space {
		t.endTalk(tk)
		return nil
	}
	before := len(t.talkInvites)
	t.talkInvites = slices.DeleteFunc(t.talkInvites, func(inv TalkInvite) bool {
		if otherID == "" {
			return inv.From == actor.ID || inv.To == actor.ID
		}
		return (inv.From == actor.ID && inv.To == otherID) || (inv.From == otherID && inv.To == actor.ID)
	})
	if len(t.talkInvites) == before {
		return Error("Es gibt keine passende Einladung.")
	}
	return nil
}

func (t *Table) leaveTalk(actor *Person) error {
	tk := t.talkOf(actor.ID)
	if tk == nil {
		return Error("Du bist in keinem Einzelgespräch.")
	}
	t.endTalk(tk)
	return nil
}

// endTalk closes a 1-on-1 talk and returns everybody still inside it to the hall,
// also leaders who came along.
func (t *Table) endTalk(tk *privateTalk) {
	t.talks = slices.DeleteFunc(t.talks, func(x *privateTalk) bool { return x == tk })
	hall := t.spaces[0].ID
	for _, p := range t.people {
		if p.Space == tk.space {
			p.Space = hall
		}
	}
	t.unlockEmpty()
}

func (t *Table) endTalks() {
	for _, tk := range slices.Clone(t.talks) {
		t.endTalk(tk)
	}
	t.talkInvites = nil
}

// cleanupTalkAfterMove closes a 1-on-1 talk if one of its participants leaves it.
func (t *Table) cleanupTalkAfterMove(p *Person, prevSpace string) {
	if !strings.HasPrefix(prevSpace, TalkPrefix) || p.Space == prevSpace {
		return
	}
	if tk := t.talkBySpace(prevSpace); tk != nil && (tk.peers[0] == p.ID || tk.peers[1] == p.ID) {
		t.endTalk(tk)
	}
}

func (t *Table) cleanupPersonComm(id string) {
	t.talkInvites = slices.DeleteFunc(t.talkInvites, func(inv TalkInvite) bool {
		return inv.From == id || inv.To == id
	})
	for _, tk := range slices.Clone(t.talks) {
		if slices.Contains(tk.peers[:], id) {
			t.endTalk(tk)
		}
	}
}
