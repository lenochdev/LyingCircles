package table

import "slices"

// In games with a game master, every seat in the circle belongs to the game,
// whether somebody sits there or not: an empty seat is a free seat without a
// name, see Person.Free. Like any other seat it can get a role, also when the
// roles are dealt, and it stays when the game starts. Whoever sits down there
// takes it over with everything that belongs to it, in the lobby too. Game
// masters remove the seats they do not want before the game starts, and add
// seats during the game as well, for instance for a traveller. During the game
// they can take a free seat out too, if the game lets seats go, see
// SeatRemover, and send somebody from a seat to the gallery, leaving it free.

// SeatKeeper is a game that keeps something for seats, such as a role.
type SeatKeeper interface {
	// SeatPassed hands what belongs to a seat in the lobby from one person to the
	// next, who keeps their id: from a free seat to whoever sits down there,
	// or from somebody who has to go to the free seat they leave.
	SeatPassed(from, to *Person)
}

// SeatRemover is a game that lets a free seat go during the game, with what
// belongs to it, as when a traveller leaves. It removes the seat from the
// table itself, see Table.RemovePlayer, or tells why it cannot now.
type SeatRemover interface {
	RemoveSeat(seat *Person) error
}

// passSeat tells the game, if it keeps something for seats.
func (t *Table) passSeat(from, to *Person) {
	if k, ok := t.game.(SeatKeeper); ok {
		k.SeatPassed(from, to)
	}
}

// keepsEmptySeats reports whether empty seats belong to the game.
func (t *Table) keepsEmptySeats() bool { return t.kind != nil && t.kind.Led }

// settleSeats turns empty seats into free seats where the game keeps them,
// and free seats in the lobby back into empty ones where it does not.
func (t *Table) settleSeats() {
	keep := t.keepsEmptySeats()
	for i, p := range t.seats {
		switch {
		case p == nil && keep:
			t.seats[i] = t.newEmptySeat()
		case p != nil && p.Free && !keep && t.stage == Lobby:
			t.seats[i] = nil
			t.dropPerson(p)
		}
	}
}

// removeSeat takes a free seat out of the circle, with whatever role it got:
// before the game, and during it where the game lets it, see SeatRemover.
func (t *Table) removeSeat(target string) error {
	p := t.Person(target)
	i := slices.Index(t.seats, p)
	if p == nil || i < 0 || !p.Free {
		return ErrPerson
	}
	switch r, ok := t.game.(SeatRemover); {
	case t.stage == Lobby:
	case t.stage == Running && ok && t.keepsEmptySeats():
		return r.RemoveSeat(p)
	default:
		return ErrPhase
	}
	t.seats = slices.Delete(t.seats, i, i+1)
	t.dropPerson(p)
	return nil
}

// newEmptySeat is a free seat nobody has sat on yet.
func (t *Table) newEmptySeat() *Person {
	p := &Person{ID: NewID(), Free: true, Space: t.spaces[0].ID}
	t.people = append(t.people, p)
	return p
}

// dropPerson forgets a free seat with everything that belongs to it.
func (t *Table) dropPerson(p *Person) {
	t.people = slices.DeleteFunc(t.people, func(o *Person) bool { return o == p })
	if t.frozen != nil {
		t.frozen.seats = slices.DeleteFunc(t.frozen.seats, func(o *Person) bool { return o == p })
	}
	t.cleanupPersonComm(p.ID)
	t.deleteChatsOf(p.ID)
	t.deleteNotesOf(p.ID)
}

// occupied counts the players who are there, without free seats.
func (t *Table) occupied() int {
	n := 0
	for _, p := range t.Players() {
		if !p.Free {
			n++
		}
	}
	return n
}

// takeSeat lets somebody from the gallery sit down on a free seat and play
// on with everything that belongs to it: they become the one who sat there.
func (t *Table) takeSeat(p, seat *Person) {
	t.cleanupPersonComm(p.ID)
	t.rekey(p.ID, seat.ID)
	seat.Name, seat.Host, seat.Character, seat.Free = p.Name, p.Host, p.Character, false
	seat.Spectator, seat.Asking = false, false
	t.people = slices.DeleteFunc(t.people, func(o *Person) bool { return o == p })
	t.handovers = append(t.handovers, Handover{From: p.ID, To: seat.ID})
}
