package table

import (
	"slices"
	"strings"
	"time"

	"lyingcircles.com/internal/text"
)

// View is the table as one person may see it.
type View struct {
	You       You          `json:"you"`
	Stage     Stage        `json:"stage"`
	Kind      string       `json:"kind"`
	Comm      Comm         `json:"comm"`
	Allowed   Allowed      `json:"allowed"`
	Neighbors []string     `json:"neighbors,omitempty"`
	Chats     []ChatThread `json:"chats,omitempty"`
	// Gallery are the messages between the gallery and the leaders, for them.
	Gallery []ChatMessage `json:"gallery,omitempty"`
	// Public are the messages of the players and the leaders to all of them,
	// for everybody.
	Public []ChatMessage `json:"public,omitempty"`
	// Whispers are the latest messages between neighbors, without what they
	// said, for everybody.
	Whispers []Whisper `json:"whispers,omitempty"`
	// TalkChat are the messages in the talk you are in.
	TalkChat    []ChatMessage    `json:"talkChat,omitempty"`
	TalkInvites []TalkInviteView `json:"talkInvites,omitempty"`
	Talks       []TalkView       `json:"talks,omitempty"`
	People      []PersonView     `json:"people"`
	// Seats are the ids of the players in the order they sit. In the lobby there
	// are also empty seats, which have an empty id.
	Seats []string `json:"seats"`
	// SameView means that nobody turns the circle to their own seat.
	SameView bool `json:"sameView,omitempty"`
	// Joinable means that people from the gallery can join the game now: in the
	// lobby, or on a new seat while the game is running.
	Joinable bool        `json:"joinable,omitempty"`
	Spaces   []SpaceView `json:"spaces"`
	// Calls counts how often the gong has called people back to the first space.
	Calls int `json:"calls,omitempty"`
	// TalksHeld tells that nobody may begin a private talk now, the game masters
	// neither, see CommState.NoTalks.
	TalksHeld bool `json:"talksHeld,omitempty"`
	// Waiting are the ids of the players the game is waiting for.
	Waiting []string `json:"waiting,omitempty"`
	Game    any      `json:"game"`
}

type You struct {
	ID    string `json:"id"`
	Host  bool   `json:"host"`
	Leads bool   `json:"leads"`
	Space string `json:"space"`
	// Gallery is set while you watch without a seat.
	Gallery bool `json:"gallery,omitempty"`
	// SeesAll is set if you may know everything, as leaders and spectators do.
	SeesAll bool `json:"seesAll,omitempty"`
	// Listens is set if you can hear and see the first space but not send
	// sound or pictures to it.
	Listens bool `json:"listens,omitempty"`
	// Notes are the tokens you have set, by person, see notes.go.
	Notes map[string]string `json:"notes,omitempty"`
	// Marks are the reminders you have put, by person.
	Marks map[string][]Mark `json:"marks,omitempty"`
	// Called is set if you have been asked back to the first space.
	Called bool `json:"called,omitempty"`
	// Linger is the space whose voice room you keep without being there, see
	// Table.Lingers.
	Linger string `json:"linger,omitempty"`
	// SawAll is set if you have seen everything during this game and must
	// wait for the next one to sit down.
	SawAll bool `json:"sawAll,omitempty"`
	// OwnSeat is the seat you have left during this game, the only one you
	// may take again before it is over.
	OwnSeat string `json:"ownSeat,omitempty"`
	// MayLead is set if the hosts have all been gone for a while and you may
	// take over the room, see HostAway.
	MayLead bool `json:"mayLead,omitempty"`
	// Follows is the leader or player whom you go along with from the
	// gallery, see Table.follow.
	Follows string `json:"follows,omitempty"`
}

type PersonView struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Host   bool   `json:"host,omitempty"`
	Online bool   `json:"online"`
	// Space is empty if the viewer must not know where the person is.
	Space string `json:"space,omitempty"`
	// Away is set if the person is in another room or in a talk than the
	// viewer, also a talk the viewer must not know of: that somebody is not
	// there, everybody hears anyway. At night only those who may know where the
	// person is learn it, as whoever does not speak then mutes.
	Away      bool   `json:"away,omitempty"`
	Character string `json:"character,omitempty"`
	// Free seats wait for somebody from the gallery to take them over.
	Free bool `json:"free,omitempty"`
	// Spectators watch from the gallery and see everything.
	Spectator bool `json:"spectator,omitempty"`
	// Asking is set for somebody who wants to see everything, for the hosts
	// and the person.
	Asking bool `json:"asking,omitempty"`
	// Hand is the place of the person among those who ask for the word, from
	// 1, or 0 if their hand is down. Everybody sees it, also at night.
	Hand int `json:"hand,omitempty"`
}

type SpaceView struct {
	ID      string    `json:"id"`
	Name    text.Text `json:"name"`
	Private bool      `json:"private,omitempty"`
	// Hidden spaces can only be entered by being sent there, see Space.
	Hidden bool `json:"hidden,omitempty"`
}

