# Lying Circles

Social deduction games for the browser, to host yourself: you sit in a circle, and some of you lie.
Voice and video are built in, with private rooms for talks. Playing needs no account, only a link.
Between two games you can switch to another game in the same room. The start page shows how many rooms
are open and how many people play in them, and nothing else about them: rooms are only found through
their link.

The page is in English and German. Everybody reads it in their own language, including roles and
words, and can switch at the top right, where the characters can also have another language than the
page.

Names, roles, texts and design are original.

## A look at it

Open a room on the start page and send the others its link. Nobody needs an account.

![The start page, with a field for your name and a button that opens a room](docs/images/start-page.webp)

**Night, as the game master sees it** (The Unlit Observatory): every role is on its token in the circle,
with reminder tokens beside it. The list on the right goes through the night, and “Talk” asks somebody
to talk alone. The dashed skull marks who does not live to see the morning.

![The game master at night, with all roles in the circle and the order of the night](docs/images/game-master-night.webp)

**Day, as a player sees it:** you know only your own role. The tokens with a dashed border are your own
notes about the others. Clara and Emil are in a private talk, so they fade into fog.

![A player by day, with their own role and notes about the others](docs/images/player-day.webp)

**A private talk:** the other players do not hear you, and the table goes on without you in gray.

![A private talk between two players, with a chat of its own](docs/images/private-talk.webp)

**A nomination:** Priya wants to banish Lucia. The hand of the clock goes around the circle and counts the
raised hands, seat by seat.

![The votes on a nomination are being counted around the circle](docs/images/nomination.webp)

**Without a game master** (The Harbor Council): the server deals the roles, counts the votes and keeps the
record. This player is a smuggler and sees who the others are.

![The Harbor Council during a vote, with the decrees, the own role and the record](docs/images/harbor-council.webp)

The pictures people show are characters they pick; with the camera on, their video takes that place by day.

## Games

| Game                  | What it is about                                                        | People | Led by     |
| --------------------- | ----------------------------------------------------------------------- | ------ | ---------- |
| The Unlit Observatory | Clear roles with abilities for a first game, private talks, nominations | 5–15   | 1–2 people |
| Vampires              | At night the clan hunts, by day the village votes                       | 6–20   | 1–2 people |
| Mafia                 | Like Vampires, with deals in back rooms                                 | 6–20   | 1–2 people |
| Word Spy              | Everybody knows the secret word, except the spies                       | 3–20   | the server |
| Two Carriages         | Two groups that cannot hear each other swap people after every round    | 6–20   | the server |
| The Harbor Council    | A council passes decrees, and a minority sabotages it                   | 5–14   | the server |

For The Harbor Council, the role counts for 11 to 14 people have not been tried yet. They are in a
table in `backend/internal/games/council/council.go`.

**With a game master:** Whoever opens the room leads the game, knows all roles and does not play. A
second person can be added. The system does not carry out abilities itself; the game master does.
Whom the game master takes out at night, the others only see in the morning.

If nobody who runs the room has been here for three minutes, everybody else is offered to take it over,
and whoever clicks first gets it. During a game with a game master only somebody from the gallery can,
because a player would get to know every secret. Those who come back stay hosts as well. A game master
can also stand up from their chair in the people menu, the last one too: then it is free at once in the
same way. They go to the gallery; during a game they still see everything there, but do not play.

Chance decides who gets which role: the game master picks the roles for the game and draws them. While
they pick, the other game master and the spectators who see everything see the roles chosen so far, in
a menu at the top, so that they can talk about them; the players do not. In the
menus, roles and reminders are chosen by their tokens, as they lie in the circle, which light up
when chosen. Only
with the modifier “Roles by hand”, which everybody sees and the game master switches on in the house
rules, may the game master change before the start who has which role or side. For somebody who
believes to have another role, the game master draws that role instead and notes the truth with a
reminder token.
Modifiers that are on are listed in a menu on the left edge, for players and spectators too, and when
one is switched on or off, the middle of the circle says so; they are switched only in the house rules.
They stay for the next game, also those of the global roles in play. Once a role was changed by hand,
the modifier stays on until the roles are drawn again. Global roles, which belong to nobody and change
the rules, are with them: the game master chooses them in the house rules, before or during the game,
from the role set or from the catalog of the server. A global role can switch on a modifier, such as
having the game master hand out the roles. Two more modifiers keep everybody's own role or side face
down, “Nobody knows their own role” and “Nobody knows their own side”. The game master then tells
people when it is time, and they note it on their token themselves. A fourth, “Roles more than once”,
lets the game master give a role to more people than its role set allows. Likewise a role can keep
every vote secret while whoever has it is alive and no reminder token on them takes the ability away,
such as poisoned.

