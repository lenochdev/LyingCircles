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
	// Open spaces have no door to lock.
	Open bool
	// Hidden spaces are only known to the leaders and to those inside. Nobody
	// can enter them without being sent.
	Hidden bool
}

type space struct {
	Space
	locked bool
	// sealed doors were locked by a leader and stay so when the space is empty.
	sealed bool
}

// frozen is what everybody last knew about the table, see Freeze.
type frozen struct {
	seats  []*Person
	locked map[string]bool
}

// SetSpaces replaces all spaces. Whoever was in one that is gone moves to the
// first one.
func (t *Table) SetSpaces(list ...Space) {
	t.spaces = nil
	for _, s := range list {
		t.spaces = append(t.spaces, &space{Space: s})
	}
	for _, p := range t.people {
		if !t.exists(p.Space) {
			p.Space = list[0].ID
			delete(t.called, p.ID)
		}
	}
}

func (t *Table) space(id string) *space {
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

// Call is Gather when a leader asks for it: the gong sounds again for
// everybody who is still away.
func (t *Table) Call() { t.gather(true, true, true, nil) }

// gather, with move, brings those who cannot stay where they are to the first
// space and, with ask, asks the others who are elsewhere to come. If only is
// non-nil, only the listed ids are asked. The gong sounds if somebody is asked
// who was not asked yet, or with again if anybody is away.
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
				gong = gong || again || !t.called[p.ID]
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
	if gong {
		t.calls++
	}
	t.unlockEmpty()
}

// apart tells whether two people are each where people meet, but not in the
// same place: one in a room or a talk, the other elsewhere. Chambers and the
// other hidden places of the night do not count, nobody meets there.
func (t *Table) apart(viewer, p *Person) bool {
	return p.Space != viewer.Space && t.meets(p.Space) && t.meets(viewer.Space)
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
	t.unlockEmpty()
}

// Move is for people who go somewhere, or who are sent there by a leader.
func (t *Table) Move(p *Person, to string, byLeader bool) error {
	if !t.exists(to) {
		return errNoSpace
	}
	var joinedTalk *privateTalk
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
		if s != nil && s.locked && p.Space != to {
			return text.Err("server.table.doorLocked")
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
	t.game.Moved(p)
	return nil
}

// unlockEmpty opens doors that were locked from the inside by people who left.
func (t *Table) unlockEmpty() {
	for _, s := range t.spaces {
		occupied := slices.ContainsFunc(t.people, func(p *Person) bool { return !p.Free && p.Space == s.ID })
		if !s.sealed && !occupied {
			s.locked = false
		}
	}
}

func (t *Table) lock(p *Person, id string, locked bool) error {
	s := t.space(id)
	if s == nil || s.Open || s.Hidden {
		return text.Err("server.table.noLock")
	}
	byLeader := t.Leads(p)
	if !byLeader && p.Space != id {
		return text.Err("server.table.lockInside")
	}
	if s.sealed && !byLeader {
		return text.Err("server.table.lockedByLeader")
	}
	s.locked, s.sealed = locked, locked && byLeader
	return nil
}

// Freeze hides further changes of seats and doors from everybody but the
// leaders until Unfreeze.
func (t *Table) Freeze() {
	f := &frozen{seats: slices.Clone(t.seats), locked: map[string]bool{}}
	for _, s := range t.spaces {
		f.locked[s.ID] = s.locked
	}
	t.frozen = f
}

func (t *Table) Unfreeze() { t.frozen = nil }
