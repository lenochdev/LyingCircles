package table

import (
	"slices"
	"strings"
)

const (
	// Hall is the usual id of the space where everybody meets.
	Hall = "hall"
	// ChamberPrefix + person id is a space of one player. Chambers always exist
	// but are not listed; CanEnter decides whether they matter.
	ChamberPrefix = "chamber-"
)

const errNoSpace = Error("Diesen Raum gibt es nicht.")

// Space is a place where people hear each other and nobody else.
type Space struct {
	ID, Name string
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

// Gather brings everybody to the first space and closes any active 1-on-1 talks.
func (t *Table) Gather() {
	t.clearCommState(false)
	for _, p := range t.people {
		p.Space = t.spaces[0].ID
	}
	t.unlockEmpty()
}

// Put moves somebody by the rules of the game, whatever doors there are.
func (t *Table) Put(p *Person, space string) {
	prev := p.Space
	p.Space = space
	t.cleanupTalkAfterMove(p, prev)
	t.unlockEmpty()
}

// Move is for people who go somewhere, or who are sent there by a leader.
func (t *Table) Move(p *Person, to string, byLeader bool) error {
	if !t.exists(to) {
		return errNoSpace
	}
	if !byLeader {
		if tk := t.talkBySpace(to); tk != nil {
			if tk.peers[0] != p.ID && tk.peers[1] != p.ID {
				return Error("Dieses Einzelgespräch ist privat.")
			}
			if !t.allowedWhen(t.comm.PrivateTalkWhen) {
				return Error("Einzelgespräche sind gerade nicht möglich.")
			}
		}
		s := t.space(to)
		if s != nil && s.Hidden {
			return errNoSpace
		}
		if err := t.game.CanEnter(p, to); err != nil {
			return err
		}
		if s != nil && s.locked && p.Space != to {
			return Error("Die Tür ist verschlossen.")
		}
	}
	t.Put(p, to)
	t.game.Moved(p)
	return nil
}

// unlockEmpty opens doors that were locked from the inside by people who left.
func (t *Table) unlockEmpty() {
	for _, s := range t.spaces {
		occupied := slices.ContainsFunc(t.people, func(p *Person) bool { return p.Space == s.ID })
		if !s.sealed && !occupied {
			s.locked = false
		}
	}
}

func (t *Table) lock(p *Person, id string, locked bool) error {
	s := t.space(id)
	if s == nil || s.Open || s.Hidden {
		return Error("Dieser Raum hat kein Schloss.")
	}
	byLeader := t.Leads(p)
	if !byLeader && p.Space != id {
		return Error("Das Schloss lässt sich nur von innen bedienen.")
	}
	if s.sealed && !byLeader {
		return Error("Dieses Schloss hat die Spielleitung verriegelt.")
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