The game starts only after the game master has handed out the roles with “Hand out”, so that everybody
can read up on their own before the first night. Each player's token then turns up spinning and shines
for a moment, and so does the card with the role; the game master sees every token in the circle do so. After that, both sides keep their own notes: what
the game master changes about the roles, the players do not learn, and the other way round. Before the
start the game master can hand out again, and the menu says whose role has changed since; drawing
again takes back the roles handed out. At the end (and, depending on the rules, when somebody is out)
what the game master noted is revealed.

When the game master has chosen who wins, under the stop symbol among the menus at the top, the game
ends with the reveal: nobody else sees the winner or
any role yet. In the control panel the game master uncovers the roles one after another, and can tell
what happened meanwhile, or all of them at once. Tokens still covered are dark with a dashed ring. As soon as every role is uncovered, everybody sees who
has won. Back in the lobby, the game stays on view as at its end, roles, reminders, the votes of
every day, the tokens and notes of the players and all, while seats and people can change. The game
master can still set roles and reminders on it, and the players their notes, while their tokens show the
true roles. It is cleared when the game master resets it in the start menu, draws the roles again or
loads another set.

So that the game master can handle unusual abilities too, there are tools for it:

- **Per person:** on the role token in the circle the role and a side independent of the role; beside
  it reminder tokens, which everybody may see if the game master likes. Beside the token of the person
  selected in the circle, a button with three dots opens what else the game master can do with them,
  such as voting rights of their own, showing them the notes of the game master until the morning, or
  showing their role to everybody. The last two only if the house rules allow them, which the game
  master can also switch on during the game.
- **Death:** at the top of the picture of a player selected in the circle, a skull lets the game master
  have them die. It stays there on whoever is out, for everybody, beyond the grey of the picture, and
  fades away once they have no vote left; a click of the game master on it brings them back. At night
  a dashed skull beside it marks somebody killed instead, which nobody else sees, in the morning
  neither, until the game master clicks it and everybody sees them dead.
- **House rules:** votes, side rooms, travellers and what the game master may show, with the
  modifiers below them.
- **Not in the game:** if the house rules have it, a mask on the left edge holds the roles somebody
  takes for not in play. Like the tokens, everybody notes them for themselves: the game masters one
  list together, which a player sees only with their notes, and each player one of their own during
  the game, such as the roles the game master told them. Nobody else sees a player's list, not even
  at the end, unless they share their screen.
- **Nominations:** players do not nominate themselves; they tell the game master, who selects the
  nominee in the circle and opens the nomination in the middle on behalf of the player. The game sets
  no limit on who nominates how often or who is nominated twice, as abilities change that: the game
  master keeps watch, with a megaphone at the pictures of those who have nominated today and crosshairs
  at those who were nominated, and the choice of who nominates says who has already and who is dead.
  From a nomination until the game master has decided on it, and during any other vote, nobody begins
  a private talk, the game master neither; talks going on stay. During the vote an arrow points from who
  nominates to whom, always through the middle of the circle. In a menu at the top, the game master and spectators who see everything look
  back on the votes of every day: who nominated whom, who raised a hand and what the game master made
  of it. Everybody else sees the vote going on or the last one, and has to remember or note the rest.
- **Verdicts:** a nomination needs half of the living players, rounded up, and one vote more than the
  last one the game master accepted; everybody sees how many. After a nomination that gets them, or as
  many votes as the last accepted one, the game master accepts or rejects it before the day goes on.
  The game master can also accept the last nomination of the day with too few votes, until the next
  one begins; that puts its nominee on the block, even with fewer votes than whoever was there.
  Until the game master has decided on a nomination, also once its votes are counted, it can be started
  again, by the same person about the same, or declared invalid; the votes of the dead it used up come
  back.
  Whoever is banished gets a red flash over their picture, a skull rising from it, and a deep sound.
  Whoever an accepted nomination is about goes at the end of the day and has a skull at the top of
  their picture. As many votes as the last accepted one make a tie, which saves everybody and takes the
  skull away. In a secret vote the players learn neither the verdict nor more than the half of the
  living it needs.