// ViewFor builds the view for a person who must exist. It shares memory with
// the table, so it has to be encoded before anything changes.
func (t *Table) ViewFor(id string) View {
	viewer := t.Person(id)
	leads := t.Leads(viewer)
	sees := t.SeesAll(viewer)
	v := View{
		You: You{
			ID: viewer.ID, Host: viewer.Host, Leads: leads, Space: viewer.Space,
			Gallery: t.InGallery(viewer), SeesAll: sees, Listens: t.Listens(viewer),
			Notes: t.notesOf(viewer.ID), Marks: t.marksOf(viewer.ID), Called: t.called[viewer.ID],
			Linger: t.Lingers(viewer), SawAll: viewer.sawAll, OwnSeat: viewer.ownSeat,
			MayLead: t.mayClaimHost(viewer) == nil, Follows: viewer.follows,
		},
		Calls:     t.calls,
		TalksHeld: t.talksHeld(),
		Stage:     t.stage,
		Kind:      t.kind.ID,
		Comm:      t.comm,
		Allowed:   t.allowed(),
		Neighbors: t.Neighbors(viewer.ID),
		Seats:     []string{},
		SameView:  t.sameView,
		Joinable:  t.Joinable(),
		Game:      t.game.View(viewer),
	}
	// At night nobody sees who is woken, unless they may know where everybody is.
	night := t.stage == Running && !t.game.CommState().Day
	hall := t.spaces[0].ID
	for _, p := range t.people {
		knows := sees || t.stage != Running || t.game.Sees(viewer, p)
		// Who listens in from the gallery is only known to those who see
		// everything. For the others the gallery is always in the first space.
		space := p.Space
		if t.InGallery(p) && !sees && p != viewer {
			space = hall
		}
		pv := PersonView{
			ID: p.ID, Name: p.Name, Host: p.Host, Online: t.online(p.ID), Character: p.Character,
			Free: p.Free, Spectator: p.Spectator && t.InGallery(p), Hand: t.handOf(p.ID),
			Asking: p.Asking && t.InGallery(p) && (viewer.Host || viewer == p),
			Away:   t.apart(space, viewer.Space) && (knows || !night),
		}
		// In the hall at night, who is still there would tell who is not.
		together := space == viewer.Space && (!night || space != hall)
		if knows || together || p == viewer {
			// The space of a talk tells who is in it, also if a leader has come along.
			if tk := t.talkBySpace(space); tk == nil || t.seesTalk(viewer, tk) {
				pv.Space = space
			}
		}
		v.People = append(v.People, pv)
	}
	if t.stage == Running {
		v.Waiting = t.game.Waiting()
	}
	past := t.frozen
	if sees {
		past = nil
	}
	seats := t.seats
	if past != nil {
		seats = past.seats
	}
	for _, p := range t.around(seats) {
		if p != nil {
			v.Seats = append(v.Seats, p.ID)
		} else if t.stage == Lobby {
			v.Seats = append(v.Seats, "")
		}
	}
	for _, s := range t.spaces {
		if s.Hidden && !sees && viewer.Space != s.ID {
			continue
		}
		v.Spaces = append(v.Spaces, SpaceView{ID: s.ID, Name: s.Name, Hidden: s.Hidden})
	}

	// Visible private talks and their spaces.
	for _, tk := range t.talks {
		if !t.seesTalk(viewer, tk) {
			continue
		}
		v.Talks = append(v.Talks, TalkView{Space: tk.space, Peers: slices.Clone(tk.peers)})
		v.Spaces = append(v.Spaces, SpaceView{
			ID:      tk.space,
			Name:    text.Key("server.table.privateTalk"),
			Private: true,
		})
	}

	// Open invitations from or to the viewer. Whoever is asked into a talk
	// learns who else is in it.
	with := func(tk *privateTalk, from, to string) []string {
		var ids []string
		if p := t.Person(from); tk != nil && p != nil && (sees || t.stage != Running || t.game.Sees(viewer, p)) {
			for _, id := range tk.peers {
				if id != from && id != to {
					ids = append(ids, id)
				}
			}
		}
		return ids
	}
	for _, inv := range t.talkInvites {
		if inv.From != viewer.ID && inv.To != viewer.ID || !t.inviteHolds(inv) {
			continue
		}
		v.TalkInvites = append(v.TalkInvites, TalkInviteView{
			From: inv.From, To: inv.To, With: with(t.talkBySpace(inv.talk), inv.From, inv.To),
		})
	}
	// A talk that waits for the viewer asks them in like an invitation from
	// whoever is inside it. What goes on there they learn once they come in,
	// such as who else has come or whether a game master has come along.
	for _, tk := range t.talks {
		if !tk.has(viewer.ID) || viewer.Space == tk.space {
			continue
		}
		i := slices.IndexFunc(tk.peers, func(id string) bool {
			p := t.Person(id)
			return p != nil && p.Space == tk.space
		})
		if i >= 0 {
			from := tk.peers[i]
			v.TalkInvites = append(v.TalkInvites, TalkInviteView{From: from, To: viewer.ID, With: with(tk, from, viewer.ID)})
		}
	}

	// Private text chats visible to the viewer (and to leaders if configured).
	var pairs [][2]string
	for pair := range t.chats {
		participant := pair[0] == viewer.ID || pair[1] == viewer.ID
		if participant || (leads && t.comm.LeaderSeesChat) {
			pairs = append(pairs, pair)
		}
	}
	slices.SortFunc(pairs, func(a, b [2]string) int {
		if a[0] != b[0] {
			return strings.Compare(a[0], b[0])
		}
		return strings.Compare(a[1], b[1])
	})
	for _, pair := range pairs {
		messages := slices.Clone(t.chats[pair])
		if !slices.Contains(pair[:], viewer.ID) {
			messages = slices.DeleteFunc(messages, func(m ChatMessage) bool { return m.private })
		}
		if len(messages) > 0 {
			v.Chats = append(v.Chats, ChatThread{Peers: pair, Messages: messages})
		}
	}

	if leads || t.InGallery(viewer) {
		v.Gallery = t.gallery
	}
	v.Public = t.public
	v.Whispers = t.recentWhispers(time.Now())
	if tk := t.talkBySpace(viewer.Space); tk != nil {
		for _, m := range tk.messages {
			if slices.Contains(m.readers, viewer.ID) {
				v.TalkChat = append(v.TalkChat, m)
			}
		}
	}

	return v
}
