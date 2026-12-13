# YT Downloader

Desktop-App (Windows) für YouTube-Downloads und lokale Datei-Konvertierung. Ein Link, drei
Download-Modi – dazu ein Konverter-Tab, Themes, Deutsch/Englisch und persistenter Verlauf.

## Download-Modi

| Modus | Ergebnis |
|---|---|
| **Nur Video** | MP4 (H.264 bevorzugt) bzw. WebM – ohne Tonspur |
| **Nur Audio** | MP3 (320 kbps), M4A, WAV oder FLAC |
| **Video + Audio** | **MKV** mit getrennten Video-/Tonspuren (ohne Neukodierung) oder MP4 (H.264/AAC) |
| **Alles herunterladen** | Video, Audio, Video+Audio, Untertitel (DE/EN) und Thumbnail in einem Schritt |

Beim Kombi-Modus bleibt die Tonspur ein eigener Stream im Container. Dadurch lässt sie sich
im Schnittprogramm (DaVinci Resolve, Premiere, VEGAS, …) unabhängig vom Video bearbeiten.

### Alles herunterladen

Der Button neben „Herunterladen" holt alle Formate gleichzeitig. Vor dem Start wird gefragt,
ob die Dateien **als ZIP gebündelt** (ein Archiv pro Video, Einzeldateien werden danach
entfernt) oder **als einzelne Dateien** abgelegt werden sollen; außerdem lässt sich das
Thumbnail-Format (JPG/PNG/WebP) wählen. In der Warteschlange erscheint der Auftrag als ein
Job mit Teilfortschritt („Teil 2 von 3 · Audio"), ZIP-Fortschritt und Abbruch/Wiederholen.
Die Zwischendateien liegen vorübergehend in `%TEMP%\yt-downloader\bundle-<id>`.

### Alles als ZIP

Die Checkbox **„Alle Dateien als ZIP"** in der Download-Leiste (Standard: aktiv) packt alle
Dateien eines normalen Auftrags – Video/Audio, Untertitel und Thumbnail – nach dem Download
in eine einzige ZIP im Zielordner und entfernt die Einzeldateien. Erst nach erfolgreichem
Zippen wird gelöscht; beim Abbrechen bleiben die Einzeldateien erhalten. Die ZIP heißt wie
der Auftrag, z. B. `Titel [id].zip`.

## Funktionen

- **Video-Infos:** Nach dem Analysieren zeigt die Karte unter dem Titel eine kompakte
  Statuszeile (Aufrufe, Likes, Dislikes, Kommentare, Veröffentlichungsdatum) und dahinter
  alle Details auf einen Blick: Datum/Dauer, exakte Aufrufe/Likes/Dislikes/Kommentare,
  Kanal mit Abonnentenzahl und Link, Kategorie, Sprache, Auflösung/FPS/Bitrate, Freigabe,
  Altersfreigabe, Live-Status, Tags und Beschreibung – dazu ein Like/Dislike-Balken und
  „Im Browser öffnen".
- **Playlists:** komplette Playlist analysieren und alle Videos in die Warteschlange legen,
  oder nur das erste Video laden.
- **Untertitel:** optional deutsche und/oder englische Untertitel als `.srt` neben dem Video
  (inkl. automatisch generierter Spuren). Scheitert der Untertitel-Download (z. B. HTTP 429),
  lädt die App den Rest automatisch ohne Untertitel nach – sowohl beim Einzel-Download
  als auch beim Alles-Download.
- **Thumbnail:** optional als eingebettetes Cover (Audio) und/oder als eigene Bilddatei
  (JPG/PNG/WebP) neben dem Download.
- **Parallele Downloads:** 1–3 gleichzeitig, weitere Aufträge warten in der Queue.
- **Verlauf:** abgeschlossene Downloads bleiben über Neustarts hinweg erhalten.
- **Fertig-Benachrichtigung** mit Klick zum Ordner.
- **Datei-Konverter (eigener Tab):** MP4 (H.264/AAC), MKV-Remux (ohne Neukodierung),
  WebM (VP9/Opus), MOV, MP3, M4A, WAV, FLAC, OGG/Opus sowie **Bildformate JPG, PNG, WebP
  und BMP** – inklusive Qualitätsprofil (CRF 18/23/28 bzw. Bildqualität), Auflösung,
  Audio-Bitrate, Metadaten und Batch-Warteschlange. Bilder lassen sich untereinander
  umwandeln, aus Videos wird per Zeitpunkt (Sekunden, 0 = erstes Frame) ein Standbild.
- **Darstellung:** Dunkel, Hell, AMOLED oder System – plus fünf Akzentfarben. Sprache
  (Deutsch/Englisch) und Theme werden sofort übernommen. Das eigene Icon erscheint in
  Fenster, Taskleiste, Alt-Tab und Verknüpfungen.
- **Werkzeuge:** yt-dlp-Update per Klick, automatischer Update-Check (höchstens 1×/24 h),
  App-Datenordner öffnen, Einstellungen zurücksetzen.
- **Automatische App-Updates:** Die installierte Version prüft jede Minute einen Update-Ordner
  (oder optional eine http(s)-URL) und installiert neue Versionen still im Hintergrund –
  laufende Downloads/Konvertierungen werden vorher abgeschlossen, danach startet die App neu.
  Einstellungen und Verlauf bleiben dabei erhalten.

## Einmalige Einrichtung

```bat
npm install
npm run fetch:bin
```

`fetch:bin` lädt `yt-dlp.exe`, `ffmpeg.exe`/`ffprobe.exe` und `deno.exe` nach `bin/`.
Deno wird von yt-dlp für die vollständige YouTube-Extraktion benötigt.

## Entwickeln

```bat
npm run dev
```

> Hinweis: Falls PowerShell `npm` blockiert (Execution Policy), `npm.cmd run dev` verwenden.

## Fertige App bauen

```bat
npm run dist
```

Ergebnis in `dist/`:

- `YT-Downloader-<version>-setup.exe` – Installer
- `YT-Downloader-<version>-portable.exe` – portable Einzeldatei

Die Binaries werden mitgeliefert und beim ersten Start nach `%APPDATA%\yt-downloader\bin`
kopiert (ffmpeg/ffprobe/deno werden aus den App-Ressourcen genutzt). Dort kann yt-dlp über
die Einstellungen der App aktualisiert werden. Einstellungen und Verlauf liegen im selben
Datenordner (`settings.json`, `history.json`).

## Updates veröffentlichen

```bat
npm run release
```

Das Skript erhöht die Patch-Version, baut den NSIS-Installer und schreibt `latest.json` nach
`dist/` sowie nach `%APPDATA%\yt-downloader\updates\`. Eine laufende Installation erkennt das
Update innerhalb von etwa einer Minute und installiert es automatisch (bzw. sobald alle
Downloads/Konvertierungen abgeschlossen sind).

Optionen:

- `npm run release -- --minor` bzw. `--major` – Minor-/Major-Version erhöhen
- `npm run release -- --no-bump` – aktuelle Version neu bauen und veröffentlichen
- `npm run release -- --skip-build` – nur `latest.json` aus einem vorhandenen Setup schreiben
- `npm run release -- --portable` – zusätzlich die portable EXE bauen

Die Update-Quelle lässt sich in den Einstellungen unter **Werkzeuge → App-Updates** als Ordner
oder `http(s)`-Adresse eintragen. Leer bedeutet `%APPDATA%\yt-downloader\updates`. Die
Portable-Version und der Entwicklungsmodus aktualisieren sich nicht automatisch.

## Hinweise

- Ohne Code-Signing-Zertifikat zeigt Windows SmartScreen beim ersten Start eine Warnung.
- Bei Altersbeschränkungen oder Bot-Schutz in den Einstellungen „Cookies aus Browser“ aktivieren –
  unterstützt werden Chrome, Edge, Firefox, Brave, Chromium, Opera, Vivaldi und Whale.
  Firefox funktioniert auch bei laufendem Browser; die Chromium-Browser müssen geschlossen sein,
  weil Windows die Cookie-Datei sonst exklusiv sperrt (die App meldet das dann ausdrücklich).
- Der Konverter arbeitet lokal; Audio-zu-Video wird abgelehnt, aus reinen Audiodateien kann
  kein Standbild erzeugt werden.
- YouTube zeigt Dislikes seit Ende 2021 nicht mehr an. Die App fragt dafür die
  Return-YouTube-Dislike-API ab (nur Video-ID, mit Timeout und Cache) und kennzeichnet die
  Werte als **geschätzt**; scheitert die Abfrage, fehlt die Zeile einfach.
- Bitte nur Inhalte herunterladen, für die die nötigen Rechte vorliegen.

## Lizenzen / Drittanbieter

- **yt-dlp** – Unlicense (https://github.com/yt-dlp/yt-dlp)
- **FFmpeg** – BtbN-Windows-Build, GPLv3 (Quellen: https://github.com/BtbN/FFmpeg-Builds)
- **Deno** – MIT (https://github.com/denoland/deno)
- **Return-YouTube-Dislike-API** – Schätzwerte von Community-Daten (https://returnyoutubedislikeapi.com)
- **Electron / React** – MIT

Die Binaries werden beim Bauen aus den offiziellen Quellen geladen und mitgeliefert.