- **Votes:** count around the circle, also with a clock, vote in secret,
  overrule the result or put any question to the vote. Around the circle, the hand of a clock jumps
  from seat to seat on the ring in the middle, like the second hand of a clock, the moment each one is
  counted, and ticks; with the last seat, the nominee's, it is back where it started and ticks once
  more. The seat counted next pulses. Raised hands are large and shine, and every counted hand shows
  how far the count had come with it. The result stays for a few seconds. The time per seat, from 0.4
  to 3 seconds in steps of 0.2 seconds, is in the house rules and can be changed at any time, also
  during a vote. The game master starts, pauses and goes on with the count, or counts all at once.
  Before the first hand is counted, everybody sees 3, 2, 1 in the middle of the circle and can still
  raise or lower their hand; a second click counts at once. A reminder token on a
  person can make their hand count three times, twice, not at all or negatively, as long as it lies
  there. This is worked out only when their seat is counted, so the game master can still change it
  during the vote; only the game master sees what the hands not counted yet would come to.
- **At night:** everybody stays together in the hall and can talk there. Whoever is not speaking mutes,
  so that nobody notices who is woken: in the circle nobody sees who is away, and pictures only show
  in a private talk. The game master talks privately with any people, alone or together; they come
  when they accept and go back to the hall afterwards. Not even the browser's developer tools tell who
  has gone: whoever leaves stays connected to the voice room of the hall, sending silence, and the
  others receive no message about it.
- **Joining during a game:** whoever comes later sits down from the gallery, gets a role from the game
  master and, if they like, travels. Then everybody knows the role, and the group can exile the person.

**Without a game master:** The server enforces the rules. Whoever opened the room picks the game and
starts it, but plays along and learns nothing secret. If somebody loses the connection and everybody is
waiting, the host can let the server make a random move for that person.

**Role tokens:** Beside every picture in the circle sits a round token with the icon and the name of the
role, or the sign of Lying Circles while it is unknown. Reminder tokens carry the icon of the role they
come from, so that they can be told apart where there is no room for its name. During a game, and with a
game master also before and after it in the lobby, players set each token to the role they suspect,
their own included. Pointing at a seat shows empty places towards the middle of the circle, where they
put reminder tokens, from the roles or in their own words. Only they see these notes, which have a
dashed border and stay with the seat. With more than three by a picture, two show with the number of the
others, which opens the row to all of them. Pointing at a token shows at once what it is: a role token
the name and what the role does, a reminder its words; the same goes for every other tip on the page. Players note the game masters in the corner the same way, because
some roles make them part of the game; their reminders go down from there. With such a role in the
role set, a game master can also be nominated and executed like a player. Nobody dies of it, and the
game master decides what follows. With a
game master, your own token is the role on your role card, and the game masters set the real roles on
the tokens. Their reminder tokens are seen by the game masters and spectators, and by everybody if
they say so. At the end every token shows the truth.

**Gallery:** Whoever follows the invitation link watches from the gallery first. Voice connects right
away, or asks for a click if the browser wants one or a permission. Visitors and spectators hear and see
everybody, but send neither sound nor pictures. At night visitors, like the players, do not see who is
away; spectators who see everything see whom the game master talks with. From the gallery people sit
down on a free seat. Players
can stand up during a game: their seat stays in the game, and somebody from the gallery can take it over
with everything that belongs to it. In games with a game master, empty seats are free seats too: they
get roles like any other, stay in the circle when the game starts, and whoever sits down there, in the
lobby as well, takes them over with their role. The game master takes out the seats they do not want
before the start, and adds seats during the game, for instance for a traveller; such a seat goes again
when its traveller leaves. During the game the game master can also send somebody who has long been
away to the gallery, whose seat then stays free with its role, take out any free seat with its role,
also one that was there from the start, and send people from the gallery out of the room. The gallery has a chat of its own, which the game master reads and
writes too, and can always write to the hosts. Visitors only see what players see openly. Whoever wants
to see everything asks the host or game master, who can also take that back. Whoever has seen everything
during a game cannot sit down before it is over, even once that has been taken back; when it is over,
everybody in the gallery is a visitor again. Whoever stands up during a game may only go back to their
own seat, not take over another one.

