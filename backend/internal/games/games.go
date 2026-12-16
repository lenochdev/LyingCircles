// Package games lists everything people can play. A new game needs a package
// with its rules, a view in the frontend and an entry here.
package games

import (
	"lyingcircles.com/internal/games/carriages"
	"lyingcircles.com/internal/games/council"
	"lyingcircles.com/internal/games/led"
	"lyingcircles.com/internal/games/wordspy"
	"lyingcircles.com/internal/roleset"
	"lyingcircles.com/internal/table"
)

// All returns every kind of game. A new room starts with the first one.
func All() []*table.Kind {
	var kinds []*table.Kind
	for _, set := range roleset.Builtin() {
		kinds = append(kinds, led.Kind(set))
	}
	return append(kinds, wordspy.Kind(), carriages.Kind(), council.Kind())
}
