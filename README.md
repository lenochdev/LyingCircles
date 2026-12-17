# Lying Circles

Social-Deduction-Spiele für den Browser, zum Selbsthosten: Ihr sitzt im Kreis, und einige lügen.
Sprache und Video sind eingebaut, mit privaten Gesprächsräumen. Mitspielen geht ohne Konto, nur mit
einem Link. Zwischen zwei Partien könnt ihr im selben Raum das Spiel wechseln.

Namen, Rollen, Texte und Gestaltung sind eigenständig.

## Spiele

| Spiel                     | Worum es geht                                                           | Personen | Leitung      |
| ------------------------- | ----------------------------------------------------------------------- | -------- | ------------ |
| Die erloschene Sternwarte | Viele Rollen mit Fähigkeiten, private Gespräche, Nominierungen          | 5–15     | 1–2 Menschen |
| Werwölfe                  | Nachts jagt das Rudel, tagsüber wählt das Dorf                          | 6–20     | 1–2 Menschen |
| Mafia                     | Wie Werwölfe, dazu Absprachen in Hinterzimmern                          | 6–20     | 1–2 Menschen |
| Wortspion                 | Alle kennen das geheime Wort, nur die Spione nicht                      | 3–20     | Server       |
| Zwei Waggons              | Zwei Gruppen, die sich nicht hören, tauschen nach jeder Runde Leute aus | 6–20     | Server       |
| Der Hafenrat              | Ein Rat beschließt Erlasse, eine Minderheit sabotiert ihn               | 5–14     | Server       |

Beim Hafenrat sind die Rollenzahlen für 11 bis 14 Personen noch nicht erprobt. Sie stehen in einer
Tabelle in `backend/internal/games/council/council.go`.

**Mit Spielleitung:** Wer den Raum öffnet, leitet die Partie, kennt alle Rollen und spielt nicht mit. Eine
zweite Person lässt sich dazuholen. Fähigkeiten setzt das System nicht selbst um, das macht die
Spielleitung. Wen sie nachts ausscheiden lässt, sehen die anderen erst am Morgen.

Rollen werden genau einmal verteilt, beim Start der Partie. Danach führen beide Seiten ihre eigene Notiz:
Was die Spielleitung an den Rollen ändert, erfahren die Mitspielenden nicht, und umgekehrt. Aufgedeckt wird
am Ende (je nach Regel auch beim Ausscheiden), was die Spielleitung notiert hat.

Damit die Spielleitung auch ungewöhnliche Fähigkeiten abbilden kann, hat sie Werkzeuge dafür:

- **Je Person** (im Kreis auswählen): Seite unabhängig von der Rolle, Marker auch für alle sichtbar, eigenes
  Stimmrecht. Sie kann jemandem die eigene Rolle oder Seite vorenthalten, eine Rolle allen zeigen oder eine
  Person bis zum Morgen in ihre Notizen schauen lassen.
- **Abstimmungen:** reihum zählen, auch mit Uhr, verdeckt abstimmen, selbst nominieren, das Ergebnis
  überstimmen oder eine beliebige Frage zur Wahl stellen.
- **Nachts:** beliebige Personen gemeinsam in einem Raum wecken.
- **Während der Partie einsteigen:** Wer dazukommt, bekommt von der Spielleitung eine Rolle und ist auf Wunsch
  auf Reisen. Dann kennen alle die Rolle, und die Runde kann die Person ins Exil schicken.

**Ohne Spielleitung:** Der Server achtet auf die Regeln. Wer den Raum geöffnet hat, wählt das Spiel und
startet es, spielt aber mit und erfährt nichts Geheimes. Verliert jemand die Verbindung und alle warten,
kann die Raumleitung den Server für diese Person zufällig ziehen lassen.

**Chat und Einzelgespräche:** Der Chat sitzt fest unten links und lässt sich einklappen. Darin stehen die
Spielleitung und alle, die neben einem sitzen. Wer im Kreis jemand anderen auswählt, kann auch dieser Person
schreiben, wenn es erlaubt ist, oder sie zu einem Einzelgespräch einladen. Dann sind beide allein in einem
eigenen Sprachraum. Die Spielleitung sieht immer, wer gerade mit wem allein spricht, und kann jederzeit
dazukommen, das sehen beide. Die übrigen sehen es nur, wenn die Leitung das einschaltet. Im Warteraum, mit
Spielleitung auch während der Partie, lässt sich einstellen, wer wem wann schreiben darf, ob die Spielleitung
mitliest, wie Einzelgespräche beginnen und ob alle sie sehen. Voreingestellt ist das bei Spielen mit
Nebenräumen: Schreiben können sich alle, die nebeneinander sitzen. Bei den übrigen ist beides aus. Zwei
Waggons bietet es nicht an, weil sich die Waggons sonst absprechen könnten; dort gibt es Abteile.