**Following:** Spectators who see everything can follow a game master or a player, in their panel or in
the overview of the people. They go along wherever that person goes, into every private talk and every
room, and listen there without being heard or seen; they only read the chat of a talk. They can also
listen in on running talks and open rooms themselves, behind the speech bubbles, wherever somebody is. Players do
not see who listens, not even in the voice chat; only game masters and those who see everything do.
Following ends at a click, when the spectator goes somewhere else or leaves a talk themselves, and when
they may no longer see everything; then they are back with the others. A talk or room in which only
spectators are left closes for them at once, and they go back to the main room.

**Chat and private talks:** The chat sits at the bottom left and can be folded away; it is only for
writing, talks begin and end at the pictures. It lists the game master, everybody, and everybody who
sits next to you. What you write to everybody, the players and the game masters at the table read, and
the gallery reads along without writing there; players write to everybody when they may speak, not at
night. When a player writes to somebody next to them, everybody sees a letter fly from one picture to
the other, as one sees somebody whisper at a table: a few words make a small, quick one, much text a
large, slow one. What it says stays between the two, and the game master if they read along. An empty seat beside you is a place as well: nobody there
to write to, and whoever sits beyond it is not your neighbor. If you select somebody in the circle, two buttons appear
beside their role token: one invites them to a private talk, or answers their invitation, and one opens
the chat with them, ready to write, if that is allowed. In a talk you are alone in a voice room of your
own, and a button with a door at your own picture leads out of it, also for a game master who has
come along. Whoever is in a talk can ask more people into it; it goes on until only one is left.
Those in a talk can be asked too: if they accept while still in it, whoever asked comes into their
talk. Before and after a game everybody at the table can talk privately. Apart from a nomination, game masters can
always talk, also at night: with each other, as they find each other in their chat, and with any player. Players can
always ask a game master; when the rules do not let players talk, only a game master brings more people
in. The game master always sees who is talking with whom and can join at any time, which those in the
talk see. Spectators who see everything see the talks too, the others only if the host turns that on.
In a private talk a chat window of its own opens at the bottom right: everybody inside writes there,
also where players may not write to each other otherwise, and reads what is written while they are
inside, not what came before. The messages end with the talk. In the lobby, and with a game master also
during the game, the host decides who may write to whom and when, whether the game master reads along,
how private talks begin during the game and whether everybody sees them, which is on unless the host
switches it off; at night only those who may see what goes on see the talks. Nobody sends anybody else
to another room, not even the game master: everybody goes there themselves. Games with side rooms come
with this set up: everybody can write to the people next to them. In the other games both are off. Two
Carriages does not offer it, because the carriages could otherwise make arrangements; it has
compartments instead. Every message disappears for everybody after five minutes, in every chat, so
that what counts is said aloud.

Whoever is not where you are, in another room or a private talk, fades into fog in the circle, so
that you see at once who is with you. That also holds for talks nobody tells you about: that somebody
is away, everybody hears anyway. At night there is no fog: whoever is not speaking mutes, and nobody
is to notice who is woken. A symbol at the picture shows who is not connected, also at night, and by day
who has muted or is not in the voice chat where you are.

Players raise their hand by the button at their own picture to ask for the word, in every game and at
any time. Everybody sees the raised hands with their place in line. Only the players lower their hands
again, nobody else does. In a nomination the same button votes, and the circle shows the votes instead
of the hands that ask for the word. A hand that is up when the nomination begins stays up as a vote, for
whoever may vote; the others keep asking for the word meanwhile.

In games with days and nights, the picture behind the circle is warm by day, with sunlight from
above, and deep blue at night, almost without colors. When one begins, a disc in the middle of the
circle says so for a moment.

While you are in a private talk, the picture behind the circle turns gray and darker as well, so that
you see at once that the table goes on without you. A line of light runs between the pictures of those
in a talk, around what the game writes in the middle; in your own talk it shines in the color of the
lamp and flows. Game masters see the lines of all talks, the others those of their own talk, and those
of the other talks if the host lets everybody see who is talking with whom.

When everybody is called together, for a vote, at the start or the end, or because the game master
asks for it, nobody is pulled out of a side room or a private talk. A gong sounds, and whoever is
elsewhere is asked to come back to the main place; only those who cannot stay where they are, such as
a hidden room in the morning, come at once. When the game master calls, the gong sounds for everybody,
the game master and the gallery included, even if all are there already. While the game master keeps
everybody together, nobody goes to a side room, and private talks are only with the game master; such a
talk goes on when everybody is called back.

