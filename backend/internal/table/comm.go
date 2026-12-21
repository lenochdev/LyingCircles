package table

import (
	"cmp"
	"slices"
	"strconv"
	"strings"
	"time"
	"unicode/utf8"

	"lyingcircles.com/internal/text"
)

// TalkPrefix identifies the spaces of private talks.
const TalkPrefix = "talk-"

const (
	maxChatMessageLen = 1000
	maxChatMessages   = 200
	// maxChatBytes is how much text a chat keeps, and maxAllChatBytes how
	// much the chats between any two people keep all together. The oldest
	// messages go first, as they would disappear first anyway, see MessageLife.
	maxChatBytes    = 64 << 10
	maxAllChatBytes = 1 << 20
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

// TalkMode controls how private voice talks begin.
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
		return text.Err("server.table.badPlayerChat")
	}
	if !c.PlayerChatWhen.Valid() {
		return text.Err("server.table.badPlayerChatTime")
	}
	if !c.LeaderChatWhen.Valid() {
		return text.Err("server.table.badLeaderChatTime")
	}
	if !c.PrivateTalk.Valid() {
		return text.Err("server.table.badTalks")
	}
	if !c.PrivateTalkWhen.Valid() {
		return text.Err("server.table.badTalksTime")
	}
	return nil
}

// CommState tells the table what the current game phase permits, independent
// of the configurable Comm policy.
type CommState struct {
	Day  bool
	Free bool
	// NoTalks keeps anybody from beginning or joining a private talk, the
	// game masters too, such as during a nomination. Talks going on stay.
	NoTalks bool
}

// Allowed tells what of Comm a player can do right now.
type Allowed struct {
	PlayerChat  bool `json:"playerChat"`
	LeaderChat  bool `json:"leaderChat"`
	PrivateTalk bool `json:"privateTalk"`
	// PublicChat is whether players write to everybody at the table now, see
	// sendPublic.
	PublicChat bool `json:"publicChat"`
}

// WhisperLife is how long everybody hears of a message between neighbors, see
// Whisper.
const WhisperLife = 15 * time.Second

// Whisper tells everybody that a player wrote to somebody next to them, as
// others would see somebody whisper at a table: who to whom and how long it
// was, never what.
type Whisper struct {
	From string `json:"from"`
	To   string `json:"to"`
	// Length is how many characters it had.
	Length int   `json:"length"`
	At     int64 `json:"at"`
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
	// readers of a message in a talk were inside when it was written.
	readers []string
}

// ChatThread is the private message history between two people.
type ChatThread struct {
	Peers    [2]string     `json:"peers"`
	Messages []ChatMessage `json:"messages"`
}

// TalkInvite is a pending invitation to talk: into the talk the inviter is in,
// or else into a new one with the two of them. It stands as long as the
// inviter stays where they asked from, see inviteHolds.
type TalkInvite struct {
	From string `json:"from"`
	To   string `json:"to"`
	// talk is the space of the talk the invitation is for, or empty for a new
	// one.
	talk string
}

// TalkInviteView is an invitation as those in it see it.
type TalkInviteView struct {
	From string `json:"from"`
	To   string `json:"to"`
	// With are the others in the talk of the inviter, if there is one.
	With []string `json:"with,omitempty"`
}

// TalkView describes a private voice talk.
type TalkView struct {
	Space string `json:"space"`
	// Peers are the people in the talk and those it waits for.
	Peers []string `json:"peers"`
}

// privateTalk is a voice room of its own for two or more people. Some of them
// may not have come in yet: those it waits for.
type privateTalk struct {
	space string
	peers []string
	// messages are written in the talk, each for those inside it at the
	// time, like what is said there. They end with the talk.
	messages []ChatMessage
}

func (tk *privateTalk) has(id string) bool { return slices.Contains(tk.peers, id) }

func canonicalPeers(a, b string) [2]string {
	if a > b {
		a, b = b, a
	}
	return [2]string{a, b}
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
	t.endForbiddenTalks()
}

// endForbiddenTalks ends the talks and invitations that the rules do not
// allow any longer. The others go on.
func (t *Table) endForbiddenTalks() {
	for _, tk := range slices.Clone(t.talks) {
		if t.talkAllowed(tk.peers) != nil {
			t.endTalk(tk)
		}
	}
	t.talkInvites = slices.DeleteFunc(t.talkInvites, func(inv TalkInvite) bool {
		return t.talkAllowed([]string{inv.From, inv.To}) != nil
	})
}