Links in der Mitte liegen hinter einem Tür-Symbol die Räume und die laufenden Einzelgespräche. Eine Zahl am
Symbol zeigt, wie viele Gespräche man sehen kann. Am rechten Rand stehen die Regeln jedes Spiels, mit
Spielleitung auch alle Rollen. Oben rechts liegen die Menüs: für alle eine Übersicht der Personen mit dem
Einladungslink und die Sprache, deren Symbol zeigt, ob das Mikrofon an ist, für die Leitung außerdem die
Einstellungen zum Spiel. Im Warteraum hat sie dort auch eigene Menüs für die Spielauswahl, die Plätze und, in
Spielen mit Spielleitung, die Rollen. Auf schmalen Bildschirmen steht die Tür bei den anderen Menüs.

## Entwickeln

Voraussetzungen: Go 1.27, Node 24, Docker (nur für Sprache).

```powershell
# 1. Medienserver
docker compose -f compose.dev.yaml up

# 2. Backend auf :8080
cd backend
$env:LIVEKIT_URL = 'http://localhost:7880'
$env:LIVEKIT_API_KEY = 'devkey'
$env:LIVEKIT_API_SECRET = 'nur-fuer-die-lokale-entwicklung-0000'
go run ./cmd/server

# 3. Frontend auf http://localhost:4200
cd frontend
npm install
npm start
```

Ohne `LIVEKIT_URL` läuft alles außer Sprache. Mehrere Personen simulierst du mit verschiedenen
Browserprofilen, denn jedes Profil merkt sich je Raum nur einen Platz.

**Firefox** verbindet sich bei WebRTC nicht mit `127.0.0.1` und meldet dann „ICE failed, add a TURN
server“. Ein TURN-Server ist dafür nicht nötig. Starte den Medienserver stattdessen mit der Adresse
deines Rechners im lokalen Netz (siehe `ipconfig`):

```powershell
$env:NODE_IP = '192.168.0.10'
docker compose -f compose.dev.yaml up
```

**Zentrale lokal ausprobieren:** `go run ./cmd/central` läuft ohne `DOMAIN` unverschlüsselt auf
`localhost:8080` und ersetzt dann das Backend aus Schritt 2. `PUBLIC_IP` ist die Adresse deines Rechners
im lokalen Netz, `TURN_ADDR=:3478` schaltet TURN dazu. Den Spielserver startest du mit
`compose.host.yaml` und `CENTRAL_URL=http://host.docker.internal:8080`.

Tests: `go test ./...` in `backend`, `npm test` in `frontend`.

## Selbst hosten

Es gibt zwei Wege:

- **Eigene Webseite:** Seite und Spiele laufen zusammen unter deiner Domain.
- **Zentrale mit Spielservern:** Eine zentrale Webseite zeigt eine Auswahl von Spielservern. Jeder kann
  einen betreiben und braucht dafür weder Domain noch Zertifikat.

### Eigene Webseite

Du brauchst einen Server mit Docker, eine Domain, die auf ihn zeigt, und diese offenen Ports:

| Port     | Wofür                                          |
| -------- | ---------------------------------------------- |
| 80, 443  | Webseite und Verbindungsaufbau (Caddy, HTTPS)  |
| 7882/udp | Audio und Video                                |
| 7881/tcp | Ausweichweg ohne UDP, in Firefox unzuverlässig |

```sh
cp .env.example .env   # DOMAIN und LIVEKIT_API_SECRET eintragen
docker compose up -d --build
```

HTTPS ist Pflicht, weil Browser Mikrofon und Kamera sonst nicht freigeben. In Netzen, die nur Port 443
erlauben, funktioniert Sprache nicht, und ohne UDP ist sie in Firefox unzuverlässig. Für beides bräuchte
LiveKit zusätzlich TURN über TLS. Die Zentrale bringt das mit.

