package table

// View is the table as one person may see it.
type View struct {
	You    You          `json:"you"`
	Stage  Stage        `json:"stage"`
	Kind   string       `json:"kind"`
	People []PersonView `json:"people"`
	// Seats are the ids of the players in the order they sit. In the lobby there
	// are also empty seats, which have an empty id.
	Seats []string `json:"seats"`
	// SameView means that nobody turns the circle to their own seat.
	SameView bool        `json:"sameView,omitempty"`
	Spaces   []SpaceView `json:"spaces"`
	// Waiting are the ids of the players the game is waiting for.
	Waiting []string `json:"waiting,omitempty"`
	Game    any      `json:"game"`
}

type You struct {
	ID    string `json:"id"`
	Host  bool   `json:"host"`
	Leads bool   `json:"leads"`
	Space string `json:"space"`
}

type PersonView struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Host   bool   `json:"host,omitempty"`
	Online bool   `json:"online"`
	// Space is empty if the viewer must not know where the person is.
	Space string `json:"space,omitempty"`
}

type SpaceView struct {
	ID     string `json:"id"`
	Name   string `json:"name"`
	Open   bool   `json:"open,omitempty"`
	Locked bool   `json:"locked"`
}

// ViewFor builds the view for a person who must exist. It shares memory with
// the table, so it has to be encoded before anything changes.
func (t *Table) ViewFor(id string) View {
	viewer := t.Person(id)
	leads := t.Leads(viewer)
	v := View{
		You:   You{ID: viewer.ID, Host: viewer.Host, Leads: leads, Space: viewer.Space},
		Stage: t.stage, Kind: t.kind.ID, Seats: []string{}, SameView: t.sameView, Game: t.game.View(viewer),
	}
	for _, p := range t.people {
		pv := PersonView{ID: p.ID, Name: p.Name, Host: p.Host, Online: t.online(p.ID)}
		if leads || t.stage != Running || p.Space == viewer.Space || t.game.Sees(viewer, p) {
			pv.Space = p.Space
		}
		v.People = append(v.People, pv)
	}
	if t.stage == Running {
		v.Waiting = t.game.Waiting()
	}
	past := t.frozen
	if leads {
		past = nil
	}
	seats := t.seats
	if past != nil {
		seats = past.seats
	}
	for _, p := range t.around(seats) {
		if p != nil {
			v.Seats = append(v.Seats, p.ID)
		} else if t.stage == Lobby {
			v.Seats = append(v.Seats, "")
		}
	}
	for _, s := range t.spaces {
		if s.Hidden && !leads && viewer.Space != s.ID {
			continue
		}
		sv := SpaceView{ID: s.ID, Name: s.Name, Open: s.Open || s.Hidden, Locked: s.locked}
		if past != nil {
			sv.Locked = past.locked[s.ID]
		}
		v.Spaces = append(v.Spaces, sv)
	}
	return v
}
