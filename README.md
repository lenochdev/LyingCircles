# Lying Circles

Social deduction games for the browser, to host yourself: you sit in a circle, and some of you lie.
Voice and video are built in, with private rooms for talks. Playing needs no account, only a link.
Between two games you can switch to another game in the same room.

The page is in English and German. Everybody reads it in their own language, including roles and
words, and can switch at the top right.

Names, roles, texts and design are original.

## Games

| Game                  | What it is about                                                     | People | Led by     |
| --------------------- | -------------------------------------------------------------------- | ------ | ---------- |
| The Unlit Observatory | Many roles with abilities, private talks, nominations                | 5–15   | 1–2 people |
| Werewolves            | At night the pack hunts, by day the village votes                    | 6–20   | 1–2 people |
| Mafia                 | Like Werewolves, with deals in back rooms                            | 6–20   | 1–2 people |
| Word Spy              | Everybody knows the secret word, except the spies                    | 3–20   | the server |
| Two Carriages         | Two groups that cannot hear each other swap people after every round | 6–20   | the server |
| The Harbor Council    | A council passes decrees, and a minority sabotages it                | 5–14   | the server |

For The Harbor Council, the role counts for 11 to 14 people have not been tried yet. They are in a
table in `backend/internal/games/council/council.go`.

**With a game master:** Whoever opens the room leads the game, knows all roles and does not play. A
second person can be added. The system does not carry out abilities itself; the game master does.
Whom the game master takes out at night, the others only see in the morning.

Roles are dealt exactly once, when the game starts. After that, both sides keep their own notes: what the
game master changes about the roles, the players do not learn, and the other way round. At the end (and,
depending on the rules, when somebody is out) what the game master noted is revealed.

So that the game master can handle unusual abilities too, there are tools for it:

- **Per person** (select them in the circle): a side independent of the role, reminders that everybody may
  see, voting rights of their own. The game master can keep somebody's own role or side from them, show a
  role to everybody, or let a person look at the game master's notes until the morning.
- **Votes:** count around the circle, also with a clock, vote in secret, nominate on somebody's behalf,
  overrule the result or put any question to the vote.
- **At night:** wake any people together in one room.
- **Joining during a game:** whoever comes later gets a role from the game master and, if they like,
  travels. Then everybody knows the role, and the group can exile the person.

**Without a game master:** The server enforces the rules. Whoever opened the room picks the game and
starts it, but plays along and learns nothing secret. If somebody loses the connection and everybody is
waiting, the host can let the server make a random move for that person.

**Chat and private talks:** The chat sits at the bottom left and can be folded away. It lists the game
master and everybody who sits next to you. If you select somebody else in the circle, you can also write
to them, if that is allowed, or invite them to a private talk. Then the two of you are alone in a voice
room of your own. The game master always sees who is talking alone with whom and can join at any time,
which both see. The others only see it if the host turns that on. In the lobby, and with a game master
also during the game, the host decides who may write to whom and when, whether the game master reads
along, how private talks begin and whether everybody sees them. Games with side rooms come with this set
up: everybody can write to the people next to them. In the other games both are off. Two Carriages does
not offer it, because the carriages could otherwise make arrangements; it has compartments instead.

On the left, in the middle, a door symbol leads to the rooms and the private talks going on. A number on
the symbol shows how many talks you can see. On the right edge are the rules of each game, and with a
game master all roles too. The menus are at the top right: for everybody an overview of the people with
the invitation link, voice (its symbol shows whether the microphone is on), the character and the
language; for the host also the settings of the game. In the lobby the host also has menus of their own
there for choosing the game, the seats and, in games with a game master, the roles. On narrow screens the
door is with the other menus.

## Development

Requirements: Go 1.27, Node 24, Docker (for voice only).

```powershell
# 1. Media server
docker compose -f compose.dev.yaml up

# 2. Backend on :8080
cd backend
$env:LIVEKIT_URL = 'http://localhost:7880'
$env:LIVEKIT_API_KEY = 'devkey'
$env:LIVEKIT_API_SECRET = 'nur-fuer-die-lokale-entwicklung-0000'
go run ./cmd/server

# 3. Frontend on http://localhost:4200
cd frontend
npm install
npm start
```

Without `LIVEKIT_URL` everything but voice works. To play as several people, use different browser
profiles, because each profile remembers only one seat per room.

**Firefox** does not connect to `127.0.0.1` over WebRTC and then reports "ICE failed, add a TURN server".
No TURN server is needed for that. Instead, start the media server with the address of your computer in
the local network (see `ipconfig`):

```powershell
$env:NODE_IP = '192.168.0.10'
docker compose -f compose.dev.yaml up
```