Ton und Video laufen über den Server. Sind 14 Personen mit Kamera in einem Raum, braucht er rund
46 Mbit/s Upload (gemessen, wenn alle gleichzeitig Ton senden), verteilt auf mehrere Räume deutlich weniger.

Partien liegen nur im Arbeitsspeicher: Ein Neustart beendet sie.

### Spielserver für eine Zentrale

Du brauchst einen Rechner mit Docker, eine öffentliche IPv4-Adresse und zwei offene Ports: **7882/udp**
und **7881/tcp**. Zu Hause richtest du dafür im Router Portweiterleitungen ein. Anschlüsse ohne eigene
IPv4-Adresse (DS-Lite, CGNAT) reichen nicht.

```sh
cp .env.example .env   # CENTRAL_URL und SERVER_NAME eintragen
docker compose -f compose.host.yaml up -d --build
docker compose -f compose.host.yaml logs -f
```

Im Log steht entweder `connected to the central site` oder welcher Port nicht erreichbar ist. Mehrere
Server an einem Anschluss brauchen verschiedene `MEDIA_UDP_PORT` und `MEDIA_TCP_PORT`.

- Alle Besucher der Zentrale können auf deinem Server Räume öffnen, höchstens `MAX_ROOMS` gleichzeitig.
  Für den Upload gilt dasselbe wie oben, und zwar je Raum.
- Verlassene Räume schließen nach 10 Minuten, während einer Partie nach einer Stunde.
- Wechselt deine IP-Adresse, meldet sich der Server von selbst neu an. Laufende Partien bleiben
  erhalten, Ton und Video setzen kurz aus.
- Im Volume `data` liegt das Geheimnis deines Servers. Geht es verloren, bekommt er eine neue Adresse.

### Zentrale

Du brauchst einen Server mit Docker und öffentlicher IPv4-Adresse sowie zwei DNS-Einträge, die auf ihn
zeigen: `spiel.example.org` und `turn.spiel.example.org`. Zertifikate holt sich die Zentrale selbst.

| Port            | Wofür                                                   |
| --------------- | ------------------------------------------------------- |
| 80/tcp          | Ausstellung der Zertifikate, Weiterleitung auf HTTPS    |
| 443/tcp         | Webseite, Verbindungen der Spielserver und TURN         |
| 30000–30199/udp | TURN: von hier gehen Audio und Video an die Spielserver |

```sh
cp .env.example .env   # DOMAIN eintragen
docker compose -f compose.central.yaml up -d --build
```

Audio und Video laufen normalerweise an der Zentrale vorbei. Nur für Leute, deren Netz den direkten Weg
sperrt, gehen sie über den eingebauten TURN-Server, in einem vollen Raum rund 3,5 Mbit/s je Person
herein und wieder hinaus.

Anmelden darf sich jeder Spielserver. Unerwünschte sperrst du mit `BLOCKED_SERVERS`: IDs (stehen im Log
und in den Raumlinks) oder IP-Adressen, durch Kommas getrennt. Nach Änderungen, die ältere Spielserver
nicht mehr verstehen, muss `Protocol` in `internal/tunnel` erhöht werden.

## Aufbau

```
backend/
  internal/table     Was alle Spiele teilen: Personen, Plätze, Räume, Türen; Schnittstelle Game
  internal/games     Liste aller Spiele, darunter je ein Paket mit den Regeln:
    led              Sternwarte, Werwölfe und Mafia, also alles mit Spielleitung
    wordspy          Wortspion
    carriages        Zwei Waggons
    council          Der Hafenrat
    gametest         Spielt für die Tests zufällige Partien
  internal/ballot    Geheime Wahl
  internal/roleset   Format der Rollensets und die mitgelieferten Sets
  internal/room      Räume, Zugangstoken, Benachrichtigung der Verbindungen
  internal/voice     LiveKit: Token je Gesprächsraum, Entfernen von Leuten, die ihn verlassen haben
  internal/httpapi   HTTP und WebSocket
  internal/tunnel    Verbindung zwischen Spielserver und Zentrale
  internal/media     LiveKit als Kindprozess eines Spielservers
  internal/central   Zentrale: Liste der Spielserver, Weiterleitung an sie
  internal/relay     TURN-Server der Zentrale
frontend/src/app/
  core/              Protokoll, Verbindung, Sprache
  room/              Bausteine für alle Spiele: Aufteilung der Seite, Kreis, Menüs, Chat, Räume, Sprache, Uhr
  games/             Ansichten je Spiel, erst bei Bedarf geladen
```

