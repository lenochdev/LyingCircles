package led

import (
	"encoding/json"

	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
)

// Command is what a client sends. Which fields matter depends on Type.
type Command struct {
	Type           string          `json:"type"`
	By             string          `json:"by"`
	Target         string          `json:"target"`
	Role           string          `json:"role"`
	Side           roleset.Side    `json:"side"`
	Roles          []string        `json:"roles"`
	Options        []string        `json:"options"`
	Group          string          `json:"group"`
	Modifier       string          `json:"modifier"`
	Space          string          `json:"space"`
	Text           string          `json:"text"`
	On             bool            `json:"on"`
	Public         bool            `json:"public"`
	Clear          bool            `json:"clear"`
	AllowDead      bool            `json:"allowDead"`
	Survives       bool            `json:"survives"`
	FreeVote       *bool           `json:"freeVote"`
	NeedsVoteToken *bool           `json:"needsVoteToken"`
	Count          int             `json:"count"`
	Weight         int             `json:"weight"`
	Seconds        float64         `json:"seconds"`
	From           Phase           `json:"from"`
	Set            json.RawMessage `json:"set"`
	Rules          *roleset.Rules  `json:"rules"`
	VotePolicy     *VotePolicy     `json:"votePolicy"`
	// Votes is how the hand of somebody counts while a marker lies there.
	Votes *int `json:"votes,omitempty"`
}

func (g *Game) Apply(actor *table.Person, raw json.RawMessage) error {
	var c Command
	if err := json.Unmarshal(raw, &c); err != nil {
		return table.ErrCommand
	}
	leads := g.table.Leads(actor)

	// The last game stays on view until the game masters clear it, or deal or
	// load a set for the next. What is for the next game can change meanwhile,
	// and the game masters can still set roles and reminders on the last one.
	if g.aftermath {
		switch c.Type {
		case "resetGame", "deal", "setRoleset":
			if !leads {
				return table.ErrLeaderOnly
			}
			g.clear()
			if c.Type == "resetGame" {
				return nil
			}
		case "setRules", "setModifier", "chooseRoles", "assign", "setSide", "addMarker", "removeMarker":
		default:
			return errResetFirst
		}
	} else if c.Type == "resetGame" {
		return table.ErrPhase
	}

	// Commands available to players (some also usable by leaders).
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
		if !leads {
			return errLeadersNominate
		}
		return g.nominate(c.By, c.Target)
	case "callExile":
		return g.callExile(actor, c.Target, leads)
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
	case "setOwnRole":
		if leads {
			return table.ErrPlayerOnly
		}
		return g.setOwnRole(g.of(actor), c.Role, c.Side)
	case "setOwnBluffs":
		if leads || g.table.Player(actor.ID) == nil {
			return table.ErrPlayerOnly
		}
		return g.setOwnBluffs(g.of(actor), c.Roles)
	}

	if !leads {
		return table.ErrLeaderOnly
	}
	if err := g.lead(actor, c); err != nil {
		return err
	}
	// What a game master changes can take the vote from somebody who has
	// already voted.
	g.dropLostVotes()
	return nil
}

// lead runs a command of the game masters.
func (g *Game) lead(actor *table.Person, c Command) error {
	switch c.Type {
	case "setRoleset":
		return g.setRoleset(c.Set)
	case "setRules":
		return g.setRules(c.Rules)
	case "chooseRoles":
		return g.chooseRoles(c.Roles)
	case "deal":
		return g.deal(c.Roles)
	case "handOut":
		return g.handOutAll()
	case "setModifier":
		return g.setModifier(c.Modifier, c.On)
	case "assign":
		return g.assign(c.Target, c.Role, c.Side)
	case "setSide":
		return g.setSide(c.Target, c.Side)
	case "setBluffs":
		return g.setBluffs(c.Roles)
	case "addGlobal":
		return g.addGlobal(c.Role)
	case "removeGlobal":
		return g.removeGlobal(c.Role)
	case "setSeesNotes":
		return g.setSeesNotes(c.Target, c.On)
	case "setRevealed":
		return g.setRevealed(c.Target, c.On)
	case "setTraveller":
		return g.setTraveller(c.Target, c.On)
	case "setVotePolicy":
		return g.setVotePolicy(c.VotePolicy)
	case "setPlayerVote":
		return g.setPlayerVote(c.Target, c.FreeVote, c.NeedsVoteToken)
	case "judgeNomination":
		return g.judge(c.On)
	case "setCandidate":
		return g.setCandidate(c.Target, c.Clear)
	case "setTalksLocked":
		return g.setTalksLocked(c.On)
	case "nextPhase":
		return g.nextPhase(c.From)
	case "wake":
		return g.wake(actor, c.Group)
	case "sleep":
		return g.sleep(c.Group)
	case "setAlive":
		return g.setAlive(c.Target, c.On)
	case "setKilled":
		return g.setKilled(c.Target, c.On)
	case "setGhostVotes":
		return g.setGhostVotes(c.Target, c.Count)
	case "setVoteWeight":
		return g.setVoteWeight(c.Target, c.Weight)
	case "addMarker":
		return g.addMarker(c.Target, c.Role, c.Text, c.Public, c.Votes)
	case "removeMarker":
		return g.removeMarker(c.Target, c.Role, c.Text)
	case "openPoll":
		return g.openPoll(c.Text, c.Options, c.AllowDead)
	case "startVote":
		return g.startVote(c.Seconds)
	case "setVoteSpeed":
		return g.setVoteSpeed(c.Seconds)
	case "pauseVote":
		return g.pauseVote()
	case "closeVote":
		return g.closeVote(c.On)
	case "cancelVote":
		return g.cancelVote()
	case "restartVote":
		return g.restartVote()
	case "banish":
		return g.banish()
	case "execute":
		return g.execute(c.Target, c.Survives)
	case "exile":
		return g.exile(c.Target)
	case "removeTraveller":
		return g.removeTraveller(c.Target)
	case "gather":
		if g.phase == Night {
			return table.ErrPhase
		}
		g.table.Call()
		return nil
	case "end":
		return g.end(c.Side)
	case "unveil":
		return g.unveil(c.Target)
	}
	return table.ErrCommand
}