**Trying the central site locally:** `go run ./cmd/central` runs without `DOMAIN` unencrypted on
`localhost:8080` and then replaces the backend from step 2. `PUBLIC_IP` is the address of your computer in
the local network, and `TURN_ADDR=:3478` adds TURN. Start the game server with `compose.host.yaml` and
`CENTRAL_URL=http://host.docker.internal:8080`.

Tests: `go test ./...` in `backend`, `npm test` in `frontend`.

## Languages

English is the source of every text, and German is a translation of it. Each person picks their language
at the top right; the page starts in the language of the browser, or in English.

- **Texts:** every text of the page and every message of the server is in one file per language,
  `frontend/public/i18n/en.json` and `de.json`, grouped by part of the page (`home.…`, `room.…`,
  `games.led.…`) and by package of the server (`server.table.…`). They are
  [ICU messages](https://unicode-org.github.io/icu/userguide/format_parse/messages/): `{name}` fills in a
  value, `{count, plural, one {# vote} other {# votes}}` picks the plural. The page loads the files with
  [ngx-translate](https://github.com/ngx-translate/core) when it starts, so they can be changed without a
  new build; `TEXTS_URL` in `core/i18n.ts` says where they come from.
- **Frontend:** templates show a text with `{{ 'room.contact.messages.send' | translate }}`, code with `I18n.t()`.
- **Backend:** the server names a message by key, `text.Key("server.table.doorLocked")` or, for errors
  that people see, `text.Err(…)`, and adds values with `.With("name", value)`. It sends
  `{"key": "…", "args": {…}}`, and the page shows it with the `local` pipe.
- **Role sets and words** bring their own translations in their JSON files, as `{"en": "…", "de": "…"}`.
  A plain string is shown in every language, which suits sets that people write themselves.
- **Checks:** `ng test` makes sure both files have the same keys and valid messages, and `go test`
  that every key the server uses is in them.

## Hosting

There are two ways:

- **Your own website:** the page and the games run together under your domain.
- **A central site with game servers:** a central website shows a list of game servers. Anybody can run
  one and needs neither a domain nor a certificate for it.

### Your own website

You need a server with Docker, a domain that points to it, and these open ports:

| Port     | What for                                          |
| -------- | ------------------------------------------------- |
| 80, 443  | Website and setting up connections (Caddy, HTTPS) |
| 7882/udp | Audio and video                                   |
| 7881/tcp | Fallback without UDP, unreliable in Firefox       |

```sh
cp .env.example .env   # fill in DOMAIN and LIVEKIT_API_SECRET
docker compose up -d --build
```

HTTPS is required, because browsers do not give access to microphone and camera otherwise. In networks
that only allow port 443, voice does not work, and without UDP it is unreliable in Firefox. For both,
LiveKit would also need TURN over TLS. The central site comes with that.

Sound and video go through the server. With 14 people with cameras in one room, it needs about 46 Mbit/s
upload (measured with everybody sending sound at the same time), much less when spread over several
rooms.

Games are only kept in memory: a restart ends them.

### Game server for a central site

You need a computer with Docker, a public IPv4 address and two open ports: **7882/udp** and
**7881/tcp**. At home, set up port forwarding in your router for them. Connections without an IPv4
address of their own (DS-Lite, CGNAT) are not enough.

```sh
cp .env.example .env   # fill in CENTRAL_URL and SERVER_NAME
docker compose -f compose.host.yaml up -d --build
docker compose -f compose.host.yaml logs -f
```

The log says either `connected to the central site` or which port cannot be reached. Several servers
behind one connection need different `MEDIA_UDP_PORT` and `MEDIA_TCP_PORT`.

- Everybody who visits the central site can open rooms on your server, at most `MAX_ROOMS` at a time.
  The upload needed is the same as above, per room.
- Abandoned rooms close after 10 minutes, during a game after an hour.
- If your IP address changes, the server signs up again by itself. Running games continue; sound and
  video pause briefly.
- The volume `data` holds the secret of your server. If it is lost, the server gets a new address.

### Central site

You need a server with Docker and a public IPv4 address, and two DNS records that point to it:
`play.example.org` and `turn.play.example.org`. The central site gets its certificates by itself.

| Port            | What for                                               |
| --------------- | ------------------------------------------------------ |
| 80/tcp          | Issuing certificates, redirect to HTTPS                |
| 443/tcp         | Website, connections of the game servers, and TURN     |
| 30000–30199/udp | TURN: from here audio and video go to the game servers |

```sh
cp .env.example .env   # fill in DOMAIN
docker compose -f compose.central.yaml up -d --build
```

Audio and video usually bypass the central site. Only for people whose network blocks the direct way do
they go through the built-in TURN server, in a full room about 3.5 Mbit/s per person in and out again.

Any game server may sign up. Block unwanted ones with `BLOCKED_SERVERS`: ids (they are in the log and in
the room links) or IP addresses, separated by commas. After changes that older game servers no longer
understand, `Protocol` in `internal/tunnel` has to be increased.

## Structure

```
backend/
  internal/table     What all games share: people, seats, rooms, doors; the Game interface
  internal/games     List of all games, with one package of rules each:
    led              Observatory, Werewolves and Mafia, so everything with a game master
    wordspy          Word Spy
    carriages        Two Carriages
    council          The Harbor Council
    gametest         Plays random games for the tests
  internal/ballot    Secret ballot
  internal/roleset   Format of role sets, and the sets that come with it
  internal/text      Texts in every language, and errors people may read
  internal/room      Rooms, access tokens, notifying the connections
  internal/voice     LiveKit: a token per voice room, removing people who have left it
  internal/httpapi   HTTP and WebSocket
  internal/tunnel    Connection between game server and central site
  internal/media     LiveKit as a child process of a game server
  internal/central   Central site: list of game servers, forwarding to them
  internal/relay     TURN server of the central site
frontend/src/app/
  core/              Protocol, connection, voice, languages
  room/              Parts for all games: layout of the page, circle, menus, chat, rooms, voice, clock
  games/             Views per game, loaded only when needed
```

Three rules keep secrets secret and strangers out:

- Clients only get what the person may know. The `view.go` of each game decides that. New secret fields
  also belong in its test (`TestPlayersOnlySeeTheirOwnSecrets` or `secrets`).
- Every voice room is a LiveKit room of its own. The server only issues tokens for the current room and
  throws out everybody who belongs elsewhere.
- To the central site, game servers are foreign code. Their answers only go through `proxy.go`, which
  turns them into plain data (test `TestHostileServerCannotActAsThePage`). TURN only reaches servers
  that have signed up.

## Adding a game

Often a **role set** is enough: anything with nights, days and a game master only needs a JSON file (see
below). For other rules:

1. **Backend:** a package under `internal/games` with `Kind()`. It implements the `table.Game`
   interface. `table.Base` provides defaults for everything the game does not need. Then an entry in
   `internal/games/games.go`.
2. **Frontend:** a view under `games/` and an entry in `games/registry.ts`. The circle, voice, settings
   and much more are ready in `room/`. What goes where is set by `room/board.ts`. Icons come from
   [Lucide](https://lucide.dev) (`@lucide/angular`).
3. **Tests:** `gametest.Play` plays whole games with random and nonsensical moves, for every number of
   people, and calls your check of what each person sees at every step.
4. **Texts:** under `games.<game>` and `server.<game>` in both files of `frontend/public/i18n`, see
   [Languages](#languages).

`wordspy`, the smallest game, makes a good template. Commands like `pick`, `move` or `start` belong to
the room (`internal/table/table.go`) and never reach the game.

Older game servers simply do not offer new games. `Protocol` does not have to be increased for that.

## Your own role sets

The game master can load a JSON file in the lobby. Templates are in
[`backend/internal/roleset`](backend/internal/roleset): `sternwarte.json`, `werwoelfe.json`,
`mafia.json`. Every text in them may be `{"en": "…", "de": "…"}` or a plain string for all languages.

| Field                       | Meaning                                                                          |
| --------------------------- | -------------------------------------------------------------------------------- |
| `setup`                     | Suggestion per number of people: how many roles from which group                 |
| `firstNight`, `otherNights` | Order at night; without it the role sleeps                                       |
| `max`                       | How many people can have the role, otherwise one                                 |
| `hint`                      | A hint only the game master sees                                                 |
| `reminders`                 | Suggested reminders that go with the role                                        |
| `den` (group)               | The group wakes up together in this room at night                                |
| `rules.vote`                | `nominations`: one after another with raised hands, `ballot`: all at once        |
| `rules.talks`               | Side rooms during the day                                                        |
| `rules.reveal`              | The role of whoever is out is revealed                                           |
| `rules.ghostVote`           | Those who are out still have one vote                                            |
| `rules.travellers`          | Somebody can still join during the game                                          |
| `rules.clockwise`           | Raised hands are counted around the circle, `voteSeconds` is the time per seat   |
| `nightInfo`                 | Steps of the night that belong to no role                                        |
| `jinxes`                    | What applies when two particular roles meet                                      |
| `words`                     | What places and actions are called. In German, `chamber` must be a feminine noun |

Without `words` or `rules`, those of the Observatory apply. The rules except `vote` can be switched in the
lobby.