Drei Regeln halten Geheimnisse geheim und Fremde draußen:

- Clients bekommen nur, was die Person wissen darf. Das entscheidet die `view.go` jedes Spiels. Neue
  geheime Felder gehören auch in dessen Test (`TestPlayersOnlySeeTheirOwnSecrets` oder `secrets`).
- Jeder Gesprächsraum ist ein eigener LiveKit-Raum. Der Server stellt nur Token für den aktuellen Raum
  aus und wirft alle hinaus, die woanders hingehören.
- Spielserver sind für die Zentrale fremder Code. Ihre Antworten gehen nur durch `proxy.go`, das daraus
  reine Daten macht (Test `TestHostileServerCannotActAsThePage`). TURN erreicht nur angemeldete Server.

## Neues Spiel hinzufügen

Oft reicht ein **Rollenset**: Alles, was Nächte, Tage und eine Spielleitung hat, braucht nur eine
JSON-Datei (siehe unten). Für andere Regeln:

1. **Backend:** ein Paket unter `internal/games` mit `Kind()`. Es erfüllt die Schnittstelle
   `table.Game`. `table.Base` liefert Vorgaben für alles, was das Spiel nicht braucht. Danach ein
   Eintrag in `internal/games/games.go`.
2. **Frontend:** eine Ansicht unter `games/` und ein Eintrag in `games/registry.ts`. Kreis, Sprache,
   Einstellungen und vieles mehr liegen fertig in `room/`. Was wohin gehört, legt `room/board.ts` fest.
   Symbole kommen von [Lucide](https://lucide.dev) (`@lucide/angular`).
3. **Tests:** `gametest.Play` spielt ganze Partien mit zufälligen und unsinnigen Zügen, in jeder
   Personenzahl, und ruft bei jedem Schritt deine Prüfung auf, was jede Person sieht.

Als Vorlage eignet sich `wordspy`, das kleinste Spiel. Befehle wie `pick`, `move` oder `start` gehören
dem Raum (`internal/table/table.go`) und kommen beim Spiel nicht an.

Ältere Spielserver bieten neue Spiele einfach nicht an. `Protocol` muss dafür nicht erhöht werden.

## Eigene Rollensets

Die Spielleitung kann im Warteraum eine JSON-Datei laden. Vorlagen liegen in
[`backend/internal/roleset`](backend/internal/roleset): `sternwarte.json`, `werwoelfe.json`, `mafia.json`.

| Feld                        | Bedeutung                                                                  |
| --------------------------- | -------------------------------------------------------------------------- |
| `setup`                     | Vorschlag je Personenzahl: wie viele Rollen aus welcher Gruppe             |
| `firstNight`, `otherNights` | Reihenfolge in der Nacht, ohne Angabe schläft die Rolle                    |
| `max`                       | Wie viele Personen die Rolle haben können, sonst eine                      |
| `hint`                      | Hinweis, den nur die Spielleitung sieht                                    |
| `reminders`                 | Vorschläge für Marker, die zur Rolle passen                                |
| `den` (Gruppe)              | Die Gruppe wacht nachts gemeinsam in diesem Raum auf                       |
| `rules.vote`                | `nominations`: nacheinander mit Handzeichen, `ballot`: alle gleichzeitig   |
| `rules.talks`               | Nebenräume am Tag                                                          |
| `rules.reveal`              | Wer ausscheidet, dessen Rolle wird aufgedeckt                              |
| `rules.ghostVote`           | Ausgeschiedene haben noch eine Stimme                                      |
| `rules.travellers`          | Auch während der Partie kann noch jemand einsteigen                        |
| `rules.clockwise`           | Handzeichen werden reihum gezählt, `voteSeconds` ist die Zeit je Platz     |
| `nightInfo`                 | Schritte der Nacht, die zu keiner Rolle gehören                            |
| `jinxes`                    | Was gilt, wenn zwei bestimmte Rollen zusammentreffen                       |
| `words`                     | Wie Orte und Vorgänge heißen. `chamber` muss ein weibliches Hauptwort sein |

Fehlen `words` oder `rules`, gelten die der Sternwarte. Die Regeln außer `vote` lassen sich im Warteraum
umschalten.