On the left, in the middle, speech bubbles lead to the rooms and the private talks going on. A number on
the symbol shows how many talks you can see. The game master finds the tools that are needed now and
then, the vote settings and a question for everybody, behind a tool case in the title of the control
panel. On the right, in the middle, a book holds the rules of each game, and with
a game master a script beside it lists all roles, and a moon the order in which they wake up on the
first night and on the others. The script and the night order can stay open at the right edge of wide
screens with the pin in their title, and the circle moves aside for them. The menus are at the top right, in groups. First
three switches for everybody: hearing, speaking and the camera. Then your profile, with your name and
your character, and an overview of everybody at the table with the invitation link. For the host the
setup of a game follows in its order: choosing the game, the house rules, the seats, in games with a
game master the roles, and starting the game; during a game the last one stops it, and after it starts
the next one. The game is chosen in the lobby only; with a game master the seats stay during the game.
The language comes last. On narrow screens the symbols of the edges are with the other menus.

The first click on the headphones joins the voice chat. Once you have joined it, you cannot leave it:
the game lives on it. If the connection breaks, it is tried again and again until it works. After the
page is loaded anew, the first click or key anywhere connects you again, because browsers play sound
only after one. What goes wrong, such as a microphone the browser does not allow, is said below the
switches.

After that, the headphones turn the sound of the page off and on again for you (key -): the voices of
the others, the gong and the sound effects. The others still hear you. Should the browser hold the voices back, as Safari
and Firefox may when voice connects without a click, the headphones are marked with an exclamation
mark, and a click on them brings the voices. The microphone (key .) and the camera (key ,) turn on and
off at once, before joining too, so that you can join muted. Whoever watches from the gallery only
hears and sees, and has no microphone or camera.

Sound effects mark what happens: somebody asks you to talk alone, you go into a private talk and leave
it, a nomination begins, the countdown before its hands are counted, the hand of the clock moving on
(tick and tock in turn, `clock-tick-a` and `clock-tick-b`), somebody banished, night falling and day
breaking (also as the game begins with the first night), and the gong that calls everybody back. **No
recordings come along**, so all effects are silent until you add your own: each is a short file in
`frontend/public/sounds`, with the name that `frontend/src/app/core/effects.ts` gives it. The names are
those of OGG files (Ogg Vorbis, which Safari plays from version 18.4 on; where a file is missing or does
not play, its effect stays silent). Only add recordings here whose license lets everybody pass them on,
and name them in `THIRD-PARTY-NOTICES.txt`. Another format the browsers play, such as MP3, works when its name is changed in
`effects.ts` too. All effects are as loud as each other: the page
measures each file as it loads, its loudest moment weighted roughly as the ear hears it, and plays it
louder or quieter to match, short of distorting it. An effect that begins again before it is over cuts itself short, so that a fast clock does not
pile up its ticks.

Keys, while you are not writing: Space raises or lowers your hand, and in a nomination your vote. Enter
and then a click on somebody asks them to talk alone, or accepts if they have asked you; Esc cancels.
Backspace leaves the talk you are in. The full stop turns the microphone on and off, the comma the
camera, and the hyphen the sound. Whoever moves through the page with Tab still presses buttons with Space and Enter.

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

Tests: `go test ./...` in `backend`, `npm test` in `frontend`.

## Languages

English is the source of every text, and German is a translation of it. Each person picks their language
at the top right; the page starts in the language of the browser, or in English. There each person can
also give the characters another language: the names, abilities and reminders of the roles, and all
else a role set says, such as its groups and words; messages of the page around them stay in the
language of the page.

