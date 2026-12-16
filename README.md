# Lying Circles

Ein Social-Deduction-Spiel für den Browser, zum Selbsthosten: Ihr sitzt im Kreis, einige lügen,
und ein Mensch leitet die Partie. Sprache und Video sind eingebaut, mit privaten Gesprächsräumen.
Mitspielen geht ohne Konto, nur mit einem Link.

Name, Rollen, Texte und Gestaltung sind eigenständig. Das mitgelieferte Rollenset heißt
„Die erloschene Sternwarte“.

## Ablauf einer Partie

1. Wer einen Raum öffnet, übernimmt die Spielleitung und verschickt den Link. Im Warteraum lässt sich
   eine zweite Person aus dem Kreis in die Spielleitung holen, mit denselben Rechten.
2. Die Spielleitung wählt Rollen aus, verteilt sie zufällig und beginnt die Partie.
3. **Nachts** sind alle allein in ihrer Kammer. Die Spielleitung besucht sie der Reihe nach oder
   schreibt ihnen. Was sie nachts ändert, wird erst am Morgen sichtbar.
4. **Tagsüber** ziehen sich alle in Gesprächsräume zurück. Türen lassen sich von innen abschließen.
5. Bei offenen **Nominierungen** sind alle im Kuppelsaal. Verbannt wird, wer die meisten Hände
   bekommt, mindestens aber von der Hälfte der Leuchtenden. Bei Gleichstand passiert nichts.
6. Erloschene reden weiter mit und haben noch genau eine Stimme.

Das System setzt keine Fähigkeiten selbst um. Das macht die Spielleitung.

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
35 Mbit/s Upload (gemessen, wenn alle gleichzeitig Ton senden), verteilt auf mehrere Räume deutlich weniger.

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
sperrt, gehen sie über den eingebauten TURN-Server, in einem vollen Raum rund 2,5 Mbit/s je Person
herein und wieder hinaus.

Anmelden darf sich jeder Spielserver. Unerwünschte sperrst du mit `BLOCKED_SERVERS`: IDs (stehen im Log
und in den Raumlinks) oder IP-Adressen, durch Kommas getrennt. Nach Änderungen, die ältere Spielserver
nicht mehr verstehen, muss `Protocol` in `internal/tunnel` erhöht werden.

## Aufbau

```
backend/
  internal/game      Regeln als Zustandsmaschine; view.go entscheidet, wer was sehen darf
  internal/roleset   Format der Rollensets und das mitgelieferte Set
  internal/room      Räume, Zugangstoken, Benachrichtigung der Verbindungen
  internal/voice     LiveKit: Token je Gesprächsraum, Entfernen von Leuten, die ihn verlassen haben
  internal/httpapi   HTTP und WebSocket
  internal/tunnel    Verbindung zwischen Spielserver und Zentrale
  internal/media     LiveKit als Kindprozess eines Spielservers
  internal/central   Zentrale: Liste der Spielserver, Weiterleitung an sie
  internal/relay     TURN-Server der Zentrale
frontend/src/app/
  core/              Protokoll, Verbindung, Sprache
  room/              Ansichten für alle
  leader/            Ansichten nur für die Spielleitung
```

Drei Regeln halten Geheimnisse geheim und Fremde draußen:

- Clients bekommen nur, was die Person wissen darf. Neue geheime Felder gehören in `view.go` und in
  den Test `TestPlayersOnlySeeTheirOwnSecrets`.
- Jeder Gesprächsraum ist ein eigener LiveKit-Raum. Der Server stellt nur Token für den aktuellen Raum
  aus und wirft alle hinaus, die woanders hingehören.
- Spielserver sind für die Zentrale fremder Code. Ihre Antworten gehen nur durch `proxy.go`, das daraus
  reine Daten macht (Test `TestHostileServerCannotActAsThePage`). TURN erreicht nur angemeldete Server.

## Eigene Rollensets

Die Spielleitung kann im Warteraum eine JSON-Datei laden. Vorlage:
[`backend/internal/roleset/sternwarte.json`](backend/internal/roleset/sternwarte.json).
`firstNight` und `otherNights` bestimmen die Reihenfolge in der Nacht, `setup` den Vorschlag je
Personenzahl, `hint` ist als Hinweis für die Spielleitung gedacht.
