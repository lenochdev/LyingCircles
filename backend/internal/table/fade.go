package table

import (
	"slices"
	"time"
)

// MessageLife is how long a message stays, in every chat: between two
// people, in the gallery, in a talk and in the chats of games. Then it
// disappears for everybody, so that what counts is said aloud. Tests
// shorten it.
var MessageLife = 5 * time.Minute

// Messenger is a game with messages of its own, which disappear like those
// of the table.
type Messenger interface {
	// OldestMessage is when the oldest message was written, in milliseconds
	// since 1970, or 0 if there is none.
	OldestMessage() int64
	// DropMessages forgets the messages written at or before the time, in
	// milliseconds since 1970.
	DropMessages(before int64)
}

// NextFade is when the oldest message is to disappear, or zero if there is
// no message.
func (t *Table) NextFade() time.Time {
	var oldest int64
	consider := func(at int64) {
		if at > 0 && (oldest == 0 || at < oldest) {
			oldest = at
		}
	}
	first := func(messages []ChatMessage) {
		if len(messages) > 0 {
			consider(messages[0].At)
		}
	}
	for _, messages := range t.chats {
		first(messages)
	}
	first(t.gallery)
	first(t.public)
	for _, tk := range t.talks {
		first(tk.messages)
	}
	if m, ok := t.game.(Messenger); ok {
		consider(m.OldestMessage())
	}
	if oldest == 0 {
		return time.Time{}
	}
	return time.UnixMilli(oldest).Add(MessageLife)
}

// Fade forgets the messages that are older than MessageLife.
func (t *Table) Fade(now time.Time) {
	before := now.Add(-MessageLife).UnixMilli()
	old := func(m ChatMessage) bool { return m.At <= before }
	for pair, messages := range t.chats {
		if messages = slices.DeleteFunc(messages, old); len(messages) == 0 {
			delete(t.chats, pair)
		} else {
			t.chats[pair] = messages
		}
	}
	t.gallery = slices.DeleteFunc(t.gallery, old)
	t.public = slices.DeleteFunc(t.public, old)
	for _, tk := range t.talks {
		tk.messages = slices.DeleteFunc(tk.messages, old)
	}
	if m, ok := t.game.(Messenger); ok {
		m.DropMessages(before)
	}
}
