package led

import (
	"encoding/json"

	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
)

// Command is what a client sends. Which fields matter depends on Type.
type Command struct {
	Type   string         `json:"type"`
	Target string         `json:"target"`
	Role   string         `json:"role"`
	Shown  string         `json:"shown"`
	Roles  []string       `json:"roles"`
	Group  string         `json:"group"`
	Space  string         `json:"space"`
	Text   string         `json:"text"`
	On     bool           `json:"on"`
	From   Phase          `json:"from"`
	Side   roleset.Side   `json:"side"`
	Set    *roleset.Set   `json:"set"`
	Rules  *roleset.Rules `json:"rules"`
}

func (g *Game) Apply(actor *table.Person, raw json.RawMessage) error {
	var c Command
	if err := json.Unmarshal(raw, &c); err != nil {
		return table.ErrCommand
	}
	leads := g.table.Leads(actor)

	// Commands for players.
	switch c.Type {
	case "whisper":
		if !leads {
			return g.whisper(g.of(actor), actor, c.Text)
		}
		p := g.player(c.Target)
		if p == nil {
			return table.ErrPerson
		}
		return g.whisper(p, actor, c.Text)
	case "nominate":
		if leads {
			return table.ErrPlayerOnly
		}
		target := g.player(c.Target)
		if target == nil {
			return table.ErrPerson
		}
		return g.nominate(g.of(actor), target)
	case "raiseHand":
		if leads {
			return table.ErrPlayerOnly
		}
		return g.raiseHand(g.of(actor), c.On)
	case "cast":
		if leads {
			return table.ErrPlayerOnly
		}
		return g.cast(g.of(actor), c.Target)
	}

	if !leads {
		return table.ErrLeaderOnly
	}
	switch c.Type {
	case "setRoleset":
		return g.setRoleset(c.Set)
	case "setRules":
		return g.setRules(c.Rules)
	case "deal":
		return g.deal(c.Roles)
	case "assign":
		return g.assign(c.Target, c.Role, c.Shown)
	case "nextPhase":
		return g.nextPhase(c.From)
	case "wake":
		return g.wake(actor, c.Group)
	case "sleep":
		return g.sleep(c.Group)
	case "setAlive":
		return g.setAlive(c.Target, c.On)
	case "addMarker":
		return g.addMarker(c.Target, c.Text)
	case "removeMarker":
		return g.removeMarker(c.Target, c.Text)
	case "openNominations":
		return g.openNominations(c.On)
	case "openPoll":
		return g.openPoll()
	case "closeVote":
		return g.closeVote()
	case "cancelVote":
		return g.cancelVote()
	case "banish":
		return g.banish()
	case "gather":
		if g.phase == Night {
			return table.ErrPhase
		}
		g.table.Gather()
		return nil
	case "movePlayer":
		p := g.player(c.Target)
		if p == nil {
			return table.ErrPerson
		}
		return g.table.Move(p.Person, c.Space, true)
	case "end":
		return g.end(c.Side)
	}
	return table.ErrCommand
}
