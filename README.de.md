# YT Downloader

[![Release](https://img.shields.io/github/v/release/Georg-Meinecke/yt-downloader)](https://github.com/Georg-Meinecke/yt-downloader/releases)
[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-gelb.svg)](LICENSE)
[![Plattform](https://img.shields.io/badge/Plattform-Windows%2010%20%7C%2011-blau.svg)](#download)

Desktop-App (Windows) für **YouTube-Downloads** und **lokale Datei-Konvertierung**. Ein Link,
drei Download-Modi – dazu ein Konverter-Tab, Themes, Deutsch/Englisch und persistenter Verlauf.

<p align="center">
  <img src="docs/screenshots/download.png" alt="Downloader-Ansicht" width="360">
  &nbsp;
  <img src="docs/screenshots/converter.png" alt="Konverter" width="360">
</p>

> **English:** see [README.md](README.md).

## Download

Den neuesten Installer auf der [Releases-Seite](https://github.com/Georg-Meinecke/yt-downloader/releases):

- `YT-Downloader-<version>-setup.exe` – Installer (empfohlen)
- `YT-Downloader-<version>-portable.exe` – portable Einzeldatei

Windows 10/11, x64. Noch kein Code-Signing, daher warnt SmartScreen beim ersten Start –
bei „Weitere Informationen“ → „Trotzdem ausführen“, wenn du der Datei vertraust.

## Funktionen

| Modus | Ergebnis |
|---|---|
| **Nur Video** | MP4 (H.264 bevorzugt) bzw. WebM – ohne Tonspur |
| **Nur Audio** | MP3 (320 kbps), M4A, WAV oder FLAC |
| **Video + Audio** | **MKV** mit getrennten Video-/Tonspuren (ohne Neukodierung) oder MP4 (H.264/AAC) |
| **Alles herunterladen** | Video, Audio, Video+Audio, Untertitel (DE/EN) und Thumbnail in einem Schritt |

Beim Kombi-Modus bleibt die Tonspur ein eigener Stream im Container. Dadurch lässt sie sich
im Schnittprogramm (DaVinci Resolve, Premiere, VEGAS, …) unabhängig vom Video bearbeiten.

- **Video-Infos:** Statuszeile (Aufrufe, Likes, Dislikes, Kommentare, Veröffentlichungsdatum)
  und dahinter alle Details: Datum/Dauer, exakte Zahlen, Kanal mit Abonnentenzahl und Link,
  Kategorie, Sprache, Auflösung/FPS/Bitrate, Freigabe, Altersbeschränkung, Live-Status, Tags
  und Beschreibung – dazu ein Like/Dislike-Balken und „Im Browser öffnen“.
- **Playlists:** komplette Playlist analysieren und alle Videos in die Warteschlange legen.
- **Untertitel:** deutsche und/oder englische `.srt` neben dem Video (inkl. automatisch
  generierter Spuren). Scheitert der Untertitel-Download (z. B. HTTP 429), lädt die App den
  Rest automatisch ohne Untertitel nach.
- **Thumbnail:** als eingebettetes Cover (Audio) und/oder eigene Bilddatei (JPG/PNG/WebP).
- **Parallele Downloads:** 1–3 gleichzeitig, weitere warten in der Queue.
- **Verlauf:** abgeschlossene Downloads bleiben über Neustarts hinweg erhalten.
- **Fertig-Benachrichtigung** mit Klick zum Ordner.
- **Konverter-Tab:** MP4 (H.264/AAC), MKV-Remux (ohne Neukodierung), WebM (VP9/Opus), MOV,
  MP3, M4A, WAV, FLAC, OGG/Opus sowie **Bildformate JPG, PNG, WebP und BMP** – inklusive
  Qualitätsprofil (CRF 18/23/28), Auflösung, Audio-Bitrate, Metadaten und Batch-Queue.
- **Darstellung:** Dunkel, Hell, AMOLED oder System – plus fünf Akzentfarben. Sprache
  (Deutsch/Englisch) und Theme werden sofort übernommen. Das eigene Icon erscheint in
  Fenster, Taskleiste, Alt-Tab und Verknüpfungen.
- **Werkzeuge:** yt-dlp-Update per Klick, Update-Check (höchstens 1×/24 h), App-Datenordner
  öffnen, Einstellungen zurücksetzen.
- **App-Updates:** Die installierte Version prüft jede Minute einen Update-Ordner
  (oder optional eine http(s)-URL) und installiert neue Versionen still im Hintergrund.

## So werden die Werkzeuge bereitgestellt

Der Installer bringt **yt-dlp**, **FFmpeg/FFprobe** und **Deno** mit (Setup rund 265 MB),
damit die App direkt nach der Installation offline funktioniert. Beim ersten Start wird
`yt-dlp.exe` nach `%APPDATA%\yt-downloader\bin` kopiert (dort kann `yt-dlp -U` schreiben),
FFmpeg/Deno werden aus den App-Ressourcen genutzt.

Falls eine Werkzeug-Datei fehlt (z. B. von einem Antivirus gelöscht), erkennt das das die App
und bietet **„Jetzt reparieren“** im Banner und unter *Einstellungen → Werkzeuge* an. Die
Reparatur kopiert die Datei aus den App-Ressourcen, falls möglich, und lädt sie sonst von der
offiziellen Quelle per HTTPS nach. FFmpeg und FFprobe werden immer zusammen im selben Ordner
gehalten, weil yt-dlp `ffprobe` neben `ffmpeg` sucht.

<p align="center">
  <img src="docs/screenshots/settings-tools.png" alt="Einstellungen → Werkzeuge" width="720">
</p>

Optional trägt der Installer die mitgelieferten Werkzeuge in deinen **Benutzer-`PATH`** ein
(keine Adminrechte nötig) – aber nur, wenn `yt-dlp`/`ffmpeg` auf dem System noch nicht
gefunden werden. Dadurch sind sie auch für andere Programme und die Kommandozeile nutzbar.
Der Eintrag wird bei der Deinstallation entfernt; Windows übernimmt `PATH`-Änderungen erst
nach der nächsten Anmeldung bzw. dem Explorer-Neustart.

### Cookies aus Browsern

Für Altersbeschränkungen oder Bot-Schutz in den Einstellungen „Cookies aus Browser“
aktivieren – unterstützt werden Chrome, Edge, Firefox, Brave, Chromium, Opera, Vivaldi und
Whale. **Firefox funktioniert auch bei laufendem Browser**; die Chromium-Browser müssen
geschlossen sein, weil Windows die Cookie-Datei sonst exklusiv sperrt (die App meldet das
dann ausdrücklich).

## Selbst bauen

```bat
npm install
npm run fetch:bin
npm run dev
```

`fetch:bin` lädt `yt-dlp.exe`, `ffmpeg.exe`/`ffprobe.exe` und `deno.exe` nach `bin/`. Deno
wird von yt-dlp für die vollständige YouTube-Extraktion benötigt. Falls PowerShell `npm`
blockiert, `npm.cmd run dev` verwenden.

Produktions-Build:

```bat
npm run dist
```

Ergebnis in `dist/`:

- `YT-Downloader-<version>-setup.exe` – Installer
- `YT-Downloader-<version>-portable.exe` – portable EXE

## Release veröffentlichen

```bat
npm run release -- --minor
```

Das Skript erhöht die Version, baut den Installer und schreibt `latest.json` (mit SHA-512)
nach `dist/` sowie nach `%APPDATA%\yt-downloader\updates\`. Mit `--github` wird zusätzlich
ein GitHub-Release angelegt und Installer, Portable, `latest.json` und `SHA256SUMS.txt`
als Assets hochgeladen.

Eine laufende Installation erkennt das Update innerhalb von etwa einer Minute und
installiert es automatisch (bzw. sobald alle Aufträge abgeschlossen sind).

- `npm run release -- --major` – Major-Version erhöhen
- `npm run release -- --no-bump` – aktuelle Version neu bauen/veröffentlichen
- `npm run release -- --skip-build` – nur `latest.json` aus vorhandenem Setup schreiben
- `npm run release -- --portable` – zusätzlich die portable EXE bauen
- `npm run release -- --github` – GitHub-Release anlegen und Assets hochladen

Standardmäßig prüft die App `https://github.com/Georg-Meinecke/yt-downloader/releases/latest/download/`
auf Updates. Die Update-Quelle lässt sich in den Einstellungen unter **App-Updates** als
Ordner oder `http(s)`-Adresse eintragen. Portable-Version und Entwicklungsmodus
aktualisieren sich nicht automatisch.

## Architektur

- **Electron + React + TypeScript**, gebaut mit electron-vite.
- `src/main` – Hauptprozess: Download-Manager (`manager.ts`), yt-dlp-Wrapper (`ytdlp.ts`),
  FFmpeg-Konverter (`converter.ts`), Werkzeug-Erkennung/-Reparatur (`binaries.ts`),
  Updater (`updater.ts`), Settings-/Verlauf-Speicher, Return-YouTube-Dislike-Client (`ryd.ts`).
- `src/renderer` – React-UI (Warteschlange, Konverter, Einstellungen, i18n).
- `src/shared` – gemeinsame Typen und die Übersetzungstabelle Deutsch/Englisch.
- `scripts` – Binary-Fetcher, Icon-Generator, Release-Skript.

Es gibt keine Telemetrie. Die App spricht nur mit YouTube (über yt-dlp), der
Return-YouTube-Dislike-API (nur Video-ID, mit Timeout) und – sofern eingestellt – deiner
Update-Quelle.

## Mitwachen

Beiträge sind willkommen. Lies bitte [CONTRIBUTING.md](CONTRIBUTING.md) für Setup, Code-Style
und Pull-Request-Checkliste sowie [SECURITY.md](SECURITY.md) für die Meldung von Schwachstellen.
Mit deiner Teilnahme stimmst du dem [Code of Conduct](CODE_OF_CONDUCT.md) zu.

## Hinweise und Disclaimer

- Dieses Projekt steht **nicht in Verbindung mit YouTube oder Google**, wird von ihnen weder
  unterstützt noch gesponsert. „YouTube“ ist eine Marke von Google LLC.
- Bitte lade nur Inhalte herunter, für die du die nötigen Rechte hast. Herunterladen kann den
  Nutzungsbedingungen von YouTube widersprechen – Nutzung auf eigene Gefahr und nur dort,
  wo es legal ist.
- YouTube zeigt Dislikes seit Ende 2021 nicht mehr an. Die App fragt dafür die
  [Return-YouTube-Dislike-API](https://returnyoutubedislikeapi.com) ab (nur Video-ID, mit
  Timeout und Cache) und kennzeichnet die Werte als **geschätzt**; scheitert die Abfrage,
  fehlt die Zeile einfach.
- Der Konverter arbeitet lokal; Audio-zu-Video wird abgelehnt, aus reinen Audiodateien kann
  kein Standbild erzeugt werden.

## Lizenz

Der Code in diesem Repository steht unter der [MIT-Lizenz](LICENSE).

Gebündelte Drittanbieter-Werkzeuge haben eigene Lizenzen – siehe
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) und den Ordner [`licenses/`](licenses/).
Insbesondere wird FFmpeg als GPLv3-Build verteilt, Deno unter der MIT-Lizenz; beide werden
als separate Programme aufgerufen und sind nicht in diese App eingebunden.
