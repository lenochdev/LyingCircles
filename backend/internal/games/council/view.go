package council

import "lyingcircles.com/internal/table"

type View struct {
	Phase Phase  `json:"phase,omitempty"`
	Chair string `json:"chair,omitempty"`
	// Office is proposed while people vote and elected after that.
	Office string `json:"office,omitempty"`
	Light  int    `json:"light"`
	Fog    int    `json:"fog"`
	// Powers come with each fog decree, empty for none.
	Powers []Power `json:"powers,omitempty"`
	Failed int     `json:"failed"`
	Pile   int     `json:"pile"`
	// Barred are those who cannot be proposed, only while that matters.
	Barred []string `json:"barred,omitempty"`
	Voters []string `json:"voters,omitempty"`
	// Vote is the viewer's own.
	Vote *bool `json:"vote,omitempty"`
	// Hand is only seen by the one who chooses from it.
	Hand []Decree `json:"hand,omitempty"`
	// CanVeto tells the office whether it can ask for a veto.
	CanVeto bool  `json:"canVeto,omitempty"`
	Power   Power `json:"power,omitempty"`
	// Targets are those the power can be used on.
	Targets []string `json:"targets,omitempty"`
	// Next are the decrees on top of the pile, only for a chair who peeks.
	Next []Decree `json:"next,omitempty"`
	Out  []string `json:"out,omitempty"`

	Role Role `json:"role,omitempty"`
	// Known are the roles the viewer knows besides the own, at the end all.
	Known map[string]Role `json:"known,omitempty"`
	// Checked are the factions the viewer has learned as chair.
	Checked map[string]Faction `json:"checked,omitempty"`

	Turns  []turn  `json:"turns,omitempty"`
	Winner Faction `json:"winner,omitempty"`
	Reason Reason  `json:"reason,omitempty"`
}

func (g *Game) View(viewer *table.Person) any {
	stage := g.table.Stage()
	if stage == table.Lobby {
		return View{}
	}
	me := g.player(viewer.ID)
	if me == nil {
		me = &player{} // somebody in the gallery, who has no role
	}
	powers := powersFor(len(g.players))
	v := View{
		Phase: g.phase, Light: g.light, Fog: g.fog, Powers: powers[:], Failed: g.failed, Pile: len(g.pile),
		Role: me.role, Known: g.known(me, stage == table.Ended || g.table.SeesAll(viewer)), Checked: me.knows,
		Turns: g.turns, Winner: g.winner, Reason: g.reason,
	}
	for _, p := range g.players {
		if p.out {
			v.Out = append(v.Out, p.id)
		}
		if g.phase == Nominate && g.barred(p) {
			v.Barred = append(v.Barred, p.id)
		}
		if _, voted := g.votes[p.id]; voted && g.phase == Vote {
			v.Voters = append(v.Voters, p.id)
		}
		if g.phase == Use && g.power != Peek && g.canTarget(p) {
			v.Targets = append(v.Targets, p.id)
		}
	}
	if stage == table.Ended {
		return v
	}
	v.Chair, v.Power = g.chair.id, g.power
	if g.office != nil {
		v.Office = g.office.id
	}
	switch {
	case g.phase == Vote:
		if yes, voted := g.votes[me.id]; voted {
			v.Vote = &yes
		}
	case g.phase == Discard && me == g.chair:
		v.Hand = g.hand
	case (g.phase == Enact || g.phase == Veto) && me == g.office:
		v.Hand = g.hand
		v.CanVeto = g.phase == Enact && g.fog >= vetoFrom && !g.refused
	case g.phase == Use && g.power == Peek && me == g.chair:
		v.Next = g.pile[:drawn]
	}
	return v
}

// known returns the roles somebody knows from the start, or all of them.
func (g *Game) known(me *player, all bool) map[string]Role {
	known := map[string]Role{}
	informed := me.role == Smuggler || me.role == Crow && crowKnows(len(g.players))
	for _, p := range g.players {
		if p != me && (all || informed && p.role != Pilot) {
			known[p.id] = p.role
		}
	}
	return known
}
