// Package script turns scripts of Blood on the Clocktower into role sets of
// Lying Circles, with every role in full.
//
// It brings no characters of its own along. A script names official
// characters by their id only, so what they are has to come from a Library:
// files that people give, as role sets or lists of characters, and the
// catalog of the server. A role set among the files brings the rules of the
// game as well.
package script

import (
	"bytes"
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"math"
	"net/url"
	"slices"
	"strings"

	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/text"
)

// Error is a mistake in a script or a file: in English for the command line,
// and as a message of the catalog for the page.
type Error struct {
	english string
	text    text.Text
}

func (e *Error) Error() string { return e.english }

// Text returns what the person reads on the page.
func (e *Error) Text() text.Text { return e.text }

func fail(t text.Text, format string, args ...any) *Error {
	return &Error{english: fmt.Sprintf(format, args...), text: t}
}

// TextOf returns what a person reads about err: the message of a mistake in a
// script, a file or a role set. It reports false for other errors.
func TextOf(err error) (text.Text, bool) {
	var se *Error
	if errors.As(err, &se) {
		return se.text, true
	}
	var te text.Error
	if errors.As(err, &te) {
		return te.Text(), true
	}
	return text.Text{}, false
}

// character is a character as Blood on the Clocktower scripts and lists of
// characters describe it. Its texts are in one language.
type character struct {
	ID                 string   `json:"id"`
	Name               string   `json:"name"`
	Team               string   `json:"team"`
	Ability            string   `json:"ability"`
	Image              links    `json:"image"`
	FirstNight         float64  `json:"firstNight"`
	FirstNightReminder string   `json:"firstNightReminder"`
	OtherNight         float64  `json:"otherNight"`
	OtherNightReminder string   `json:"otherNightReminder"`
	Reminders          []string `json:"reminders"`
	RemindersGlobal    []string `json:"remindersGlobal"`
	// Jinxes are what applies when the character meets another. Lists of
	// jinxes alone write them as jinx.
	Jinxes []jinx `json:"jinxes"`
	Jinx   []jinx `json:"jinx"`
}

// jinx is what applies when a character meets another one.
type jinx struct {
	ID     string `json:"id"`
	Reason string `json:"reason"`
}

func (c character) jinxes() []jinx { return append(slices.Clone(c.Jinxes), c.Jinx...) }

// hasJinxes reports whether the character says what its jinxes are, even
// that it has none.
func (c character) hasJinxes() bool { return c.Jinxes != nil || c.Jinx != nil }

// meta is the "_meta" entry of a script.
type meta struct {
	Name       string   `json:"name"`
	Author     string   `json:"author"`
	Bootlegger []string `json:"bootlegger"`
	FirstNight []string `json:"firstNight"`
	OtherNight []string `json:"otherNight"`
}

// links is the image of a character: one link or a list of them.
type links []string

func (l *links) UnmarshalJSON(data []byte) error {
	var one string
	if err := json.Unmarshal(data, &one); err == nil {
		*l = links{one}
		return nil
	}
	var many []string
	if err := json.Unmarshal(data, &many); err != nil {
		return errors.New("image must be a link or a list of links")
	}
	*l = many
	return nil
}

// known is a role that a library knows, with the id of its group: a team for
// characters, a group of a role set otherwise. Night positions are those of
// role sets: ten times those of lists of characters, so that the steps of a
// night can go in between.
type known struct {
	group string
	role  roleset.Role
}

// Library holds what files and the catalog of the server say about roles: the
// roles, their groups, the pair rules between them and the steps of the night
// that belong to no role, and the rules of the last role set among the files.
// Later files win.
type Library struct {
	roles  map[string]known
	groups map[string]roleset.Group
	// order is the order of the groups, as the files bring them.
	order []string
	pairs map[[2]string]text.Text
	steps map[string]roleset.NightStep
	// stepOrder is the order of the steps, as the files bring them.
	stepOrder []string
	// rules is the last role set among the files, with the fields it gives.
	rules *rules
	// firstNight and otherNight are the order of the nights that the last file
	// with one gives, as lists of ids.
	firstNight, otherNight []string
	// pairsGiven and nightGiven tell whether a file says what the jinxes are,
	// even that there are none, and what the order of the nights is. The
	// catalog of the server does not count: people bring both themselves.
	pairsGiven, nightGiven bool
}

// rules is a role set whose rules a converted set takes over: those of its
// fields that its file gives.
type rules struct {
	set   *roleset.Set
	given map[string]bool
}

func (r *rules) has(field string) bool { return r != nil && r.given[field] }

// NewLibrary returns an empty library.
func NewLibrary() *Library {
	return &Library{
		roles:  map[string]known{},
		groups: map[string]roleset.Group{},
		pairs:  map[[2]string]text.Text{},
		steps:  map[string]roleset.NightStep{},
	}
}

