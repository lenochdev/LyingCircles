package table

import (
	"testing"
	"time"
)

func TestMessagesFadeEverywhere(t *testing.T) {
	tb := talking(t, 1, TalkDirect)
	if !tb.NextFade().IsZero() {
		t.Fatal("no message, nothing to fade")
	}
	start := time.Now()
	do(t, tb, "p2", map[string]any{"type": "sendChat", "target": "p3", "text": "psst"})
	do(t, tb, "p2", map[string]any{"type": "inviteTalk", "target": "p3"})
	do(t, tb, "p3", map[string]any{"type": "acceptTalk", "target": "p2"})
	do(t, tb, "p3", map[string]any{"type": "sendTalk", "text": "here"})
	if next := tb.NextFade(); next.Before(start.Add(MessageLife-time.Second)) || next.After(time.Now().Add(MessageLife)) {
		t.Fatalf("the first message fades at %v", next)
	}

	tb.Fade(time.Now().Add(MessageLife - time.Minute))
	if v := tb.ViewFor("p2"); len(v.Chats) != 1 || len(v.TalkChat) != 1 {
		t.Fatalf("too early: %+v %+v", v.Chats, v.TalkChat)
	}
	tb.Fade(time.Now().Add(MessageLife + time.Second))
	if v := tb.ViewFor("p2"); len(v.Chats) != 0 || len(v.TalkChat) != 0 {
		t.Fatalf("all messages must be gone: %+v %+v", v.Chats, v.TalkChat)
	}
	if !tb.NextFade().IsZero() {
		t.Error("nothing left to fade")
	}
	// The talk itself goes on.
	if len(tb.ViewFor("p2").Talks) != 1 {
		t.Error("the talk must go on")
	}
}
