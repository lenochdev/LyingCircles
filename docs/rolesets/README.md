# Role sets

A role set is a game with a game master for Lying Circles, written as one JSON
file: its roles and groups, its rules, its night order and the words of its
world. The built-in games (_The Unlit Observatory_, _Vampires_, _Mafia_)
are role sets as well, see `backend/internal/roleset/*.json`.

There are two ways to use one:

- **In the lobby**, the host loads a role set as a JSON file where the game is
  chosen. It lasts as long as the room.
- **As the operator of a server**, you put role sets into the **catalog** of
  the server, which every game can draw on, see [The catalog of a
  server](#the-catalog-of-a-server).

The server brings no roles of other games along. Whatever a role set has, its
author wrote or brought along.

[`roleset.schema.json`](roleset.schema.json) describes the format as a JSON
Schema. Point your editor to it with `"$schema"`, as the examples do, and it
completes fields and marks mistakes as you type. The server checks the same
and more when the file is loaded, and tells the game master in their language
what is wrong.

## Examples

| File                                                       | What it shows                                                      |
| ---------------------------------------------------------- | ------------------------------------------------------------------ |
| [`examples/minimal.json`](examples/minimal.json)           | The least a set needs: two groups, three roles, a few suggestions  |
| [`examples/fog-ferry.json`](examples/fog-ferry.json)       | Every field: travellers, global roles, night steps, rules, words … |
| [`examples/catalog.json`](examples/catalog.json)           | A file for the catalog of a server                                 |
| [`examples/from-catalog.json`](examples/from-catalog.json) | A set that names roles of that catalog by their id                 |

The smallest useful set looks like this (shortened from `minimal.json`):

```json
{
  "id": "lighthouse",
  "name": { "en": "The Lighthouse", "de": "Der Leuchtturm" },
  "sides": { "good": "Keepers", "evil": "Wreckers" },
  "rules": { "vote": "ballot", "talks": true },
  "groups": [
    { "id": "keepers", "name": "Keepers", "side": "good" },
    { "id": "wreckers", "name": "Wreckers", "side": "evil" }
  ],
  "setup": { "5": { "keepers": 4, "wreckers": 1 } },
  "roles": [
    {
      "id": "keeper",
      "name": "Keeper",
      "group": "keepers",
      "ability": "You keep the light burning.",
      "icon": "lighthouse",
      "max": 4
    },
    {
      "id": "wrecker",
      "name": "Wrecker",
      "group": "wreckers",
      "ability": "Each night, choose a player to leave.",
      "icon": "skull",
      "otherNights": 10
    }
  ]
}
```

## Texts and languages

Every text is either a **string**, which reads the same in every language, or
an **object** with the English and the German text:

```json
"name": "Lighthouse"
"name": { "en": "Keeper", "de": "Wärterin" }
```

A text with only one of the two is shown in every language. Words such as the
names of rooms and the states `alive` and `dead` have at most 30 characters;
special rules and pair rules at most 500.

## The set

| Field          | Needed | What it is                                                                                          |
| -------------- | ------ | --------------------------------------------------------------------------------------------------- |
| `id`           | yes    | Stands for the set, such as `"fog-ferry"`: up to 64 characters                                      |
| `name`         | yes    | The name of the game                                                                                |
| `text`         |        | One sentence for the list of games                                                                  |
| `intro`        |        | What the game is about and who wins, shown to everybody                                             |
| `author`       |        | Who wrote the set                                                                                   |
| `sides`        | yes    | What the two sides are called: `good` and `evil`                                                    |
| `groups`       | yes    | The groups of roles, see [Groups](#groups)                                                          |
| `roles`        | yes    | The roles, see [Roles](#roles): 1 to 200                                                            |
| `setup`        |        | How many roles of each group to deal, by the number of players, see [Setup](#setup)                 |
| `rules`        |        | How the game is played, see [Rules](#rules). Missing: those of the observatory                      |
| `words`        |        | What things are called in the world of the set, see [Words](#words)                                 |
| `nightSteps`   |        | Steps of the night that belong to no role, see [The night](#the-night)                              |
| `specialRules` |        | Up to 20 rules beyond the roles, shown with the rules                                               |
| `pairRules`    |        | What applies when two particular roles meet, see [Pair rules](#pair-rules)                          |
| `impairments`  |        | Up to 10 reminders that take an ability away, such as `"Poisoned"`, see [Impairments](#impairments) |

## Rules

```json
"rules": { "vote": "nominations", "ghostVote": true, "reveal": false, "talks": true, "travellers": true, "clockwise": true, "voteSeconds": 2, "bluffs": true }
```

| Field          | What it does                                                                                                                            |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| `vote`         | Needed. `nominations`: one after another with raised hands. `ballot`: everybody at once                                                 |
| `ghostVote`    | Who is out of the game keeps exactly one vote                                                                                           |
| `reveal`       | Everybody learns the role of who is out                                                                                                 |
| `talks`        | Side rooms for private talks during the day                                                                                             |
| `travellers`   | People can join a running game as travellers: everybody knows their role, but not their side, and they are exiled rather than nominated |
| `clockwise`    | Hands are counted seat by seat around the circle                                                                                        |
| `voteSeconds`  | Time per seat for that, 0.4 to 3 in steps of 0.2                                                                                        |
| `bluffs`       | Everybody notes the roles not in play: the game masters one list, each player their own                                                 |
| `showNotes`    | The game masters may show a player their notes until the morning                                                                        |
| `showRoles`    | The game masters may show the role of a player to everybody                                                                             |
| `nominateDead` | Who is out of the game can still be nominated                                                                                           |

In the lobby the game masters can change all of them but `vote`; `showNotes`,
`showRoles` and `voteSeconds` also during the game.

## Words

```json
"words": {
  "hall": "Deck", "rooms": ["Bar", "Bow", "Stern"], "chamber": { "en": "Cabin", "de": "Kajüte" },
  "alive": "aboard", "dead": "overboard", "kill": "Throw overboard", "revive": "Pull aboard",
  "banish": "put ashore", "banished": "put ashore"
}
```

`hall` is where everybody meets, `rooms` are up to 9 side rooms, and `chamber`
is where everybody is alone at night (a feminine noun in German, as the page
says „deine Kajüte“). `kill` and `revive` are what the game master does,
`banish` and `banished` what a vote does. Missing words are those of the
observatory.

## Groups

```json
{
  "id": "smugglers",
  "name": "Smugglers",
  "side": "evil",
  "den": { "en": "Cargo hold", "de": "Laderaum" }
}
```

| Field  | What it is                                                                                                                                                            |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `id`   | Needed, unique in the set                                                                                                                                             |
| `name` | Needed                                                                                                                                                                |
| `side` | `good` or `evil`: needed for the groups that are dealt                                                                                                                |
| `kind` | Missing for the groups that are dealt. `traveller`: roles for those who join a running game. `global`: roles that belong to nobody and change the rules while in play |
| `den`  | Where the whole group wakes up together at night, if it does, such as a crypt                                                                                         |

**Travellers** come with `rules.travellers`; without a side, the game master
decides it for each of them. **Global roles** of the set are in play from the
start. The game masters take them out and bring them back in the house rules,
together with those of the catalog of the server, and everybody sees those in
play at the left edge. They can switch on modifiers of the app, see
[Roles](#roles).

## Roles

```json
{
  "id": "fence",
  "name": { "en": "Fence", "de": "Hehler" },
  "group": "smugglers",
  "ability": "Each night, choose a player: they are bribed until dusk.",
  "icon": "hand-coins",
  "firstNight": 30,
  "otherNights": 30,
  "reminders": [{ "en": "Bribed", "de": "Bestochen" }]
}
```

| Field                | What it is                                                                             |
| -------------------- | -------------------------------------------------------------------------------------- |
| `id`                 | Needed, unique in the set, up to 64 characters                                         |
| `name`               | Needed                                                                                 |
| `group`              | Needed: the id of its group                                                            |
| `ability`            | Needed: what the role does, as everybody reads it                                      |
| `icon`               | The name of a [Lucide icon](https://lucide.dev/icons), such as `"ship"`                |
| `image`              | Up to three pictures on the web (`https://…`) instead of the icon                      |
| `max`                | How many people can have the role, 1 if missing                                        |
| `firstNight`         | Its place in the first night, see [The night](#the-night)                              |
| `otherNights`        | Its place in the other nights                                                          |
| `firstNightReminder` | What the game master does with it in the first night                                   |
| `otherNightReminder` | What the game master does with it in the other nights                                  |
| `hint`               | Only for the game masters                                                              |
| `reminders`          | Reminder tokens for when the role is in play                                           |
| `remindersGlobal`    | Reminder tokens that make sense even if nobody has the role                            |
| `modifiers`          | Modifiers of the app that a global role switches on while in play, see below           |
| `secretVotes`        | Votes are secret while somebody alive has the role and no impairment lies on them      |
| `leadersNominable`   | The players can nominate the game masters while the role is in the set, in play or not |

Instead of a role, the list of roles can hold the **id of a role in the
catalog** of the server, such as `"harbourmaster"`: the set then has that role
as the catalog describes it, see [The catalog of a server](#the-catalog-of-a-server).

### Icons

Every role can name any of the icons of [Lucide](https://lucide.dev/icons) by
its name, as written there: `"ship"`, `"hand-coins"`, `"cloud-fog"`. The page
loads all of them when it first shows one. A name Lucide does not have shows
the first two letters of the role instead, and so does a role without an icon
or picture. A picture from `image` is shown instead of the icon; the page
shows only pictures from the web.

### Modifiers

Modifiers are switches of the app that change the rules for everybody. The
game masters switch them on in the house rules; a global role switches those
in its `modifiers` on while it is in play.

| Modifier      | What it does                                                            |
| ------------- | ----------------------------------------------------------------------- |
| `byHand`      | The game master hands out the roles instead of chance                   |
| `hideRoles`   | Nobody knows their own role until the game master tells them            |
| `hideSides`   | Nobody knows their own side until the game master tells them            |
| `repeatRoles` | The game masters can give any role to more people than its `max` allows |

## The night

The night has an order in which the game master wakes everybody who does
something. `firstNight` and `otherNights` are places in it: who has the smaller
number comes first, and 0 or a missing number means the role sleeps. Only the
order of the numbers counts, so leaving gaps such as 10, 20, 30 makes room for
more.

Steps that belong to no role go into `nightSteps`, on the same scale:

```json
{
  "id": "smugglersmeet",
  "name": "The smugglers meet",
  "firstNight": 20,
  "firstHint": "Wake the smugglers in the cargo hold. They learn who belongs to them.",
  "minPlayers": 7
}
```

`firstHint` and `otherHint` tell the game master what to do; `minPlayers`
leaves the step out with fewer players. The reminders of the roles
(`firstNightReminder`, `otherNightReminder`) are shown in the night list of the
game masters as well.

## Setup

`setup` suggests how many roles of each group to deal, by the number of
players:

```json
"setup": {
  "5": { "passengers": 3, "loners": 0, "smugglers": 2 },
  "6": { "passengers": 4, "loners": 0, "smugglers": 2 }
}
```

Only groups without a `kind` take part. The counts of a number add up to it,
and a group cannot have more than its roles allow (each role `max` times). The
game masters can still choose the roles by hand.

## Pair rules

```json
"pairRules": [{ "roles": ["doctor", "smugglerking"], "text": "If the Doctor protects the Smuggler King, nobody goes overboard that night." }]
```

Two different roles of the set and what applies when both are in a game. The
page shows them with the roles; players see those of the roles they know of.

## Impairments

```json
"impairments": [{ "en": "Bribed", "de": "Bestochen" }, "Seasick"]
```

Reminders that take an ability away, in the words of the reminders of the
roles. A role with `secretVotes` keeps the votes secret only while none of
them lies on whoever has it.

## The catalog of a server

The catalog is a library of roles that whoever runs a server loads at its
start. Its files are role sets in the format above. Point the server to them
with environment variables:

| Variable       | What it is                                                |
| -------------- | --------------------------------------------------------- |
| `CATALOG_DIR`  | A folder: every `.json` file in it, in the order of names |
| `CATALOG_FILE` | One more file, loaded after the folder                    |

From these files the catalog takes the groups, the roles, the pair rules and
the night steps; a later file replaces the roles and groups of an earlier one
with the same id. A file of the catalog needs `id`, `name` and `sides` like any
set, but they are not used.

What the catalog is good for:

- A role set can **name a role of the catalog by its id** instead of describing
  it, as [`from-catalog.json`](examples/from-catalog.json) does. The group of
  the role comes along if the set does not have one with that id, and so do
  the pair rules of the catalog for roles of the set.
- The game masters can bring the **travellers and global roles** of the catalog
  into any game: travellers for those who join later (with
  `rules.travellers`), global roles in the house rules. A role from the
  catalog finds its place in the night of the set where the catalog puts it
  among roles it knows, and at the end otherwise.

`GET /api/catalog?kind=traveller` and `?kind=global` list them.

## Scripts of other games

A host can also load a script of Blood on the Clocktower in the lobby, where
role sets are loaded. Lying Circles brings nothing of other games along, so a
dialog asks to upload three things as well: **every role** of the script, **its
jinxes** (what applies when two roles meet) and **its night order**. They come
as JSON files of four kinds:

- **role sets** in the format above, which bring the rules of the game too;
- **lists of characters** in the format of scripts (`id`, `name`, `team`,
  `ability`, `firstNight`, `otherNight`, `reminders`, `jinxes`, …), also
  scripts that describe their characters, and lists of jinxes alone
  (`{"id": …, "jinx": […]}`);
- **objects in the form of the catalog** that Lying Circles used to bring along,
  with texts in English and German (`roles`, `jinxes`, `nightInfo`);
- **night orders alone**, `{"firstNight": [ids], "otherNight": [ids]}`.

The dialog ticks off the three things and lists the roles of the script,
marking those still missing. Roles that the script describes itself, and roles
of the catalog of the server, count as described. The jinxes and the night
order count once the script or a file gives them, the jinxes also as an empty
list; the catalog of the server does not count for them. Once all three are
there, the script can be loaded: the server makes a role set of it, with every
role in full.

- The order of the nights is that of the script or the files; the server puts
  nobody into a night by itself.
- Teams become groups: travellers as `traveller`, fabled and loric as
  `global`.
- Jinxes become pair rules, and bootlegger rules special rules.
- The set suggests the usual number of characters per team for 5 to 15
  players.
- Roles without a picture get an icon.
- The last role set among the files gives the rules: its introduction, sides,
  rules, words, impairments, setup and special rules, as far as it has them.
  Without one, the usual rules for such scripts apply.

The files stay with the page until it is closed, for further scripts too. The
server keeps none of them.

Behind the dialog is `POST /api/scripts`, with
`{"script": [...], "name": "…", "files": [...]}`: at most 10 files and 4 MiB
in all. It answers which roles are described, whether the jinxes
(`pairRules`) and the night order (`nightOrder`) are there, what is wrong with
each file, and the role set once nothing is missing.

## Limits

| What                                  | At most |
| ------------------------------------- | ------- |
| Roles, groups                         | 200     |
| Characters of an id                   | 64      |
| Copies of a role (`max`)              | 100     |
| Side rooms                            | 9       |
| Characters of a word, den, impairment | 30      |
| Special rules                         | 20      |
| Characters of a special or pair rule  | 500     |
| Impairments                           | 10      |
| Pictures of a role                    | 3       |
| Players in `setup`                    | 100     |
| Size of a file loaded in the lobby    | 512 KiB |