// Add reads a file of roles, jinxes or the night order, in one of four forms:
//
//   - a role set of Lying Circles, which brings its roles and the rules of the
//     game: its words, rules, sides, introduction, setup, special rules and
//     impairments, as far as it gives them, and its pair rules and nights;
//   - a JSON array of characters as in scripts, with texts in one language,
//     or of jinxes alone: {"id": …, "jinx": [{"id": …, "reason": …}]};
//   - an object as the catalog that Lying Circles used to bring along, with
//     texts in English and German;
//   - an object with the order of the nights alone, as lists of ids:
//     {"firstNight": […], "otherNight": […]}.
func (l *Library) Add(raw []byte) error {
	raw = bytes.TrimSpace(raw)
	switch {
	case len(raw) > 0 && raw[0] == '[':
		return l.addCharacters(raw)
	case len(raw) > 0 && raw[0] == '{':
		var fields map[string]json.RawMessage
		if err := json.Unmarshal(raw, &fields); err != nil {
			return fail(text.Key("server.script.badFile"), "a file of roles must be a role set or a list of characters: %v", err)
		}
		roles, hasRoles := fields["roles"]
		if roles = bytes.TrimSpace(roles); len(roles) > 0 && roles[0] == '{' {
			return l.addCatalog(raw)
		}
		if _, first := fields["firstNight"]; !hasRoles && first {
			return l.addNightOrder(raw)
		}
		if _, other := fields["otherNight"]; !hasRoles && other {
			return l.addNightOrder(raw)
		}
		s, err := roleset.Parse(raw)
		if err != nil {
			return err
		}
		l.AddSet(s)
		given := map[string]bool{}
		for field := range fields {
			given[field] = true
		}
		l.rules = &rules{set: s, given: given}
		l.pairsGiven = l.pairsGiven || given["pairRules"]
		l.nightGiven = l.nightGiven || len(s.NightSteps) > 0 ||
			slices.ContainsFunc(s.Roles, func(r roleset.Role) bool { return r.FirstNight > 0 || r.OtherNights > 0 })
		return nil
	default:
		return fail(text.Key("server.script.badFile"), "a file of roles must be a role set or a list of characters")
	}
}

// AddSet adds the groups, roles, pair rules and night steps of a set, such as
// the catalog of the server, but not its rules.
func (l *Library) AddSet(s *roleset.Set) {
	for _, g := range s.Groups {
		if _, ok := l.groups[g.ID]; !ok {
			l.order = append(l.order, g.ID)
		}
		l.groups[g.ID] = g
	}
	for _, r := range s.Roles {
		l.roles[r.ID] = known{r.Group, r}
	}
	for _, p := range s.PairRules {
		l.pairs[pair(p.Roles[0], p.Roles[1])] = p.Text
	}
	for _, n := range s.NightSteps {
		l.addStep(n)
	}
}

func (l *Library) addStep(n roleset.NightStep) {
	if _, ok := l.steps[n.ID]; !ok {
		l.stepOrder = append(l.stepOrder, n.ID)
	}
	l.steps[n.ID] = n
}

// addCharacters reads a list of characters or jinxes. It may be a script: its
// ids are left out, and its "_meta" entry gives the order of the nights if it
// has one.
func (l *Library) addCharacters(raw []byte) error {
	var list []json.RawMessage
	if err := json.Unmarshal(raw, &list); err != nil {
		return fail(text.Key("server.script.badCharacters").With("detail", err.Error()), "the characters of the file: %v", err)
	}
	for i, item := range list {
		if item = bytes.TrimSpace(item); len(item) == 0 || item[0] != '{' {
			continue
		}
		var c character
		if err := json.Unmarshal(item, &c); err != nil {
			var m struct {
				ID string `json:"id"`
				meta
			}
			if json.Unmarshal(item, &m) == nil && m.ID == "_meta" {
				l.setNightOrder(m.FirstNight, m.OtherNight)
				continue
			}
			detail := fmt.Sprintf("entry %d: %v", i+1, err)
			return fail(text.Key("server.script.badCharacters").With("detail", detail), "the characters of the file: %s", detail)
		}
		id := normalizeID(c.ID)
		if id == "" || id == "meta" {
			continue
		}
		l.pairsGiven = l.pairsGiven || c.hasJinxes()
		for _, j := range c.jinxes() {
			if other := normalizeID(j.ID); other != "" && other != id && strings.TrimSpace(j.Reason) != "" {
				l.pairs[pair(id, other)] = text.Same(strings.TrimSpace(j.Reason))
			}
		}
		if team := normalizeTeam(c.Team); team != "" {
			l.roles[id] = known{team, c.role(id, roleset.Role{})}
			l.nightGiven = l.nightGiven || c.FirstNight > 0 || c.OtherNight > 0
		}
	}
	return nil
}

