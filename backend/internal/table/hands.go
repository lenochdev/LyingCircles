package table

import "slices"

// A raised hand asks for the word, in every game and at any time, also at
// night. Everybody sees the hands in the order they went up, so that it is
// clear who is next. Only the players lower their hands again, nobody else
// does. In a vote by hands, the game counts hands of its own, and the circle
// shows those instead while the vote is open. A hand that is up when such a
// vote begins stays up in it, see TakeHand.

// hand raises or lowers your own hand. Only players do: the gallery does not
// speak, and game masters give the word.
func (t *Table) hand(p *Person, up bool) error {
	if !slices.Contains(t.seats, p) || t.Leads(p) {
		return ErrPlayerOnly
	}
	if !up {
		t.lowerHand(p.ID)
	} else if !slices.Contains(t.hands, p.ID) {
		t.hands = append(t.hands, p.ID)
	}
	return nil
}

// lowerHand lowers the hand of somebody, if it is up.
func (t *Table) lowerHand(id string) {
	t.hands = slices.DeleteFunc(t.hands, func(h string) bool { return h == id })
}

// TakeHand lowers the hand of somebody that asks for the word and tells
// whether it was up, for a game that lets it go on as a hand of its own.
func (t *Table) TakeHand(id string) bool {
	up := slices.Contains(t.hands, id)
	t.lowerHand(id)
	return up
}

// clearHands lowers all hands, as a new game starts or the table goes back
// to the lobby.
func (t *Table) clearHands() { t.hands = nil }

// handOf is the place of somebody among the raised hands, from 1, or 0.
func (t *Table) handOf(id string) int { return slices.Index(t.hands, id) + 1 }
