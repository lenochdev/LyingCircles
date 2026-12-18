package table

import "lyingcircles.com/internal/text"

// Notes are the tokens that players set beside the people in the circle,
// themselves included: whom they take somebody for. A note names a role of the
// game, but nobody checks that, because only the one who set it ever sees it.
// Notes belong to the seat, so whoever takes it over gets them along with the
// role, and they last for one game. Leaders do not take notes: what they set
// is the roles themselves, which all of them share.

// maxNote is the longest role id a note may name.
const maxNote = 64

var errNote = text.Err("server.table.badNote")

// note sets whom actor takes target for, or forgets it with an empty role.
func (t *Table) note(actor *Person, target, role string) error {
	if t.stage != Running {
		return ErrPhase
	}
	if t.Player(actor.ID) == nil || actor.Free {
		return ErrPlayerOnly
	}
	if t.Player(target) == nil {
		return ErrPerson
	}
	if !validNote(role) {
		return errNote
	}
	if role == "" {
		delete(t.notes[actor.ID], target)
		return nil
	}
	if t.notes == nil {
		t.notes = map[string]map[string]string{}
	}
	if t.notes[actor.ID] == nil {
		t.notes[actor.ID] = map[string]string{}
	}
	t.notes[actor.ID][target] = role
	return nil
}

// validNote allows the ids of roles: letters, digits and a few signs.
func validNote(role string) bool {
	if len(role) > maxNote {
		return false
	}
	for _, r := range role {
		ok := r >= 'a' && r <= 'z' || r >= 'A' && r <= 'Z' || r >= '0' && r <= '9' ||
			r == '-' || r == '_' || r == '.' || r == ':'
		if !ok {
			return false
		}
	}
	return true
}