// addNightOrder reads the order of the nights alone.
func (l *Library) addNightOrder(raw []byte) error {
	var order struct {
		FirstNight []string `json:"firstNight"`
		OtherNight []string `json:"otherNight"`
	}
	if err := json.Unmarshal(raw, &order); err != nil {
		return fail(text.Key("server.script.badNightOrder").With("detail", err.Error()), "the night order of the file: %v", err)
	}
	l.setNightOrder(order.FirstNight, order.OtherNight)
	return nil
}

// setNightOrder keeps the lists of a night order that a file gives.
func (l *Library) setNightOrder(first, other []string) {
	if first != nil {
		l.firstNight = first
	}
	if other != nil {
		l.otherNight = other
	}
	l.nightGiven = l.nightGiven || first != nil || other != nil
}

// catalog is the form of the catalog that Lying Circles used to bring along.
type catalog struct {
	Roles map[string]struct {
		ID          string            `json:"id"`
		Team        string            `json:"team"`
		Image       []string          `json:"image"`
		Max         int               `json:"max"`
		FirstNight  int               `json:"firstNight"`
		OtherNights int               `json:"otherNights"`
		Locales     map[string]locale `json:"locales"`
	} `json:"roles"`
	Jinxes []struct {
		Roles   [2]string         `json:"roles"`
		Reasons map[string]string `json:"reasons"`
	} `json:"jinxes"`
	NightInfo map[string]struct {
		ID          string `json:"id"`
		FirstNight  int    `json:"firstNight"`
		OtherNights int    `json:"otherNights"`
		MinPlayers  int    `json:"minPlayers"`
		Locales     map[string]struct {
			Name      string `json:"name"`
			FirstHint string `json:"firstHint"`
			OtherHint string `json:"otherHint"`
		} `json:"locales"`
	} `json:"nightInfo"`
}

type locale struct {
	Name               string   `json:"name"`
	Ability            string   `json:"ability"`
	FirstNightReminder string   `json:"firstNightReminder"`
	OtherNightReminder string   `json:"otherNightReminder"`
	Reminders          []string `json:"reminders"`
	RemindersGlobal    []string `json:"remindersGlobal"`
}

