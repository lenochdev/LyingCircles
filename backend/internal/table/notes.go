package table

import (
	"maps"
	"slices"
	"strings"
	"unicode/utf8"

	"lyingcircles.com/internal/text"
)

// Notes are the tokens that players set beside the people in the circle,
// themselves included, and beside those who lead the game, who may be part of
// it as with the Atheist: whom they take somebody for. A note names a role of the
// game, but nobody checks that, because only the one who set it ever sees it.
// Beside the tokens players put marks, reminders in their own words or from a
// role. Notes and marks belong to the seat, so whoever takes it over gets them
// along with the role, and they last for one game: in a led game also in the
// lobby, before it starts and afterwards while it is still on view, until the
// game clears them with ClearNotes. Leaders do not take notes:
// what they set is the roles themselves, which all of them share, and their
// reminders are part of the game.

const (
	// maxNote is the longest role id a note may name.
	maxNote = 64
	// maxMarkText is the longest text of a mark, in characters.
	maxMarkText = 40
	// maxMarks is how many marks a player may put by one person.
	maxMarks = 12
)

var errNote = text.Err("server.table.badNote")

// Mark is a reminder that a player puts by somebody, for themselves alone.
type Mark struct {
	// Role is the role the reminder comes from, if any.
	Role string `json:"role,omitempty"`
	Text string `json:"text"`
}

// note sets whom actor takes target for, or forgets it with an empty role.
func (t *Table) note(actor *Person, target, role string) error {
	if err := t.mayNote(actor, target); err != nil {
		return err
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

// mark puts a reminder by target, or with on false takes it away again.
func (t *Table) mark(actor *Person, target, role, label string, on bool) error {
	if err := t.mayNote(actor, target); err != nil {
		return err
	}
	clean, ok := sanitize(label, false)
	if !ok {
		return text.Err("server.table.markLength").With("max", maxMarkText)
	}
	label = strings.TrimSpace(clean)
	if !on {
		marks := t.marks[actor.ID][target]
		i := slices.Index(marks, Mark{Role: role, Text: label})
		if i < 0 {
			return text.Err("server.table.noMark")
		}
		t.marks[actor.ID][target] = slices.Delete(marks, i, i+1)
		return nil
	}
	if label == "" || utf8.RuneCountInString(label) > maxMarkText {
		return text.Err("server.table.markLength").With("max", maxMarkText)
	}
	if !validNote(role) {
		return errNote
	}
	if len(t.marks[actor.ID][target]) >= maxMarks {
		return text.Err("server.table.marksFull")
	}
	if t.marks == nil {
		t.marks = map[string]map[string][]Mark{}
	}
	if t.marks[actor.ID] == nil {
		t.marks[actor.ID] = map[string][]Mark{}
	}
	t.marks[actor.ID][target] = append(t.marks[actor.ID][target], Mark{Role: role, Text: label})
	return nil
}

// mayNote checks that actor takes part and may note something about target.
func (t *Table) mayNote(actor *Person, target string) error {
	if t.stage != Running && !t.kind.Led {
		return ErrPhase
	}
	if t.Player(actor.ID) == nil || actor.Free {
		return ErrPlayerOnly
	}
	if p := t.Person(target); p == nil || t.Player(target) == nil && !t.Leads(p) {
		return ErrPerson
	}
	return nil
}

// clearNotes forgets all notes and marks, as a new game starts. A led game keeps
// them until it clears them itself, see ClearNotes.
func (t *Table) clearNotes() {
	if !t.kind.Led {
		t.ClearNotes()
	}
}

// ClearNotes forgets all notes and marks, as a led game takes the last one away.
func (t *Table) ClearNotes() {
	t.notes, t.marks = nil, nil
}

func (t *Table) deleteNotesOf(id string) {
	delete(t.notes, id)
	delete(t.marks, id)
	for _, m := range t.notes {
		delete(m, id)
	}
	for _, m := range t.marks {
		delete(m, id)
	}
}

// marksOf is a copy of what viewer has put by everybody.
func (t *Table) marksOf(viewer string) map[string][]Mark {
	var marks map[string][]Mark
	for target, list := range t.marks[viewer] {
		if len(list) == 0 {
			continue
		}
		if marks == nil {
			marks = map[string][]Mark{}
		}
		marks[target] = slices.Clone(list)
	}
	return marks
}

// notesOf is a copy of the tokens viewer has set.
func (t *Table) notesOf(viewer string) map[string]string {
	return maps.Clone(t.notes[viewer])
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