- **Texts:** every text of the page and every message of the server is in one file per language,
  `frontend/public/i18n/en.json` and `de.json`, grouped by part of the page (`home.…`, `room.…`,
  `games.led.…`) and by package of the server (`server.table.…`). They are
  [ICU messages](https://unicode-org.github.io/icu/userguide/format_parse/messages/): `{name}` fills in a
  value, `{count, plural, one {# vote} other {# votes}}` picks the plural. The page loads the files with
  [ngx-translate](https://github.com/ngx-translate/core) when it starts, so they can be changed without a
  new build; `TEXTS_URL` in `core/i18n.ts` says where they come from.
- **Frontend:** templates show a text with `{{ 'room.contact.messages.send' | translate }}`, code with `I18n.t()`.
- **Backend:** the server names a message by key, `text.Key("server.table.talkPrivate")` or, for errors
  that people see, `text.Err(…)`, and adds values with `.With("name", value)`. It sends
  `{"key": "…", "args": {…}}`, and the page shows it with the `local` pipe.
- **Role sets and words** bring their own translations in their JSON files, as `{"en": "…", "de": "…"}`.
  A plain string is shown in every language, which suits sets that people write themselves.
- **Checks:** `ng test` makes sure both files have the same keys and valid messages, and `go test`
  that every key the server uses is in them.

## Hosting

Every server stands on its own: it serves the page, runs the games and carries audio and video. There is
no central site and no list of servers. People reach a server by its address.

You need a machine with Linux, Docker and a public IPv4 address, and two DNS records that point to it,
such as `play.example.org` and `turn.play.example.org`. A free dynamic DNS name works too. The server gets
the certificates for both by itself. These ports have to be open:

| Port     | What for                                                 |
| -------- | -------------------------------------------------------- |
| 80/tcp   | Issuing certificates, redirect to HTTPS                  |
| 443/tcp  | Website, and TURN for networks that only allow this port |
| 7882/udp | Audio and video                                          |
| 7881/tcp | Fallback without UDP, unreliable in Firefox              |

At home, set up port forwarding in your router for them. Connections without an IPv4 address of their
own (DS-Lite, CGNAT) are not enough.

```sh
cp .env.example .env   # fill in DOMAIN and LIVEKIT_API_SECRET
docker compose up -d --build
docker compose logs -f
```

`compose.yaml` starts two services:

- **app** is the page and the games. It gets the certificates, serves HTTPS, and passes connections for
  `turn.<domain>` on to LiveKit, together with the address of the browser.
- **livekit** carries audio and video. Its built-in TURN server lets people whose network blocks the
  direct way talk through port 443.

Both use the network of the machine, as LiveKit recommends: its TURN server passes media on to the media
ports of the same machine, and that does not work through the address translation of Docker. Besides the
ports above they take 7880 and 5349 on the machine itself, and ports from 30000 to 40000 for relaying,
none of which has to be open. Because of ports 443 and 80, the app runs as root in its container, but
keeps no other right than to use such ports. LiveKit runs without any rights. Both containers cannot
write to their files, and their logs are cut at 10 MB, three files each.

Other programs on the same machine reach LiveKit on 7880 and 5349, so the machine should be yours alone or
keep other users off these ports. Both containers check themselves: `docker compose ps` shows whether
they are `healthy`.

HTTPS is required, because browsers do not give access to microphone and camera otherwise.

Sound and video go through the server. With 14 people with cameras in one room, it needs about 46 Mbit/s
upload (measured with everybody sending sound at the same time), much less when spread over several
rooms. A room holds at most 25 people, players, game masters and gallery together (`table.MaxRoom`).
Anybody who knows the address can open rooms. `MAX_ROOMS` limits how many can be open at a time,
and `IDLE_TIME` how long a room stays when nobody is in it (see `.env.example`). Role sets in the
folder `catalog` next to `compose.yaml` make up the catalog of the server when it starts, see
[`docs/rolesets`](docs/rolesets#the-catalog-of-a-server). A room nobody has ever
come into goes after 10 minutes. Each address may only open a few rooms at once and has to wait before
it opens more; the same goes for joining, connecting and sending commands. Everybody behind the same
router shares an address, and the limits leave room for a whole round there.

Games are only kept in memory: a restart ends them.

### Building the image elsewhere and copying it with SCP

The server does not have to build the image itself. That spares it Node, the sources and a few minutes of
work, and suits small servers. Any computer with Docker builds it, also Windows or a Mac, and SCP copies
it over SSH. In the examples, `user@server` stands for the login on the server.

**1. Find out the processor of the server.** `x86_64` means `linux/amd64`, `aarch64` means
`linux/arm64`:

```sh
ssh user@server uname -m
```

**2. Build the image for it**, in the folder of the repository. The page and the server are built on the
processor of the build computer, so an image for the other one takes no longer:

```sh
docker build --platform linux/amd64 -t lying-circles-app .
```

**3. Save it to a file and copy it to the server**, together with the two files Docker Compose needs
there:

```sh
docker save -o lying-circles-app.tar lying-circles-app
ssh user@server mkdir -p lying-circles
scp lying-circles-app.tar compose.yaml .env.example user@server:lying-circles/
```

**4. Load it on the server and start it.** The first time, create `.env` from `.env.example` and fill
in `DOMAIN` and `LIVEKIT_API_SECRET` (see above). `--no-build` makes Docker Compose take the loaded image
instead of building one. It fetches the image of LiveKit itself.

```sh
ssh user@server
cd lying-circles
docker load -i lying-circles-app.tar
cp -n .env.example .env   # only the first time, then edit .env
docker compose up -d --no-build
docker compose logs -f
```

The user on the server has to be in the group `docker`, or put `sudo` before the Docker commands.

**For an update**, repeat steps 2 to 4 without touching `.env`. Docker Compose sees the new image and
restarts the app with it, which ends the games that are running. The previous image stays on the server
until `docker image prune` removes it.

### Updating the base images

`Dockerfile` and `compose.yaml` name every image they start from by its digest as well as its tag, so that
every build starts from the same ones. For the security fixes in newer ones, look up the current digest
of each and put it in, for example:

```sh
docker buildx imagetools inspect node:24-alpine
```

The digest is in the line `Digest:` at the top. Do the same for `golang:1.27-alpine`,
`gcr.io/distroless/static-debian12` and `livekit/livekit-server`.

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

- Clients only get what the person may know. The `view.go` of each game decides that. New secret fields
  also belong in its test (`TestPlayersOnlySeeTheirOwnSecrets` or `secrets`).
- Every voice room is a LiveKit room of its own. The server only issues tokens for the current room and
  throws out everybody who belongs elsewhere. Whoever goes from the hall into a talk, a den or another
  room keeps the voice room of the hall as well (`Table.Lingers`): the client sends silence there by
  disabling the microphone track, which LiveKit tells nobody, and plays nothing from it. At night nobody
  notices who leaves, and coming back to the hall never takes a new connection. Camera and microphone
  move along from room to room instead of being opened anew, so that phones and headsets are
  interrupted as little as possible. Cameras send at night only in private talks. A client only gets a new state when its view has changed.
- TURN is only open to people in a voice room. LiveKit hands out the credentials with the voice token and
  checks them. Its TURN port only takes connections from the app, which tells it who is really calling.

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

## Your own role sets

In the lobby the host loads a role set as a JSON file where the game is chosen; it is played with a
game master, and the list shows it as chosen. Whoever runs a server can also give every game a
**catalog** of roles, from role sets in a folder: role sets can then name its roles by their id, and
the game masters can bring its travellers and global roles into any game. The server brings no roles
of other games along.

[`docs/rolesets`](docs/rolesets) explains the format field by field, with examples and a JSON Schema
for editors. The built-in sets in [`backend/internal/roleset`](backend/internal/roleset)
(`sternwarte.json`, `vampire.json`, `mafia.json`) are role sets as well. Roles name their icons by the
names of [Lucide](https://lucide.dev/icons), all of which the page knows: it loads them when it first
shows one. After updating `@lucide/angular`, run `npm run icons` in `frontend`.

A script of Blood on the Clocktower can be loaded there as well. Because the server brings none of
its roles and rules along, a dialog then asks the host to upload them too: every role, the jinxes and
the night order, as role sets, lists of characters or a night order. It shows what is still missing.
Once all is there, the server makes a role set of the script, see [Scripts of other games](docs/rolesets#scripts-of-other-games).

## Contributing

Help is welcome, see [CONTRIBUTING.md](CONTRIBUTING.md).

## License

Copyright (C) 2026 Jörn Lenoch

Lying Circles is free software: you can redistribute it and/or modify it under the terms of the
[GNU Affero General Public License](LICENSE) as published by the Free Software Foundation, either
version 3 of the License, or (at your option) any later version. It comes without any warranty.

Whoever lets others play on a changed version must offer them its source code (section 13 of the
license). Parts by others, such as the icons and the font, stay under their own licenses, see
[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).

Blood on the Clocktower is a game by The Pandemonium Institute. Lying Circles has nothing to do with
them; it only reads scripts for it that people upload themselves, and brings none of its roles or texts.
