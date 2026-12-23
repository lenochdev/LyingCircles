# Lying Circles

Social deduction games for the browser, to host yourself: you sit in a circle, and some of you lie.
Voice and video are built in, with private talks. Playing needs no account, only a link, and after
every game the room can switch to another one. The page is in English and German, chosen by each
person, also for the roles.

Names, roles, texts and design are original.

## A look at it

Open a room on the start page and send the others its link. The start page also shows how many rooms
are open and how many people play, and nothing else about them.

![The start page, with a field for your name and a button that opens a room](docs/images/start-page.webp)

**Night, as the game master sees it** (The Unlit Observatory): every role in the circle, reminder
tokens beside them, the order of the night on the right.

![The game master at night, with all roles in the circle and the order of the night](docs/images/game-master-night.webp)

**Day, as a player sees it:** only your own role; the dashed tokens are your notes about the others.

![A player by day, with their own role and notes about the others](docs/images/player-day.webp)

**A private talk:** the others do not hear you, and the table goes on without you in gray.

![A private talk between two players, with a chat of its own](docs/images/private-talk.webp)

**A nomination:** the hand of a clock goes around the circle and counts the raised hands.

![The votes on a nomination are being counted around the circle](docs/images/nomination.webp)

**Without a game master** (The Harbor Council): the server deals the roles, counts the votes and
keeps the record.

![The Harbor Council during a vote, with the decrees, the own role and the record](docs/images/harbor-council.webp)

## Games

| Game                  | What it is about                                                        | People | Led by     |
| --------------------- | ----------------------------------------------------------------------- | ------ | ---------- |
| The Unlit Observatory | Clear roles with abilities for a first game, private talks, nominations | 5–15   | 1–2 people |
| Vampires              | At night the clan hunts, by day the village votes                       | 6–20   | 1–2 people |
| Mafia                 | Like Vampires, with deals in back rooms                                 | 6–20   | 1–2 people |
| Word Spy              | Everybody knows the secret word, except the spies                       | 3–20   | the server |
| Two Carriages         | Two groups that cannot hear each other swap people after every round    | 6–20   | the server |
| The Harbor Council    | A council passes decrees, and a minority sabotages it                   | 5–14   | the server |

The role counts of The Harbor Council for 11 to 14 people have not been tried yet
(`backend/internal/games/council/council.go`).

## How it plays

**With a game master**, whoever opens the room leads the game, knows every role and does not play; a
second game master can join. The page does not carry out abilities, the game master does, with tools
for it:

- **Roles** are drawn at random from those the game master picks, and handed out before the first
  night so that everybody can read up on their own. Modifiers in the house rules allow roles by
  hand, roles more than once, or nobody knowing their own role or side. Global roles change the
  rules for everybody, and whoever joins during the game can come as a traveller.
- **Per person:** role and side, reminder tokens, death and coming back, votes of their own, and
  showing somebody the notes of the game master or a role to everybody.
- **Nominations and votes:** the game master opens a nomination for the player who makes it. A clock
  counts the hands around the circle, at a speed from the house rules; votes can also be secret, or
  on any question. Reminder tokens can make a hand count more, less or not at all. The game master
  accepts or rejects the result; a tie saves everybody.
- **Night:** everybody stays in the hall and mutes, and the game master talks alone with whoever
  wakes. Nobody can tell who has gone, not even with the developer tools of the browser.
- **End:** the game master names the winner and uncovers the roles one by one. The game stays on
  view in the lobby until it is reset.

If nobody who runs the room has been there for three minutes, somebody else can take it over; during
a game with a game master only somebody from the gallery.

**Without a game master** the server keeps the rules. The host picks the game and starts it, but
plays along and learns no secrets. If somebody's connection drops, the host can let the server move
for them.

**Everybody** notes on the role tokens what they suspect, with reminders in their own words that
only they see. A raised hand asks for the word, and in a nomination it is the vote.

**Gallery:** whoever follows the link watches from the gallery first, hearing and seeing everybody
without sending sound or picture. From there people sit down on a free seat, also on one somebody
left during the game, with its role. The host can let somebody there see everything; they can then
follow a player or game master into every talk, unheard. The gallery has a chat of its own.

**Chat and private talks:** the chat at the bottom left writes to everybody, the game master or the
neighbors, and every message disappears after five minutes, so that what counts is said aloud.
Private talks begin at the pictures and have a voice room and chat of their own; whoever is
elsewhere fades into fog in the circle. The host decides who may talk and write to whom and when.
The game master always sees the talks and can join them. A gong calls everybody back for votes.

