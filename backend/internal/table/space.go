package table

import (
	"slices"
	"strings"

	"lyingcircles.com/internal/text"
)

const (
	// Hall is the usual id of the space where everybody meets.
	Hall = "hall"
	// ChamberPrefix + person id is a space of one player. Chambers always exist
	// but are not listed; CanEnter decides whether they matter.
	ChamberPrefix = "chamber-"
)

var errNoSpace = text.Err("server.table.noSpace")

// Space is a place where people hear each other and nobody else.
type Space struct {
	ID   string
	Name text.Text
	// Hidden spaces are only known to the leaders and to those inside. Nobody
	// can enter them without being sent.
	Hidden bool
}

// frozen is what everybody last knew about the table, see Freeze.
type frozen struct {
	seats []*Person
}

// SetSpaces replaces all spaces. Whoever was in one that is gone moves to the
// first one.
func (t *Table) SetSpaces(list ...Space) {
	t.spaces = nil
	for _, s := range list {
		t.spaces = append(t.spaces, &s)
	}
	for _, p := range t.people {
		if !t.exists(p.Space) {
			p.Space = list[0].ID
			delete(t.called, p.ID)
		}
	}
}

func (t *Table) space(id string) *Space {
	for _, s := range t.spaces {
		if s.ID == id {
			return s
		}
	}
	return nil
}

func (t *Table) exists(id string) bool {
	if owner, isChamber := strings.CutPrefix(id, ChamberPrefix); isChamber {
		return t.Player(owner) != nil
	}
	if strings.HasPrefix(id, TalkPrefix) {
		return t.talkBySpace(id) != nil
	}
	return t.space(id) != nil
}

// Gather calls everybody to the first space. Nobody is pulled out of a side
// room or a talk: a gong sounds there and asks them to come. Only those who
// are somewhere they cannot stay, such as a chamber at dawn, come at once.
func (t *Table) Gather() { t.gather(true, true, false, nil) }

// Call is Gather when a leader asks for it: the gong sounds for everybody,
// also if all are there already, to have their attention.
func (t *Table) Call() { t.gather(true, true, true, nil) }

// GatherBesideLeaders is Gather for when everybody is to stay together:
// talks with a leader go on.
func (t *Table) GatherBesideLeaders() {
	only := map[string]bool{}
	for _, p := range t.people {
		if !t.InPrivateTalk(p.ID) || !slices.ContainsFunc(t.talkOf(p.ID).peers, func(id string) bool {
			peer := t.Person(id)
			return peer != nil && t.Leads(peer)
		}) {
			only[p.ID] = true
		}
	}
	t.gather(true, true, false, only)
}

// gather, with move, brings those who cannot stay where they are to the first
// space and, with ask, asks the others who are elsewhere to come. If only is
// non-nil, only the listed ids are asked. The gong sounds if somebody is asked
// who was not asked yet, and always with again.
func (t *Table) gather(move, ask, again bool, only map[string]bool) {
	hall := t.spaces[0].ID
	gong := false
	for _, p := range t.people {
		if p.Space == hall {
			delete(t.called, p.ID)
			continue
		}
		if s := t.space(p.Space); s != nil && !s.Hidden || t.talkBySpace(p.Space) != nil {
			if ask && !p.Free && (only == nil || only[p.ID]) {
				gong = gong || !t.called[p.ID]
				if t.called == nil {
					t.called = map[string]bool{}
				}
				t.called[p.ID] = true
			}
			continue
		}
		if move {
			p.Space = hall
			delete(t.called, p.ID)
		}
	}
	if gong || again {
		t.calls++
	}
}

// apart tells whether two spaces are each where people meet, but not the
// same: one a room or a talk, the other elsewhere. Chambers and the other
// hidden places of the night do not count, nobody meets there.
func (t *Table) apart(a, b string) bool {
	return a != b && t.meets(a) && t.meets(b)
}

func (t *Table) meets(id string) bool {
	if t.talkBySpace(id) != nil {
		return true
	}
	s := t.space(id)
	return s != nil && !s.Hidden
}

// Called tells whether somebody has been asked back to the first space and has
// not gone anywhere since.
func (t *Table) Called(id string) bool { return t.called[id] }

// Put moves somebody by the rules of the game, whatever doors there are.
func (t *Table) Put(p *Person, space string) {
	prev := p.Space
	if prev == space {
		return
	}
	p.Space = space
	delete(t.called, p.ID)
	t.cleanupTalkAfterMove(p, prev)
}