func (l *Library) addCatalog(raw []byte) error {
	var c catalog
	if err := json.Unmarshal(raw, &c); err != nil {
		return fail(text.Key("server.script.badCharacters").With("detail", err.Error()), "the characters of the file: %v", err)
	}
	keys := make([]string, 0, len(c.Roles))
	for key := range c.Roles {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	for _, key := range keys {
		r := c.Roles[key]
		id, team := normalizeID(cmp.Or(r.ID, key)), normalizeTeam(r.Team)
		if id == "" || team == "" {
			continue
		}
		en, de := r.Locales["en"], r.Locales["de"]
		l.nightGiven = l.nightGiven || r.FirstNight > 0 || r.OtherNights > 0
		l.roles[id] = known{team, roleset.Role{
			ID:                 id,
			Name:               cmp.Or(both(en.Name, de.Name), text.Same(id)),
			Ability:            both(en.Ability, de.Ability),
			Max:                r.Max,
			FirstNight:         r.FirstNight,
			OtherNights:        r.OtherNights,
			FirstNightReminder: both(en.FirstNightReminder, de.FirstNightReminder),
			OtherNightReminder: both(en.OtherNightReminder, de.OtherNightReminder),
			Reminders:          bothList(en.Reminders, de.Reminders),
			RemindersGlobal:    bothList(en.RemindersGlobal, de.RemindersGlobal),
			Image:              slices.Clone(r.Image),
		}}
	}
	l.pairsGiven = l.pairsGiven || c.Jinxes != nil
	l.nightGiven = l.nightGiven || len(c.NightInfo) > 0
	for _, j := range c.Jinxes {
		if a, b := normalizeID(j.Roles[0]), normalizeID(j.Roles[1]); a != "" && b != "" && a != b {
			if t := both(j.Reasons["en"], j.Reasons["de"]); !t.IsZero() {
				l.pairs[pair(a, b)] = t
			}
		}
	}
	keys = keys[:0]
	for key := range c.NightInfo {
		keys = append(keys, key)
	}
	slices.Sort(keys)
	for _, key := range keys {
		n := c.NightInfo[key]
		id := normalizeID(cmp.Or(n.ID, key))
		en, de := n.Locales["en"], n.Locales["de"]
		if id == "" || both(en.Name, de.Name).IsZero() {
			continue
		}
		l.addStep(roleset.NightStep{
			ID:          id,
			Name:        both(en.Name, de.Name),
			FirstNight:  n.FirstNight,
			OtherNights: n.OtherNights,
			FirstHint:   both(en.FirstHint, de.FirstHint),
			OtherHint:   both(en.OtherHint, de.OtherHint),
			MinPlayers:  n.MinPlayers,
		})
	}
	return nil
}

// role is the character as a role of a set, over what base says about it.
// A text that the character repeats in English keeps the translation of base.
func (c character) role(id string, base roleset.Role) roleset.Role {
	r := base
	r.ID = id
	r.Name = custom(c.Name, base.Name)
	if r.Name.IsZero() {
		r.Name = text.Same(id)
	}
	r.Ability = custom(c.Ability, base.Ability)
	r.FirstNightReminder = custom(c.FirstNightReminder, base.FirstNightReminder)
	r.OtherNightReminder = custom(c.OtherNightReminder, base.OtherNightReminder)
	r.Reminders = customList(c.Reminders, base.Reminders)
	r.RemindersGlobal = customList(c.RemindersGlobal, base.RemindersGlobal)
	if len(c.Image) > 0 {
		r.Image = slices.Clone(c.Image)
	}
	if c.FirstNight > 0 {
		r.FirstNight = int(math.Round(c.FirstNight * 10))
	}
	if c.OtherNight > 0 {
		r.OtherNights = int(math.Round(c.OtherNight * 10))
	}
	return r
}

// Script is a script of Blood on the Clocktower, read but not yet converted.
type Script struct {
	meta     meta
	fallback string
	entries  []entry
}

// entry is a character of a script, once for each id.
type entry struct {
	// raw is the id as the script writes it, id as roles have it.
	raw, id string
	c       character
}

// Parse reads a script. fallback names the set if the script does not, such
// as the name of its file.
func Parse(raw []byte, fallback string) (*Script, error) {
	var list []json.RawMessage
	if err := json.Unmarshal(raw, &list); err != nil {
		return nil, fail(text.Key("server.script.notScript"), "a script is a JSON array: %v", err)
	}
	s := &Script{fallback: strings.TrimSpace(fallback)}
	seen := map[string]bool{}
	for i, item := range list {
		var c character
		if err := json.Unmarshal(item, &c.ID); err != nil {
			var peek struct {
				ID string `json:"id"`
			}
			if err := json.Unmarshal(item, &peek); err != nil {
				return nil, fail(text.Key("server.script.badEntry").With("n", i+1), "entry %d of the script: %v", i+1, err)
			}
			if peek.ID == "_meta" {
				if err := json.Unmarshal(item, &s.meta); err != nil {
					return nil, fail(text.Key("server.script.badEntry").With("n", i+1), "_meta of the script: %v", err)
				}
				continue
			}
			if err := json.Unmarshal(item, &c); err != nil {
				return nil, fail(text.Key("server.script.badEntry").With("n", i+1), "character %q in the script: %v", peek.ID, err)
			}
		}
		id := normalizeID(c.ID)
		switch {
		case id == "":
			return nil, fail(text.Key("server.script.noID").With("n", i+1), "entry %d of the script has no id", i+1)
		case strings.TrimSpace(c.Team) != "" && normalizeTeam(c.Team) == "":
			return nil, fail(text.Key("server.script.unknownTeam").With("id", c.ID).With("team", c.Team),
				"character %q has an unknown team %q", c.ID, c.Team)
		case seen[id]:
			continue
		}
		seen[id] = true
		s.entries = append(s.entries, entry{strings.TrimSpace(c.ID), id, c})
	}
	if len(s.entries) == 0 {
		return nil, fail(text.Key("server.script.noCharacters"), "the script has no characters")
	}
	return s, nil
}

// Name is the name of the set: that of the script, else the fallback, else
// "Script".
func (s *Script) Name() string {
	return cmp.Or(strings.TrimSpace(s.meta.Name), s.fallback, "Script")
}

// Role is a role of a script as the page lists it: whether the script or the
// library says what it is.
type Role struct {
	ID    string    `json:"id"`
	Name  text.Text `json:"name"`
	Found bool      `json:"found"`
}

// Roles lists the roles of the script in its order, and which of them are
// known.
func (s *Script) Roles(lib *Library) []Role {
	out := make([]Role, 0, len(s.entries))
	for _, e := range s.entries {
		base, inLibrary := lib.roles[e.id]
		name := custom(e.c.Name, base.role.Name)
		if name.IsZero() {
			name = text.Same(e.raw)
		}
		out = append(out, Role{ID: e.id, Name: name, Found: inLibrary || normalizeTeam(e.c.Team) != ""})
	}
	return out
}

// PairRulesGiven reports whether the script or a file says what the jinxes of
// the characters are, even that there are none. A script needs it to be
// converted.
func (s *Script) PairRulesGiven(lib *Library) bool {
	return lib.pairsGiven || slices.ContainsFunc(s.entries, func(e entry) bool { return e.c.hasJinxes() })
}

// NightOrderGiven reports whether the script or a file gives the order of the
// nights: as lists, or as night positions of roles or steps. A script needs it
// to be converted.
func (s *Script) NightOrderGiven(lib *Library) bool {
	return lib.nightGiven || s.meta.FirstNight != nil || s.meta.OtherNight != nil
}

// Options are what can be said about a conversion besides the script.
type Options struct {
	// NoImages leaves out the pictures that the characters link, so that the
	// roles show their icons.
	NoImages bool
}

// Convert turns the script into a role set with every role in full, so that
// it needs no catalog on the server. Characters that the script names by their
// id only come from lib. It fails unless the server would take the set.
func (s *Script) Convert(lib *Library, opts Options) (*roleset.Set, error) {
	var roles []roleset.Role
	pairs := map[[2]string]text.Text{}
	var missing []string
	for _, e := range s.entries {
		base, inLibrary := lib.roles[e.id]
		group := normalizeTeam(e.c.Team)
		if group == "" && inLibrary {
			group = base.group
		}
		if group == "" {
			missing = append(missing, e.raw)
			continue
		}
		r := e.c.role(e.id, base.role)
		r.Group = group
		roles = append(roles, r)
		for _, j := range e.c.jinxes() {
			if other := normalizeID(j.ID); other != "" && other != e.id && strings.TrimSpace(j.Reason) != "" {
				pairs[pair(e.id, other)] = custom(j.Reason, pairs[pair(e.id, other)])
			}
		}
	}
	if len(missing) > 0 {
		ids := strings.Join(missing, ", ")
		return nil, fail(text.Key("server.script.missing").With("ids", ids),
			"the script names characters without saying what they are: %s", ids)
	}
	if !s.PairRulesGiven(lib) {
		return nil, fail(text.Key("server.script.noPairRules"), "no file says what the jinxes of the characters are, not even that there are none")
	}
	if !s.NightOrderGiven(lib) {
		return nil, fail(text.Key("server.script.noNightOrder"), "no file gives the order of the nights")
	}

	for i := range roles {
		r := &roles[i]
		r.Image = webLinks(r.Image)
		if opts.NoImages {
			r.Image = nil
		}
		if len(r.Image) == 0 && r.Icon == "" {
			r.Icon = roleset.DefaultIcon(r.ID)
		}
		if app, ok := behaviour[r.ID]; ok && len(r.Modifiers) == 0 && !r.SecretVotes && !r.LeadersNominable {
			r.Modifiers, r.SecretVotes, r.LeadersNominable = app.modifiers, app.secretVotes, app.leadersNominable
		}
	}

	steps := lib.nightSteps()
	var first, other []nightEntry
	for i := range steps {
		n := &steps[i]
		first = append(first, nightEntry{n.ID, n.FirstNight, &n.FirstNight})
		other = append(other, nightEntry{n.ID, n.OtherNights, &n.OtherNights})
	}
	for i := range roles {
		r := &roles[i]
		first = append(first, nightEntry{r.ID, r.FirstNight, &r.FirstNight})
		other = append(other, nightEntry{r.ID, r.OtherNights, &r.OtherNights})
	}
	firstList, otherList := s.meta.FirstNight, s.meta.OtherNight
	if firstList == nil {
		firstList = lib.firstNight
	}
	if otherList == nil {
		otherList = lib.otherNight
	}
	orderNight(firstList, first)
	orderNight(otherList, other)
	steps = slices.DeleteFunc(steps, func(n roleset.NightStep) bool { return n.FirstNight == 0 && n.OtherNights == 0 })

	present := map[string]int{}
	for _, r := range roles {
		present[r.Group] += r.Limit()
	}
	groups := lib.groupsOf(present)

	for p, t := range lib.pairs {
		if _, ok := pairs[p]; !ok {
			pairs[p] = t
		}
	}
	inScript := map[string]bool{}
	for _, r := range roles {
		inScript[r.ID] = true
	}
	var pairRules []roleset.PairRule
	for p, t := range pairs {
		if inScript[p[0]] && inScript[p[1]] {
			pairRules = append(pairRules, roleset.PairRule{Roles: p, Text: t})
		}
	}
	slices.SortFunc(pairRules, func(a, b roleset.PairRule) int {
		return cmp.Or(strings.Compare(a.Roles[0], b.Roles[0]), strings.Compare(a.Roles[1], b.Roles[1]))
	})

	rs := lib.rules
	var special []text.Text
	if rs.has("specialRules") {
		special = slices.Clone(rs.set.SpecialRules)
	}
	for _, rule := range s.meta.Bootlegger {
		if rule = strings.TrimSpace(rule); rule != "" {
			special = append(special, text.Same(rule))
		}
	}

	name := s.Name()
	author := strings.TrimSpace(s.meta.Author)
	about := text.Text{En: "A converted script.", De: "Ein umgewandeltes Skript."}
	if author != "" {
		about = text.Text{En: "Script by " + author + ".", De: "Skript von " + author + "."}
	}
	set := &roleset.Set{
		ID:           cmp.Or(slugify(name), "script"),
		Name:         text.Same(name),
		Text:         about,
		Intro:        intro,
		Author:       author,
		SpecialRules: special,
		PairRules:    pairRules,
		NightSteps:   steps,
		Words:        words,
		Rules: &roleset.Rules{
			Vote:         roleset.Nominations,
			GhostVote:    true,
			Talks:        true,
			Travellers:   true,
			Clockwise:    true,
			VoteSeconds:  3,
			Bluffs:       true,
			NominateDead: true,
		},
		Sides:       map[roleset.Side]text.Text{roleset.Good: {En: "Good", De: "Gut"}, roleset.Evil: {En: "Evil", De: "Böse"}},
		Groups:      groups,
		Setup:       setup(setupTable, present, groups),
		Roles:       roles,
		Impairments: []text.Text{{En: "Poisoned", De: "Vergiftet"}, {En: "Drunk", De: "Betrunken"}},
	}
	if rs.has("intro") {
		set.Intro = rs.set.Intro
	}
	if rs.has("words") {
		set.Words = rs.set.Words
	}
	if rs.has("rules") {
		r := *rs.set.Rules
		set.Rules = &r
	}
	if rs.has("sides") {
		set.Sides = rs.set.Sides
	}
	if rs.has("impairments") {
		set.Impairments = slices.Clone(rs.set.Impairments)
	}
	if rs.has("setup") {
		set.Setup = setup(rs.set.Setup, present, groups)
	}
	if err := check(set); err != nil {
		return nil, err
	}
	return set, nil
}

// check fails unless the server would take the set.
func check(set *roleset.Set) error {
	raw, err := json.Marshal(set)
	if err != nil {
		return err
	}
	if _, err := roleset.Parse(raw); err != nil {
		detail, ok := TextOf(err)
		if !ok {
			detail = text.Same(err.Error())
		}
		return fail(text.Key("server.script.notAccepted").With("detail", detail),
			"the server would not take the role set: %s", detail)
	}
	return nil
}

// groupsOf returns the groups of the roles present: the teams in their order,
// all four teams of players as soon as one of them is there, and then the
// other groups in the order of the files. A group that the library knows
// replaces the team of the same id.
func (l *Library) groupsOf(present map[string]int) []roleset.Group {
	players := false
	for _, team := range teamOrder {
		players = players || (teamGroups[team].Kind == roleset.GroupNormal && present[team] > 0)
	}
	var out []roleset.Group
	seen := map[string]bool{}
	add := func(id string) {
		g, ok := l.groups[id]
		if !ok {
			g, ok = teamGroups[id]
		}
		if ok && !seen[id] {
			seen[id] = true
			out = append(out, g)
		}
	}
	for _, team := range teamOrder {
		if present[team] > 0 || (players && teamGroups[team].Kind == roleset.GroupNormal) {
			add(team)
		}
	}
	for _, id := range l.order {
		if present[id] > 0 {
			add(id)
		}
	}
	return out
}

// teamOrder is the order of the teams in a set.
var teamOrder = []string{"townsfolk", "outsider", "minion", "demon", "traveller", "fabled", "loric"}

// teamGroups are the groups of the teams.
var teamGroups = map[string]roleset.Group{
	"townsfolk": {ID: "townsfolk", Name: text.Text{En: "Townsfolk", De: "Bürger"}, Side: roleset.Good},
	"outsider":  {ID: "outsider", Name: text.Text{En: "Outsiders", De: "Außenseiter"}, Side: roleset.Good},
	"minion":    {ID: "minion", Name: text.Text{En: "Minions", De: "Schergen"}, Side: roleset.Evil},
	"demon":     {ID: "demon", Name: text.Text{En: "Demons", De: "Dämonen"}, Side: roleset.Evil},
	"traveller": {ID: "traveller", Name: text.Text{En: "Travellers", De: "Reisende"}, Kind: roleset.GroupTraveller},
	"fabled":    {ID: "fabled", Name: text.Text{En: "Fabled", De: "Fabelwesen"}, Kind: roleset.GroupGlobal},
	"loric":     {ID: "loric", Name: text.Text{En: "Loric", De: "Legenden"}, Kind: roleset.GroupGlobal},
}

func normalizeTeam(team string) string {
	switch t := strings.ToLower(strings.TrimSpace(team)); t {
	case "traveler":
		return "traveller"
	default:
		if _, ok := teamGroups[t]; ok {
			return t
		}
		return ""
	}
}

// setupTable is how many characters of each team a game has, by the number of
// players.
var setupTable = map[int]map[string]int{
	5:  {"townsfolk": 3, "outsider": 0, "minion": 1, "demon": 1},
	6:  {"townsfolk": 3, "outsider": 1, "minion": 1, "demon": 1},
	7:  {"townsfolk": 5, "outsider": 0, "minion": 1, "demon": 1},
	8:  {"townsfolk": 5, "outsider": 1, "minion": 1, "demon": 1},
	9:  {"townsfolk": 5, "outsider": 2, "minion": 1, "demon": 1},
	10: {"townsfolk": 7, "outsider": 0, "minion": 2, "demon": 1},
	11: {"townsfolk": 7, "outsider": 1, "minion": 2, "demon": 1},
	12: {"townsfolk": 7, "outsider": 2, "minion": 2, "demon": 1},
	13: {"townsfolk": 9, "outsider": 0, "minion": 3, "demon": 1},
	14: {"townsfolk": 9, "outsider": 1, "minion": 3, "demon": 1},
	15: {"townsfolk": 9, "outsider": 2, "minion": 3, "demon": 1},
}

// setup is the part of a table of setups that the roles present are enough
// for, among the groups of the set. Groups that are not in the set may only
// have none.
func setup(table map[int]map[string]int, present map[string]int, groups []roleset.Group) map[int]map[string]int {
	out := map[int]map[string]int{}
	for players, counts := range table {
		fits := map[string]int{}
		for group, n := range counts {
			in := slices.ContainsFunc(groups, func(g roleset.Group) bool { return g.ID == group && g.Kind == roleset.GroupNormal })
			switch {
			case in && present[group] >= n:
				fits[group] = n
			case n == 0:
			default:
				fits = nil
			}
			if fits == nil {
				break
			}
		}
		if fits != nil {
			out[players] = fits
		}
	}
	return out
}

// behaviour is what some characters do in the app by themselves: switch on
// modifiers while in play, keep the votes secret, or let the players nominate
// the game masters. A role that a file gives one of these already keeps its
// own.
var behaviour = map[string]struct {
	modifiers        []string
	secretVotes      bool
	leadersNominable bool
}{
	"gardener":     {modifiers: []string{roleset.ByHand}},
	"tor":          {modifiers: []string{roleset.HideRoles, roleset.HideSides}},
	"pope":         {modifiers: []string{roleset.RepeatRoles}},
	"organgrinder": {secretVotes: true},
	"atheist":      {leadersNominable: true},
}

// nightSteps are the steps of the night that belong to no character: those
// of the files, and else four in words of their own. Those have no place in
// the night: only the files give it, and a step without one is left out.
func (l *Library) nightSteps() []roleset.NightStep {
	steps := []roleset.NightStep{
		{ID: "dusk", Name: text.Text{En: "Dusk", De: "Abenddämmerung"},
			FirstHint: text.Text{En: "Everybody closes their eyes.", De: "Alle schließen die Augen."},
			OtherHint: text.Text{En: "Everybody closes their eyes.", De: "Alle schließen die Augen."}},
		{ID: "minioninfo", Name: text.Text{En: "Minions learn their team", De: "Die Schergen erfahren ihr Team"}, MinPlayers: 7,
			FirstHint: text.Text{
				En: "With 7 or more players, the Minions learn who the Demon is and who the other Minions are.",
				De: "Ab 7 Personen erfahren die Schergen, wer der Dämon ist und wer die anderen Schergen sind.",
			}},
		{ID: "demoninfo", Name: text.Text{En: "The Demon learns its team", De: "Der Dämon erfährt sein Team"}, MinPlayers: 7,
			FirstHint: text.Text{
				En: "With 7 or more players, the Demon learns its Minions and three good characters not in play to bluff with.",
				De: "Ab 7 Personen erfährt der Dämon seine Schergen und drei gute Charaktere, die nicht im Spiel sind, zum Bluffen.",
			}},
		{ID: "dawn", Name: text.Text{En: "Dawn", De: "Morgendämmerung"},
			FirstHint: text.Text{En: "Wait a few seconds, then everybody wakes up.", De: "Warte ein paar Sekunden, dann wachen alle auf."},
			OtherHint: text.Text{En: "Wait a few seconds, then everybody wakes up.", De: "Warte ein paar Sekunden, dann wachen alle auf."}},
	}
	for i, d := range steps {
		if n, ok := l.steps[d.ID]; ok {
			steps[i] = n
		}
	}
	for _, id := range l.stepOrder {
		if !slices.ContainsFunc(steps, func(n roleset.NightStep) bool { return n.ID == id }) {
			steps = append(steps, l.steps[id])
		}
	}
	return steps
}

// nightEntry is a role or another step of a night while its order is worked out.
type nightEntry struct {
	id string
	// order is where the files or the script put it, 0 for nowhere.
	order int
	// place gets its position: 10, 20, 30, ... or 0 if it sleeps.
	place *int
}

// stepAliases are other ids that lists of the night give the steps.
var stepAliases = map[string]string{"minion": "minioninfo", "demon": "demoninfo"}

// orderNight numbers the entries of a night. Those on the list of the script
// come in its order. Every other entry with a number goes before the first one
// with a larger number, which is where it would be without the list. Entries
// without a number sleep. Dusk always comes first.
func orderNight(list []string, entries []nightEntry) {
	byID := map[string]int{}
	for i, e := range entries {
		*e.place = 0
		if id := normalizeID(e.id); byID[id] == 0 {
			byID[id] = i + 1
		}
	}
	var night []int
	listed := make([]bool, len(entries))
	for _, id := range list {
		id = normalizeID(id)
		if alias, ok := stepAliases[id]; ok && byID[id] == 0 {
			id = alias
		}
		if i := byID[id] - 1; i >= 0 && !listed[i] {
			listed[i] = true
			night = append(night, i)
		}
	}
	var rest []int
	for i, e := range entries {
		if !listed[i] && e.order > 0 {
			rest = append(rest, i)
		}
	}
	slices.SortStableFunc(rest, func(a, b int) int { return cmp.Compare(entries[a].order, entries[b].order) })
	for _, i := range rest {
		at := slices.IndexFunc(night, func(j int) bool { return entries[j].order > entries[i].order })
		if at < 0 {
			at = len(night)
		}
		night = slices.Insert(night, at, i)
	}
	if at := slices.IndexFunc(night, func(i int) bool { return entries[i].id == "dusk" }); at > 0 {
		dusk := night[at]
		night = slices.Insert(slices.Delete(night, at, at+1), 0, dusk)
	}
	for n, i := range night {
		*entries[i].place = (n + 1) * 10
	}
}

// normalizeID turns the ids of characters into those of roles: "lamp_wick"
// and "Lamp Wick" become "lampwick".
func normalizeID(s string) string {
	var b strings.Builder
	for _, r := range strings.ToLower(strings.TrimSpace(s)) {
		if (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		}
	}
	return b.String()
}

func pair(a, b string) [2]string {
	if a > b {
		a, b = b, a
	}
	return [2]string{a, b}
}

// both is a text in English and German. A text in one language only is shown
// in every language.
func both(en, de string) text.Text {
	en, de = strings.TrimSpace(en), strings.TrimSpace(de)
	if en == "" || en == de {
		return text.Same(de)
	}
	return text.Text{En: en, De: de}
}

// bothList pairs the English and German texts of a list. They must match one
// by one, otherwise only the English ones are used.
func bothList(en, de []string) []text.Text {
	if len(en) == 0 {
		en, de = de, nil
	}
	var out []text.Text
	for i, s := range en {
		t := text.Same(s)
		if len(de) == len(en) {
			t = both(s, de[i])
		}
		out = append(out, t)
	}
	return out
}

// custom is what a script says instead of base, in the language it is written
// in. A script that repeats the English text of base keeps its translation.
func custom(s string, base text.Text) text.Text {
	s = strings.TrimSpace(s)
	if s == "" || s == base.En {
		return base
	}
	return text.Same(s)
}

// customList is like custom for a list of texts.
func customList(list []string, base []text.Text) []text.Text {
	if len(list) == 0 {
		return slices.Clone(base)
	}
	out := make([]text.Text, len(list))
	for i, s := range list {
		var b text.Text
		if i < len(base) {
			b = base[i]
		}
		out[i] = custom(s, b)
	}
	return out
}

// webLinks keeps the links that lead to pictures on the web, as many as a role
// may have.
func webLinks(list []string) []string {
	var out []string
	for _, l := range list {
		l = strings.TrimSpace(l)
		if u, err := url.Parse(l); err == nil && (u.Scheme == "https" || u.Scheme == "http") && u.Host != "" && len(out) < 3 {
			out = append(out, l)
		}
	}
	return out
}

func slugify(s string) string {
	var b strings.Builder
	dash := false
	for _, r := range strings.ToLower(strings.TrimSpace(s)) {
		word := map[rune]string{'ä': "ae", 'ö': "oe", 'ü': "ue", 'ß': "ss"}[r]
		switch {
		case (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9'):
			word = string(r)
		case word == "":
			if b.Len() > 0 && !dash {
				b.WriteByte('-')
				dash = true
			}
			continue
		}
		b.WriteString(word)
		dash = false
	}
	return strings.TrimRight(b.String(), "-")
}

// intro and words are those of a converted set unless a role set among the
// files gives its own.
var (
	intro = text.Text{
		En: "A Demon walks among the townsfolk. Good wins when the Demon is executed. Evil wins when only two players remain alive.",
		De: "Ein Dämon wandelt unter den Bürgern. Gut gewinnt, wenn der Dämon hingerichtet wird. Böse gewinnt, sobald nur noch zwei Personen leben.",
	}
	words = roleset.Words{
		Hall: text.Text{En: "Town Square", De: "Dorfplatz"},
		Rooms: []text.Text{
			{En: "Tavern", De: "Taverne"}, {En: "Library", De: "Bibliothek"}, {En: "Clocktower", De: "Glockenturm"},
			{En: "Graveyard", De: "Friedhof"}, {En: "Mill", De: "Mühle"}, {En: "Garden", De: "Garten"},
		},
		Chamber:  text.Text{En: "Cottage", De: "Kammer"},
		Alive:    text.Text{En: "alive", De: "lebendig"},
		Dead:     text.Text{En: "dead", De: "tot"},
		Kill:     text.Text{En: "Kill", De: "Töten"},
		Revive:   text.Text{En: "Revive", De: "Wiederbeleben"},
		Banish:   text.Text{En: "execute", De: "hinrichten"},
		Banished: text.Text{En: "executed", De: "hingerichtet"},
	}
)