**Voice and keys:** the first click on the headphones joins the voice chat, which then reconnects by
itself. Besides the switches at the top right, the full stop turns the microphone on and off, the
comma the camera and the hyphen the sound. Space raises your hand, Enter and a click on somebody
asks them to talk alone, Backspace leaves a talk.

**Sounds:** effects mark what happens, from the gong to the ticking clock, but **no recordings come
along**. Put your own OGG files into `frontend/public/sounds` under the names in
`frontend/src/app/core/effects.ts`, only with a license that lets everybody pass them on, and name
them in `THIRD-PARTY-NOTICES.txt`. Missing ones stay silent; the page evens out how loud they are.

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
profiles: each remembers one seat per room. Tests: `go test ./...` in `backend`, `npm test` in
`frontend`.

**Firefox** does not reach `127.0.0.1` over WebRTC ("ICE failed, add a TURN server"). Start the
media server with the address of your computer in the local network instead, such as
`$env:NODE_IP = '192.168.0.10'` before `docker compose -f compose.dev.yaml up`.

## Languages

English is the source of every text, German a translation. The page starts in the language of the
browser; each person can change it at the top right, and give the characters another one.

- **Texts** are in `frontend/public/i18n/en.json` and `de.json`, as [ICU
  messages](https://unicode-org.github.io/icu/userguide/format_parse/messages/) such as
  `{count, plural, one {# vote} other {# votes}}`, loaded with
  [ngx-translate](https://github.com/ngx-translate/core) at start.
- **Frontend:** `{{ 'room.contact.messages.send' | translate }}` in templates, `I18n.t()` in code.
- **Backend:** the server sends keys, `text.Key("server.table.talkPrivate")` or `text.Err(…)` for
  errors, with values from `.With("name", value)`; the page shows them with the `local` pipe.
- **Role sets** bring their translations as `{"en": "…", "de": "…"}`; a plain string is shown in
  every language.
- **Checks:** `ng test` makes sure both files have the same keys and valid messages, `go test` that
  every key of the server is in them.

## Hosting

Every server stands on its own: it serves the page, runs the games and carries audio and video.
There is no central site. You need a machine with Linux, Docker and a public IPv4 address (DS-Lite
or CGNAT is not enough), and two DNS records pointing to it, such as `play.example.org` and
`turn.play.example.org`. The server gets the certificates itself; HTTPS is needed for microphone and
camera.

| Port     | What for                                                 |
| -------- | -------------------------------------------------------- |
| 80/tcp   | Issuing certificates, redirect to HTTPS                  |
| 443/tcp  | Website, and TURN for networks that only allow this port |
| 7882/udp | Audio and video                                          |
| 7881/tcp | Fallback without UDP, unreliable in Firefox              |

```sh
cp .env.example .env   # fill in DOMAIN and LIVEKIT_API_SECRET
docker compose up -d --build
docker compose logs -f
```

`compose.yaml` starts the **app**, which serves the page over HTTPS and passes `turn.<domain>` on,
and **livekit**, which carries audio and video and lets blocked networks talk through port 443. Both
use the network of the machine and also take ports 7880, 5349 and 30000–40000 on it, which need not
be open, so the machine should be yours alone. The containers run with as few rights as possible,
read-only, and report `healthy` in `docker compose ps`.

- **Load:** 14 people with cameras in one room need about 46 Mbit/s upload. A room holds at most 25
  people, gallery included.
- **Limits:** `MAX_ROOMS` limits the rooms open at a time, `IDLE_TIME` how long an empty room stays
  (see `.env.example`); a room nobody came into goes after 10 minutes. Each address may only open,
  join and send so much at a time.
- **Catalog:** role sets in the folder `catalog` next to `compose.yaml` make up the catalog of the
  server, see [`docs/rolesets`](docs/rolesets#the-catalog-of-a-server).
- Games are only kept in memory: a restart ends them.

**Building elsewhere:** the server need not build the image itself. Build it on any computer with
Docker for the processor of the server (`ssh user@server uname -m`: `x86_64` is `linux/amd64`,
`aarch64` is `linux/arm64`) and copy it over:

```sh
docker build --platform linux/amd64 -t lying-circles-app .
docker save -o lying-circles-app.tar lying-circles-app
ssh user@server mkdir -p lying-circles
scp lying-circles-app.tar compose.yaml .env.example user@server:lying-circles/

# on the server, in lying-circles; the first time, create .env from .env.example
docker load -i lying-circles-app.tar
docker compose up -d --no-build
```

For an update, repeat this without touching `.env`; the running games end.

**Base images** are named by digest in `Dockerfile` and `compose.yaml`. For security fixes, put in
the current digests, as `docker buildx imagetools inspect node:24-alpine` shows them; the same for
`golang:1.27-alpine`, `gcr.io/distroless/static-debian12` and `livekit/livekit-server`.

## Structure

```
backend/
  cmd/server         The server
  internal/script    Turns scripts of other games into role sets, with the roles people give
  internal/table     What all games share: people, seats, rooms, doors; the Game interface
  internal/games     List of all games, with one package of rules each:
    led              Observatory, Vampires and Mafia, so everything with a game master
    wordspy          Word Spy
    carriages        Two Carriages
    council          The Harbor Council
    gametest         Plays random games for the tests
  internal/ballot    Secret ballot
  internal/roleset   Format of role sets, the catalog of the server, and the sets that come with it
  internal/text      Texts in every language, and errors people may read
  internal/room      Rooms, access tokens, notifying the connections
  internal/voice     LiveKit: a token per voice room, removing people who have left it
  internal/httpapi   HTTP and WebSocket
  internal/edge      Port 443: website and TURN side by side, TURN on to LiveKit
frontend/src/app/
  core/              Protocol, connection, voice, languages
  room/              Parts for all games: layout of the page, circle, menus, chat, rooms, voice, clock
  games/             Views per game, loaded only when needed
docs/rolesets/       The format of role sets: explanation, JSON Schema, examples
docs/images/         The pictures of this file
```

Three rules keep secrets secret and strangers out:

- **Clients only get what their person may know.** The `view.go` of each game decides that; new
  secret fields belong in its test (`TestPlayersOnlySeeTheirOwnSecrets` or `secrets`).
- **Every voice room is a LiveKit room of its own**, with tokens only for the current one. Whoever
  leaves the hall keeps its voice room and sends silence there (`Table.Lingers`), so that nobody
  notices who goes at night.
- **TURN is only open to people in a voice room**, with credentials from LiveKit, and only through
  the app, which tells it who is really calling.

## Adding a game

Often a **role set** is enough: anything with nights, days and a game master only needs a JSON file
(see below). For other rules:

1. **Backend:** a package under `internal/games` with `Kind()`, implementing `table.Game`;
   `table.Base` provides defaults. Then an entry in `internal/games/games.go`.
2. **Frontend:** a view under `games/` and an entry in `games/registry.ts`. Circle, voice and
   settings are ready in `room/`, and `room/board.ts` sets what goes where. Icons come from
   [Lucide](https://lucide.dev) (`@lucide/angular`).
3. **Tests:** `gametest.Play` plays whole games with random moves for every number of people and
   checks what each person sees at every step.
4. **Texts:** under `games.<game>` and `server.<game>` in both files of `frontend/public/i18n`.

`wordspy`, the smallest game, makes a good template. Commands like `pick`, `move` or `start` belong
to the room (`internal/table/table.go`) and never reach the game.

## Your own role sets

The host loads a role set as a JSON file in the lobby, where the game is chosen, and plays it with a
game master. A server can also have a **catalog** of roles from a folder, which role sets can name
by id and from which game masters bring travellers and global roles into any game. The server brings
no roles of other games along. [`docs/rolesets`](docs/rolesets) explains the format with examples
and a JSON Schema; the built-in sets are in [`backend/internal/roleset`](backend/internal/roleset).
Roles name their icons by [Lucide](https://lucide.dev/icons) names; after updating
`@lucide/angular`, run `npm run icons` in `frontend`.

A script of Blood on the Clocktower can be loaded there too. As the server brings none of its roles,
a dialog asks for every role, the jinxes and the night order as files, and shows what is still
missing, see [Scripts of other games](docs/rolesets#scripts-of-other-games).

## Contributing

Help is welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Copyright (C) 2026 Jörn Lenoch

Lying Circles is free software: you can redistribute it and/or modify it under the terms of the [GNU
Affero General Public License](LICENSE) as published by the Free Software Foundation, either version
3 of the License, or (at your option) any later version. It comes without any warranty.

Whoever lets others play on a changed version must offer them its source code (section 13 of the
license). Parts by others, such as the icons and the font, stay under their own licenses, see
[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).

Blood on the Clocktower is a game by The Pandemonium Institute. Lying Circles has nothing to do with
them; it only reads scripts for it that people upload themselves, and brings none of its roles or
texts.