// Move is for people who go somewhere, or who are sent there by a leader. A
// player sent into a talk belongs to it like everybody else in it, while
// leaders who go there themselves only come along.
func (t *Table) Move(p *Person, to string, byLeader bool) error {
	if !t.exists(to) {
		return errNoSpace
	}
	var joinedTalk *privateTalk
	if tk := t.talkBySpace(to); byLeader && tk != nil && !t.Leads(p) {
		if p.Free {
			return ErrPerson
		}
		joinedTalk = tk
	}
	if !byLeader {
		if tk := t.talkBySpace(to); tk != nil {
			if !tk.has(p.ID) {
				return text.Err("server.table.talkPrivate")
			}
			if err := t.talkAllowed(tk.peers); err != nil {
				return err
			}
			joinedTalk = tk
		}
		s := t.space(to)
		if s != nil && s.Hidden {
			return errNoSpace
		}
		// For talks, talkAllowed has asked the game already.
		if joinedTalk == nil {
			if err := t.game.CanEnter(p, to); err != nil {
				return err
			}
		}
		if strings.HasPrefix(to, ChamberPrefix) {
			return errNoSpace
		}
	}
	if p.Space == to {
		return nil
	}
	if joinedTalk != nil {
		t.dropInvitesTo(p.ID)
		t.dropInvitesBetween(p.ID, joinedTalk.peers)
	}
	t.Put(p, to)
	if joinedTalk != nil && !joinedTalk.has(p.ID) {
		joinedTalk.peers = append(joinedTalk.peers, p.ID)
	}
	t.game.Moved(p)
	return nil
}

// listenIn takes somebody from the gallery who sees everything into a talk or
// an open room, or back to the first space, to listen there without being
// heard or seen, as the gallery always is. Going anywhere oneself ends
// following somebody.
func (t *Table) listenIn(p *Person, to string) error {
	if !p.Spectator {
		return text.Err("server.table.galleryStays")
	}
	if !t.exists(to) || strings.HasPrefix(to, ChamberPrefix) {
		return errNoSpace
	}
	if s := t.space(to); s != nil && s.Hidden {
		return errNoSpace
	}
	if to != t.spaces[0].ID && !t.someoneIn(to) {
		return text.Err("server.table.nobodyThere")
	}
	p.follows = ""
	t.Put(p, to)
	return nil
}

// someoneIn tells whether a leader or a player is in a space, not only the
// gallery.
func (t *Table) someoneIn(space string) bool {
	return slices.ContainsFunc(t.people, func(o *Person) bool {
		return o.Space == space && !o.Free && !t.InGallery(o)
	})
}

// follow lets somebody from the gallery who sees everything go along with a
// leader or a player wherever they go, such as into their private talks. An
// empty target ends that, and they stay where they are.
func (t *Table) follow(p *Person, target string) error {
	if target == "" {
		p.follows = ""
		return nil
	}
	if !t.InGallery(p) || !p.Spectator {
		return text.Err("server.table.followSeesAll")
	}
	o := t.Person(target)
	if o == nil || o == p || o.Free || t.InGallery(o) {
		return ErrPerson
	}
	p.follows = o.ID
	return nil
}

// settleFollowers keeps the gallery where it may be after every change. Who
// may not see everything is in the first space, and so is a player from there
// who has come into a talk without belonging to it. Whoever follows somebody
// is where that person is, until they go to the gallery or leave, or the
// follower may no longer see everything. A room or talk in which only the
// gallery is left closes for it: they go back to the first space.
func (t *Table) settleFollowers() {
	hall := t.spaces[0].ID
	for _, p := range t.people {
		if !t.InGallery(p) || !p.Spectator {
			p.follows = ""
		}
		switch tk := t.talkBySpace(p.Space); {
		case t.InGallery(p) && !p.Spectator && p.Space != hall:
			t.Put(p, hall)
		case !t.InGallery(p) && !t.Leads(p) && tk != nil && !tk.has(p.ID):
			t.Put(p, hall)
		}
	}
	// Only now does everybody followed stand where they will be.
	for _, p := range t.people {
		if p.follows == "" {
			continue
		}
		o := t.Person(p.follows)
		if o == nil || o.Free || t.InGallery(o) {
			p.follows = ""
			t.Put(p, hall)
			continue
		}
		t.Put(p, o.Space)
	}
	for _, p := range t.people {
		if t.InGallery(p) && p.Space != hall && !t.someoneIn(p.Space) {
			t.Put(p, hall)
		}
	}
}

// Freeze hides further changes of seats from everybody but the leaders until
// Unfreeze.
func (t *Table) Freeze() { t.frozen = &frozen{seats: slices.Clone(t.seats)} }

func (t *Table) Unfreeze() { t.frozen = nil }
