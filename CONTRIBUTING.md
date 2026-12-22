# Contributing to Lying Circles

Thank you for helping! Bug reports, translations, role sets, sounds and code are all welcome.

## Reporting a problem

Look into the issues and [KNOWN-ISSUES.md](KNOWN-ISSUES.md) first, which also lists what is meant to be
the way it is. Then open an issue that says:

- what you did, what you expected and what happened instead,
- the game, how many people were in the room, and whether you were a player, a game master or a spectator,
- the browser and device; for voice and video also the kind of network, such as mobile or a company's.

**Security problems**, such as a way to see secrets of other players or to get into a room: please do not
post the details in public. Open an issue that only asks for a private contact.

## Before you begin

Small fixes can go straight into a pull request. For a new game, a new rule or a change to how the page
is laid out, open an issue first, so that nobody works for nothing.

The README explains how to [set up the project](README.md#development), its
[structure](README.md#structure), how [texts and languages](README.md#languages) work and how to
[add a game](README.md#adding-a-game). For anything with nights, days and a game master, a
[role set](docs/rolesets) in JSON is often enough, without any code.

The repository uses SHA-256 object names. Git itself handles them, but some other tools do not.

## What to keep in mind

- **Secrets stay on the server.** A client only gets what its person may know, as anybody can open the
  developer tools. The `view.go` of each game decides that. A new secret field also needs a test that
  others do not get it.
- **Only original content.** Rules of play may be like those of other games. Names, role texts, pictures
  and sounds of other games must not go into the repository, not even in tests.
- **Every text in both languages.** Texts belong in `frontend/public/i18n/en.json` and `de.json`, never in
  the code. English is the source. If you do not speak German, say so in the pull request.
- **Every server stands on its own.** Nothing may need a central service or an account.
- **Voice comes first.** Video may be small, but sound has to stay good, also with many people in a room.
- **Icons** come from [Lucide](https://lucide.dev/icons).
- **The page works for everybody:** with the keyboard, with a screen reader, on phones, with enough
  contrast. [frontend/AGENTS.md](frontend/AGENTS.md) has the rules for Angular code.

## Checks

Add tests for what you change; a fixed bug gets one that fails without the fix. Before a pull request, all
of these should pass:

```sh
cd backend
go vet ./...
go test ./...
```

```sh
cd frontend
npm test -- --watch=false
npm run build
```

Format the files you change, Go with `gofmt` and the frontend with
[Prettier](https://prettier.io), whose settings are in `package.json`. Leave other files as they are.

## Commits and pull requests

- One topic per pull request, with commits that each make sense alone.
- The first line of a commit says what it does for people, as a command and in plain English: “Let players
  raise their hand to ask for the word or to vote”. Below, explain why, if that is not plain.
- For changes one can see, add a picture to the pull request.
- Update the README or [docs/rolesets](docs/rolesets) if they describe what you change.

## License

Lying Circles is under the [GNU Affero General Public License](LICENSE), version 3 or later. By
contributing, you agree that your contribution is under the same license, and you confirm that you have
the right to give it.

For anything made by others, such as code, pictures, fonts or sounds, name the source and its license in the
pull request and add it to [THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt). Its license must let
everybody pass it on, and must fit the AGPL if it is code. Recordings from commercial sound libraries
usually do not qualify. The sound effects still
need free recordings, see `frontend/src/app/core/effects.ts`, so those are especially welcome.
