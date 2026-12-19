package table

import (
	"encoding/json"
	"time"

	"lyingcircles.com/internal/text"
)

// Kind is a game people can pick.
type Kind struct {
	ID string `json:"id"`
	// Engine tells the page which view to load. Several kinds can share one.
	Engine string    `json:"engine"`
	Name   text.Text `json:"name"`
	Text   text.Text `json:"text"`
	// Min and Max are the number of players. In a led game they are advice.
	Min int `json:"min"`
	Max int `json:"max"`
	// Led games have a human leader, who does not play.
	Led bool `json:"led"`

	New func(*Table) Game `json:"-"`
}

// Game holds the rules of one kind. It is created when the kind is picked and
// is started at most once at a time. Embed Base and replace what is needed.
type Game interface {
	// Start deals a new game to Table.Players.
	Start() error
	// Apply runs a command the table does not know, in any stage.
	Apply(actor *Person, command json.RawMessage) error
	// View returns what the viewer may know about the game. Anything secret has
	// to be left out here; clients are never trusted to hide it.
	View(viewer *Person) any

	// Content is sent along with the first view and again when it is another
	// pointer. It is for large things that rarely change.
	Content() any
	// CanEnter says whether a player may go to a space without being sent.
	CanEnter(p *Person, space string) error
	// Moved is called after somebody has gone or was sent to another space.
	Moved(p *Person)
	// Sees says whether the viewer may know where somebody in another space is.
	Sees(viewer, p *Person) bool
	// AfterTalk is where somebody goes who leaves a private talk, or empty for
	// the first space.
	AfterTalk(p *Person) string
	// Demoted is called in the lobby when a former host becomes a normal player.
	Demoted()
	// Reset is called on the way back to the lobby.
	Reset()
	// CanJoin reports whether a new player may join while the game is running.
	CanJoin() bool
	// Joined is called after a new player joins a running game.
	Joined(p *Person)
	// DefaultComm returns the game's default communication policy.
	DefaultComm() Comm
	// AllowComm reports whether hosts may change the communication settings.
	AllowComm() bool
	// CommState describes what communication is currently allowed by the game's phase.
	CommState() CommState
	// Deadline is when Expire has to be called, or zero for never.
	Deadline() time.Time
	Expire()
	// Waiting returns the ids of the players who have to do something before the
	// game can go on. Everybody sees it, so it must not give away secrets.
	Waiting() []string
	// Skip makes a random legal move for a player the game is waiting for.
	Skip(p *Person) error
}

// Base is a game without secrets about spaces and without deadlines.
type Base struct{}

func (Base) Content() any                   { return nil }
func (Base) CanEnter(*Person, string) error { return nil }
func (Base) Moved(*Person)                  {}
func (Base) Sees(_, _ *Person) bool         { return true }
func (Base) AfterTalk(*Person) string       { return "" }
func (Base) Demoted()                       {}
func (Base) Reset()                         {}
func (Base) CanJoin() bool                  { return false }
func (Base) Joined(*Person) {
}
func (Base) DefaultComm() Comm {
	return Comm{
		PlayerChat:      ChatNone,
		PlayerChatWhen:  WhenNever,
		BlockChatInTalk: true,
		LeaderSeesChat:  true,
		LeaderChatWhen:  WhenNever,
		PrivateTalk:     TalkOff,
		PrivateTalkWhen: WhenNever,
	}
}
func (Base) AllowComm() bool      { return true }
func (Base) CommState() CommState { return CommState{Day: true, Free: true} }
func (Base) Deadline() time.Time  { return time.Time{} }
func (Base) Expire()              {}
func (Base) Waiting() []string    { return nil }
func (Base) Skip(*Person) error   { return ErrPhase }