func (t *Table) setComm(c *Comm) error {
	if !t.game.AllowComm() {
		return ErrPhase
	}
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
		PrivateTalk: t.comm.PrivateTalk != TalkOff && t.allowedWhen(t.comm.PrivateTalkWhen) && !t.talksHeld(),
		PublicChat:  t.allowedWhen(WhenDay),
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

// visibleSeats returns the seats of the circle in the publicly visible order,
// as frozen during the night so that secret swaps do not leak. Empty seats are
// nil and only part of it in the lobby, as in the view.
func (t *Table) visibleSeats() []*Person {
	seats := t.seats
	if t.frozen != nil {
		seats = t.frozen.seats
	}
	seats = t.around(seats)
	if t.stage != Lobby {
		seats = slices.DeleteFunc(seats, func(p *Person) bool { return p == nil })
	}
	return seats
}

// Neighbors returns the IDs of the people who sit right beside id in the
// circle, to write to. Empty and free seats are places as well: whoever sits
// beside one has nobody to write to on that side.
func (t *Table) Neighbors(id string) []string {
	seats := t.visibleSeats()
	n := len(seats)
	idx := slices.IndexFunc(seats, func(p *Person) bool { return p != nil && p.ID == id })
	if idx < 0 {
		return nil
	}
	var ids []string
	for _, step := range []int{-1, 1} {
		p := seats[(idx+step+n)%n]
		if p != nil && !p.Free && p.ID != id && !slices.Contains(ids, p.ID) {
			ids = append(ids, p.ID)
		}
	}
	return ids
}

// InPrivateTalk reports whether id is inside a private talk right now.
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
		if !tk.has(id) {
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

// talkSpace is the space of the talk somebody is in, or empty.
func (t *Table) talkSpace(id string) string {
	if t.InPrivateTalk(id) {
		return t.Person(id).Space
	}
	return ""
}

// inviteHolds tells whether an invitation still stands: whoever asked is still
// in the talk they asked into, or still in none. Otherwise the invitation
// would bring somebody into a talk it was not meant for.
func (t *Table) inviteHolds(inv TalkInvite) bool { return t.talkSpace(inv.From) == inv.talk }

// settleInvites drops the invitations that no longer stand.
func (t *Table) settleInvites() {
	t.talkInvites = slices.DeleteFunc(t.talkInvites, func(inv TalkInvite) bool { return !t.inviteHolds(inv) })
}

// invitation returns where the invitation from one person to another is, or -1.
func (t *Table) invitation(from, to string) int {
	return slices.IndexFunc(t.talkInvites, func(inv TalkInvite) bool { return inv.From == from && inv.To == to })
}

func (t *Table) talkBySpace(space string) *privateTalk {
	for _, tk := range t.talks {
		if tk.space == space {
			return tk
		}
	}
	return nil
}

// seesTalk reports whether somebody may know who is in a talk. Whoever it
// waits for only learns that once they come, see ViewFor.
func (t *Table) seesTalk(viewer *Person, tk *privateTalk) bool {
	if t.SeesAll(viewer) || tk.has(viewer.ID) && viewer.Space == tk.space {
		return true
	}
	if t.stage != Running {
		return t.comm.ShowTalks
	}
	// At night, whoever may see what goes on sees the talks too.
	if !t.comm.ShowTalks && t.game.CommState().Day {
		return false
	}
	if len(tk.peers) == 0 {
		return false
	}
	for _, id := range tk.peers {
		p := t.Person(id)
		if p == nil || !t.game.Sees(viewer, p) {
			return false
		}
	}
	return true
}

// cleanMessage returns the text of a message or why it cannot be sent.
func cleanMessage(body string) (string, error) {
	clean, ok := sanitize(body, true)
	if !ok {
		return "", text.Err("server.table.messageLength").With("max", maxChatMessageLen)
	}
	body = strings.TrimSpace(clean)
	if body == "" || utf8.RuneCountInString(body) > maxChatMessageLen {
		return "", text.Err("server.table.messageLength").With("max", maxChatMessageLen)
	}
	return body, nil
}

func (t *Table) sendChat(actor *Person, targetID, body string) error {
	target := t.Person(targetID)
	if target == nil || target.ID == actor.ID || target.Free {
		return ErrPerson
	}
	body, err := cleanMessage(body)
	if err != nil {
		return err
	}

	actorLeads := t.Leads(actor)
	targetLeads := t.Leads(target)

	switch {
	case t.InGallery(actor) || t.InGallery(target):
		// The gallery can always reach the hosts, but nobody else in the circle.
		if !actor.Host && !target.Host {
			return text.Err("server.table.galleryWritesHosts")
		}
	case actorLeads && targetLeads:
		// Co-leaders can always communicate with each other.
	case actorLeads || targetLeads:
		// Player <-> leader message.
		if !actorLeads && !t.allowedWhen(t.comm.LeaderChatWhen) {
			return text.Err("server.table.leaderChatClosed")
		}
	default:
		// Player <-> player message.
		if t.comm.PlayerChat == ChatNone {
			return text.Err("server.table.playerChatOff")
		}
		if !t.allowedWhen(t.comm.PlayerChatWhen) {
			return text.Err("server.table.playerChatClosed")
		}
		if t.comm.BlockChatInTalk {
			if t.InPrivateTalk(actor.ID) {
				return text.Err("server.table.noWritingInTalk")
			}
			if t.InPrivateTalk(target.ID) {
				return text.Err("server.table.peerTalking")
			}
		}
		if t.comm.PlayerChat == ChatNeighbors && !slices.Contains(t.Neighbors(actor.ID), target.ID) {
			return text.Err("server.table.neighborsOnly")
		}
	}

	now := time.Now()
	if !actorLeads && !targetLeads && !t.InGallery(actor) && !t.InGallery(target) &&
		slices.Contains(t.Neighbors(actor.ID), target.ID) {
		t.whisper(actor.ID, target.ID, utf8.RuneCountInString(body), now)
	}
	pair := canonicalPeers(actor.ID, target.ID)
	if t.chats == nil {
		t.chats = map[[2]string][]ChatMessage{}
	}
	t.chats[pair] = trimChat(append(t.chats[pair], ChatMessage{
		From: actor.ID,
		To:   target.ID,
		Text: body,
		At:   now.UnixMilli(),

		private: !t.comm.LeaderSeesChat,
	}))
	t.trimChats()
	return nil
}

// whisper lets everybody see that a player wrote to a neighbor, for
// WhisperLife.
func (t *Table) whisper(from, to string, length int, now time.Time) {
	t.whispers = append(t.recentWhispers(now), Whisper{From: from, To: to, Length: length, At: now.UnixMilli()})
}

// recentWhispers are the whispers of the last WhisperLife, in a new slice.
func (t *Table) recentWhispers(now time.Time) []Whisper {
	since := now.Add(-WhisperLife).UnixMilli()
	var out []Whisper
	for _, w := range t.whispers {
		if w.At > since {
			out = append(out, w)
		}
	}
	return out
}

// trimChat drops the oldest messages of a chat until it keeps no more than
// maxChatMessages with maxChatBytes of text.
func trimChat(messages []ChatMessage) []ChatMessage {
	size := 0
	for _, m := range messages {
		size += len(m.Text)
	}
	drop := 0
	for len(messages)-drop > maxChatMessages || size > maxChatBytes {
		size -= len(messages[drop].Text)
		drop++
	}
	return slices.Delete(messages, 0, drop)
}

// trimChats drops the oldest messages between any two people while all of
// them together keep more than maxAllChatBytes of text.
func (t *Table) trimChats() {
	size := 0
	for _, messages := range t.chats {
		for _, m := range messages {
			size += len(m.Text)
		}
	}
	for size > maxAllChatBytes {
		var oldest [2]string
		found := false
		for pair, messages := range t.chats {
			if len(messages) > 0 && (!found || messages[0].At < t.chats[oldest][0].At) {
				oldest, found = pair, true
			}
		}
		if !found {
			return
		}
		messages := t.chats[oldest]
		size -= len(messages[0].Text)
		if messages = slices.Delete(messages, 0, 1); len(messages) == 0 {
			delete(t.chats, oldest)
		} else {
			t.chats[oldest] = messages
		}
	}
}

// talkAllowed tells whether these people may talk alone now: outside a game
// everybody at the table, with a leader always, also at night, and else as
// the rules of the room say. Who brings players into a talk with a leader,
// mayAsk decides. The gallery only listens.
func (t *Table) talkAllowed(ids []string) error {
	leader := false
	for _, id := range ids {
		p := t.Person(id)
		if p == nil || p.Free {
			return ErrPerson
		}
		if t.InGallery(p) {
			return text.Err("server.table.galleryNoTalks")
		}
		leader = leader || t.Leads(p)
	}
	if t.talksHeld() {
		return text.Err("server.table.talksHeld")
	}
	if t.stage != Running || leader {
		return nil
	}
	return t.playersTalk(ids)
}

// talksHeld tells whether no private talk may begin now, for anybody, see
// CommState.NoTalks.
func (t *Table) talksHeld() bool {
	return t.stage == Running && t.game.CommState().NoTalks
}

// mayAsk tells whether somebody may ask another into a talk. Where the rules
// do not let players talk now, only leaders bring people together, and
// players can only ask a leader.
func (t *Table) mayAsk(from, to *Person) error {
	if t.stage != Running || t.Leads(from) || t.Leads(to) {
		return nil
	}
	return t.playersTalk([]string{from.ID, to.ID})
}

// playersTalk tells whether the rules of the room let these players talk alone
// in a running game.
func (t *Table) playersTalk(ids []string) error {
	if t.comm.PrivateTalk == TalkOff {
		return text.Err("server.table.talksOff")
	}
	if !t.allowedWhen(t.comm.PrivateTalkWhen) {
		return text.Err("server.table.talksNotNow")
	}
	for _, id := range ids {
		if err := t.game.CanEnter(t.Person(id), TalkPrefix); err != nil {
			return err
		}
	}
	return nil
}

// talkMode is how a talk begins: as the rules of the room say, or by
// invitation where the room has no talks but these people may talk anyway.
func (t *Table) talkMode() TalkMode {
	if t.comm.PrivateTalk == TalkOff {
		return TalkByInvite
	}
	return t.comm.PrivateTalk
}

// inviteTalk asks somebody to talk: into the talk the actor is in, or else
// into a new one. Several invitations can be open at a time. Whoever is in a
// talk already is asked all the same; if they accept there, the actor comes
// into their talk, see bringIn.
func (t *Table) inviteTalk(actor *Person, targetID string) error {
	target := t.Person(targetID)
	if target == nil || target.ID == actor.ID || target.Free {
		return ErrPerson
	}
	var own *privateTalk
	if t.InPrivateTalk(actor.ID) {
		own = t.talkOf(actor.ID)
	}
	if own != nil && own.has(target.ID) {
		return nil
	}
	busy := t.InPrivateTalk(target.ID)
	group := []string{actor.ID, target.ID}
	if busy {
		group = append(slices.Clone(t.talkOf(target.ID).peers), actor.ID)
	} else if own != nil {
		group = append(slices.Clone(own.peers), target.ID)
	}
	if err := t.talkAllowed(group); err != nil {
		return err
	}
	if err := t.mayAsk(actor, target); err != nil {
		return err
	}

	// Those in a talk decide themselves when somebody comes in.
	if t.talkMode() == TalkDirect && !busy {
		// The talk waits for the target, who comes with acceptTalk.
		if own != nil {
			t.dropInvitesBetween(target.ID, own.peers)
			own.peers = append(own.peers, target.ID)
			return nil
		}
		return t.openTalk(actor, target, false)
	}

	// If the target has already asked the actor, they agree.
	if i := t.invitation(target.ID, actor.ID); own == nil && i >= 0 && t.inviteHolds(t.talkInvites[i]) {
		return t.acceptTalk(actor, target.ID)
	}
	if i := t.invitation(actor.ID, target.ID); i >= 0 {
		t.talkInvites[i].talk = t.talkSpace(actor.ID)
	} else {
		t.talkInvites = append(t.talkInvites, TalkInvite{From: actor.ID, To: target.ID, talk: t.talkSpace(actor.ID)})
	}
	return nil
}

// acceptTalk goes into a talk that waits for the actor, or takes up an
// invitation: into the talk of the inviter, or into a new one with them.
// Without saying whose, there must be only one of them.
func (t *Table) acceptTalk(actor *Person, fromID string) error {
	if t.InGallery(actor) {
		return text.Err("server.table.galleryNoTalks")
	}
	if t.InPrivateTalk(actor.ID) {
		return t.bringIn(actor, fromID)
	}

	var waiting []*privateTalk
	for _, tk := range t.talks {
		if tk.has(actor.ID) && actor.Space != tk.space && (fromID == "" || tk.has(fromID)) {
			waiting = append(waiting, tk)
		}
	}
	idx, invites := -1, 0
	for i, inv := range t.talkInvites {
		if inv.To == actor.ID && (fromID == "" || inv.From == fromID) && t.inviteHolds(inv) {
			idx = i
			invites++
		}
	}
	if fromID == "" && len(waiting)+invites > 1 {
		return text.Err("server.table.chooseInvitation")
	}

	if len(waiting) > 0 {
		// Rather the talk that the one named is in than one that waits for them, too.
		tk := waiting[0]
		if from := t.Person(fromID); from != nil {
			if i := slices.IndexFunc(waiting, func(w *privateTalk) bool { return w.space == from.Space }); i >= 0 {
				tk = waiting[i]
			}
		}
		if err := t.talkAllowed(tk.peers); err != nil {
			return err
		}
		t.dropInvitesTo(actor.ID)
		t.dropInvitesBetween(actor.ID, tk.peers)
		t.Put(actor, tk.space)
		t.game.Moved(actor)
		return nil
	}

	if idx < 0 {
		return text.Err("server.table.noInvitation")
	}
	from := t.Person(t.talkInvites[idx].From)
	if from == nil {
		t.talkInvites = slices.Delete(t.talkInvites, idx, idx+1)
		return ErrPerson
	}
	// The invitation may be older than the rules of now.
	if err := t.mayAsk(from, actor); err != nil {
		return err
	}
	if t.InPrivateTalk(from.ID) {
		tk := t.talkOf(from.ID)
		if err := t.talkAllowed(append(slices.Clone(tk.peers), actor.ID)); err != nil {
			return err
		}
		t.dropInvitesTo(actor.ID)
		t.dropInvitesBetween(actor.ID, tk.peers)
		tk.peers = append(tk.peers, actor.ID)
		t.Put(actor, tk.space)
		t.game.Moved(actor)
		return nil
	}
	if err := t.talkAllowed([]string{from.ID, actor.ID}); err != nil {
		return err
	}
	return t.openTalk(from, actor, true)
}

// bringIn takes up an invitation while the actor is in a talk: whoever asked
// comes into it, out of a talk of their own, which goes on without them. A
// talk that waits for the actor counts as an invitation from those in it.
func (t *Table) bringIn(actor *Person, fromID string) error {
	if fromID == "" {
		return text.Err("server.table.alreadyInTalk")
	}
	own := t.talkOf(actor.ID)
	from := t.Person(fromID)
	i := t.invitation(fromID, actor.ID)
	asked := i >= 0 && t.inviteHolds(t.talkInvites[i])
	var waiting *privateTalk
	for _, tk := range t.talks {
		if tk != own && tk.has(actor.ID) && from != nil && tk.has(from.ID) && from.Space == tk.space {
			waiting = tk
		}
	}
	if from == nil || !asked && waiting == nil {
		return text.Err("server.table.noInvitation")
	}
	if waiting == nil {
		if err := t.mayAsk(from, actor); err != nil {
			return err
		}
	}
	if err := t.talkAllowed(append(slices.Clone(own.peers), from.ID)); err != nil {
		return err
	}
	t.dropInvitesBetween(from.ID, own.peers)
	t.dropInvitesTo(from.ID)
	if waiting != nil {
		t.leave(waiting, actor.ID)
	}
	if old := t.talkOf(from.ID); old != nil && old != own && from.Space == old.space {
		t.leave(old, from.ID)
	}
	if !own.has(from.ID) {
		own.peers = append(own.peers, from.ID)
	}
	t.Put(from, own.space)
	t.game.Moved(from)
	return nil
}

// openTalk starts a talk of two, which a has asked for. Whoever is in it
// cannot be asked into another one, but invitations from a stay: whoever
// accepts first starts the talk, and the others come along. Those that b has
// made from outside no longer stand, see inviteHolds.
func (t *Table) openTalk(a, b *Person, moveBoth bool) error {
	t.dropInvitesTo(a.ID)
	t.dropInvitesBetween(a.ID, []string{b.ID})
	if moveBoth {
		t.dropInvitesTo(b.ID)
	}
	t.talkSerial++
	tk := &privateTalk{space: TalkPrefix + strconv.Itoa(t.talkSerial), peers: []string{a.ID, b.ID}}
	t.talks = append(t.talks, tk)
	for i, inv := range t.talkInvites {
		if inv.From == a.ID && inv.talk == "" {
			t.talkInvites[i].talk = tk.space
		}
	}
	t.Put(a, tk.space)
	t.game.Moved(a)
	if moveBoth {
		t.Put(b, tk.space)
		t.game.Moved(b)
	}
	return nil
}

func (t *Table) dropInvitesTo(id string) {
	t.talkInvites = slices.DeleteFunc(t.talkInvites, func(inv TalkInvite) bool {
		return inv.To == id
	})
}

func (t *Table) dropInvitesBetween(id string, peers []string) {
	t.talkInvites = slices.DeleteFunc(t.talkInvites, func(inv TalkInvite) bool {
		return inv.From == id && slices.Contains(peers, inv.To) || inv.To == id && slices.Contains(peers, inv.From)
	})
}

func (t *Table) deleteChatsOf(id string) {
	for pair := range t.chats {
		if pair[0] == id || pair[1] == id {
			delete(t.chats, pair)
		}
	}
}

// declineTalk turns down a talk that waits for the actor, takes back one that
// waits for the other person, or withdraws or turns down an invitation.
func (t *Table) declineTalk(actor *Person, otherID string) error {
	removed := false
	for _, tk := range slices.Clone(t.talks) {
		if !tk.has(actor.ID) || otherID != "" && !tk.has(otherID) {
			continue
		}
		if actor.Space != tk.space {
			t.leave(tk, actor.ID)
			removed = true
			continue
		}
		if other := t.Person(otherID); other != nil && other.Space != tk.space {
			t.leave(tk, otherID)
			removed = true
		}
	}
	before := len(t.talkInvites)
	t.talkInvites = slices.DeleteFunc(t.talkInvites, func(inv TalkInvite) bool {
		if otherID == "" {
			return inv.From == actor.ID || inv.To == actor.ID
		}
		return (inv.From == actor.ID && inv.To == otherID) || (inv.From == otherID && inv.To == actor.ID)
	})
	if !removed && len(t.talkInvites) == before {
		return text.Err("server.table.noMatchingInvitation")
	}
	return nil
}

// leaveTalk goes back to the hall from the talk the actor is in, also for
// game masters who have only come along and for the gallery listening in. A talk that waits for the actor is
// turned down with declineTalk instead.
func (t *Table) leaveTalk(actor *Person) error {
	tk := t.talkBySpace(actor.Space)
	if tk == nil {
		return text.Err("server.table.notInTalk")
	}
	// Whoever follows somebody stops there, see follow.
	actor.follows = ""
	if tk.has(actor.ID) {
		t.leave(tk, actor.ID)
		return nil
	}
	t.Put(actor, t.spaces[0].ID)
	if !t.InGallery(actor) {
		t.game.Moved(actor)
	}
	return nil
}

// leave takes somebody out of a talk and back to the hall. A talk goes on as
// long as two people are in it or on their way, and somebody is in it.
func (t *Table) leave(tk *privateTalk, id string) {
	tk.peers = slices.DeleteFunc(tk.peers, func(peer string) bool { return peer == id })
	hall := t.spaces[0].ID
	if p := t.Person(id); p != nil && p.Space == tk.space {
		p.Space = hall
		delete(t.called, p.ID)
	}
	inside := slices.ContainsFunc(tk.peers, func(peer string) bool {
		p := t.Person(peer)
		return p != nil && p.Space == tk.space
	})
	if len(tk.peers) < 2 || !inside {
		t.endTalk(tk)
	}
}

// endTalk closes a talk and returns everybody still inside it to the hall,
// also leaders who came along.
func (t *Table) endTalk(tk *privateTalk) {
	t.talks = slices.DeleteFunc(t.talks, func(x *privateTalk) bool { return x == tk })
	hall := t.spaces[0].ID
	for _, p := range t.people {
		if p.Space == tk.space {
			p.Space = hall
			delete(t.called, p.ID)
		}
	}
}

// cleanupTalkAfterMove takes somebody out of a talk they have walked out of.
func (t *Table) cleanupTalkAfterMove(p *Person, prevSpace string) {
	if !strings.HasPrefix(prevSpace, TalkPrefix) || p.Space == prevSpace {
		return
	}
	if tk := t.talkBySpace(prevSpace); tk != nil && tk.has(p.ID) {
		t.leave(tk, p.ID)
	}
}

func (t *Table) cleanupPersonComm(id string) {
	delete(t.called, id)
	t.lowerHand(id)
	t.talkInvites = slices.DeleteFunc(t.talkInvites, func(inv TalkInvite) bool {
		return inv.From == id || inv.To == id
	})
	for _, tk := range slices.Clone(t.talks) {
		if tk.has(id) {
			t.leave(tk, id)
		}
	}
}

// sendPublic writes to everybody at the table: from the players and the
// leaders to all of them, while the gallery reads along. Players write there
// when they may speak, so not at night in a led game.
func (t *Table) sendPublic(actor *Person, body string) error {
	if t.InGallery(actor) {
		return text.Err("server.table.galleryReadsPublic")
	}
	if !t.Leads(actor) && !t.allowedWhen(WhenDay) {
		return text.Err("server.table.publicChatClosed")
	}
	body, err := cleanMessage(body)
	if err != nil {
		return err
	}
	t.public = trimChat(append(t.public, ChatMessage{From: actor.ID, Text: body, At: time.Now().UnixMilli()}))
	return nil
}

// sendGallery writes to everybody in the gallery and to the leaders.
func (t *Table) sendGallery(actor *Person, body string) error {
	if !t.InGallery(actor) && !t.Leads(actor) {
		return ErrGallery
	}
	body, err := cleanMessage(body)
	if err != nil {
		return err
	}
	t.gallery = trimChat(append(t.gallery, ChatMessage{From: actor.ID, Text: body, At: time.Now().UnixMilli()}))
	return nil
}

// sendTalk writes to everybody in the talk you are in, also to leaders who
// have come along. Whoever comes in later does not read it, as they have not
// heard what was said before either. What goes there stays there, so the
// rules for messages between players do not apply: whoever is inside may
// speak anyway.
func (t *Table) sendTalk(actor *Person, body string) error {
	tk := t.talkBySpace(actor.Space)
	if tk == nil {
		return text.Err("server.table.notInTalk")
	}
	// Whoever listens in from the gallery stays silent, see listenIn.
	if t.InGallery(actor) {
		return text.Err("server.table.galleryQuiet")
	}
	body, err := cleanMessage(body)
	if err != nil {
		return err
	}
	var readers []string
	for _, p := range t.people {
		if p.Space == tk.space {
			readers = append(readers, p.ID)
		}
	}
	tk.messages = trimChat(append(tk.messages, ChatMessage{
		From: actor.ID, Text: body, At: time.Now().UnixMilli(), readers: readers,
	}))
	return nil
}

// rekey gives the messages of one person to another, who is the same human.
func (t *Table) rekey(from, to string) {
	if from == to {
		return
	}
	swap := func(id string) string {
		if id == from {
			return to
		}
		return id
	}
	var matching [][2]string
	for pair := range t.chats {
		if pair[0] == from || pair[1] == from {
			matching = append(matching, pair)
		}
	}
	for _, pair := range matching {
		msgs := t.chats[pair]
		delete(t.chats, pair)
		for i := range msgs {
			msgs[i].From, msgs[i].To = swap(msgs[i].From), swap(msgs[i].To)
		}
		key := canonicalPeers(swap(pair[0]), swap(pair[1]))
		merged := append(t.chats[key], msgs...)
		slices.SortStableFunc(merged, func(a, b ChatMessage) int { return cmp.Compare(a.At, b.At) })
		t.chats[key] = trimChat(merged)
	}
	for i := range t.gallery {
		t.gallery[i].From = swap(t.gallery[i].From)
	}
	for i := range t.public {
		t.public[i].From = swap(t.public[i].From)
	}
	if at, ok := t.away[from]; ok {
		delete(t.away, from)
		t.away[to] = at
	}
	for _, tk := range t.talks {
		for i := range tk.messages {
			m := &tk.messages[i]
			m.From = swap(m.From)
			for j := range m.readers {
				m.readers[j] = swap(m.readers[j])
			}
		}
	}
}
