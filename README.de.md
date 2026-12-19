# YT Downloader

[![Release](https://img.shields.io/github/v/release/Georg-Meinecke/yt-downloader)](https://github.com/Georg-Meinecke/yt-downloader/releases)
[![Lizenz: MIT](https://img.shields.io/badge/Lizenz-MIT-gelb.svg)](LICENSE)
[![Plattform](https://img.shields.io/badge/Plattform-Windows%20%7C%20macOS%20%7C%20Linux-blau.svg)](#download)

Desktop-App für **YouTube-Downloads** und **lokale Datei-Konvertierung** unter Windows,
macOS und Linux. Ein Link, drei Download-Modi – dazu ein Konverter-Tab, Themes,
Deutsch/Englisch und persistenter Verlauf.

<p align="center">
  <img src="docs/screenshots/download.png" alt="Downloader-Ansicht" width="360">
  &nbsp;
  <img src="docs/screenshots/converter.png" alt="Konverter" width="360">
</p>

> **English:** see [README.md](README.md).

## Web-Version

Dieselbe Oberfläche läuft auch im Browser – ohne Installation, gehostet auf GitHub Pages:

**→ <https://georg-meinecke.github.io/yt-downloader/>**

Die Web-Version analysiert YouTube-Links (Titel, Kanal und Thumbnail über YouTubes
oEmbed-Schnittstelle), merkt sich Sprache und Theme lokal und erzeugt den passenden
`yt-dlp`-Befehl für die gewählten Optionen – inklusive der erweiterten (SponsorBlock,
Clip, Codec/FPS, Bitrate, Netzwerk-Limits) – mit einem Klick kopierbar.

**Nicht möglich im Browser:** echte Downloads, Playlists, Cookies, Konvertierung, die
Frames-ZIP und Werkzeug-Reparatur. GitHub Pages liefert nur statische Dateien, hinter der
Seite stehen also kein `yt-dlp` und kein FFmpeg – die laufen lokal in der Desktop-App,
auf die die Web-Version verweist. Desktop-only-Optionen wie die Frames-ZIP sind in der
Web-Oberfläche ausgeblendet. Gebaut wird sie mit `npm run build:web` und automatisch über
den `Pages`-Workflow ausgeliefert, sobald sich der Renderer ändert.

## Download

Passendes Paket auf der [Releases-Seite](https://github.com/Georg-Meinecke/yt-downloader/releases):

| Plattform | Datei |
|---|---|
| Windows 10/11 (x64) | `YT-Downloader-<version>-setup.exe` – Installer (empfohlen) |
| Windows 10/11 (x64) | `YT-Downloader-<version>-portable.exe` – portable Einzeldatei |
| macOS (Apple Silicon) | `YT-Downloader-<version>-arm64.dmg` |
| macOS (Intel) | `YT-Downloader-<version>-x64.dmg` |
| Linux (x64) | `YT-Downloader-<version>-x86_64.AppImage` (alle Distributionen) |
| Linux (Debian/Ubuntu) | `YT-Downloader-<version>-amd64.deb` |

**Es gibt noch kein Code-Signing**, daher meldet jedes System beim ersten Start eine
Warnung:

- **Windows:** SmartScreen – „Weitere Informationen“ → „Trotzdem ausführen“.
- **macOS:** Gatekeeper blockiert Apps von unbekannten Entwicklern – Rechtsklick auf
  die App → **Öffnen** → „Öffnen“ (das Bundle ist nur ad-hoc signiert, auf Apple
  Silicon zwingend, zum Ausführen ausreichend).
- **Linux:** Falls das AppImage nicht startet, `chmod +x YT-Downloader-*.AppImage`
  ausführen; manche Distributionen verlangen zusätzlich User-Namespaces für den
  Electron-Sandbox (sonst `--no-sandbox`).

## Funktionen

| Modus | Ergebnis |
|---|---|
| **Nur Video** | MP4 (H.264 bevorzugt) bzw. WebM – ohne Tonspur |
| **Nur Audio** | MP3 (128–320 kbps wählbar), M4A, WAV oder FLAC |
| **Video + Audio** | **MKV** mit getrennten Video-/Tonspuren (ohne Neukodierung) oder MP4 (H.264/AAC) |
| **Alles herunterladen** | Video, Audio, Video+Audio, Untertitel (beliebige Sprachen) und Thumbnail – **einmal** geladen, Video- und Audiodatei entstehen lokal |

Beim Kombi-Modus bleibt die Tonspur ein eigener Stream im Container. Dadurch lässt sie sich
im Schnittprogramm (DaVinci Resolve, Premiere, VEGAS, …) unabhängig vom Video bearbeiten.

- **Video-Infos:** Statuszeile (Aufrufe, Likes, Dislikes, Kommentare, Veröffentlichungsdatum)
  und dahinter alle Details: Datum/Dauer, exakte Zahlen, Kanal mit Abonnentenzahl und Link,
  Kategorie, Sprache, Auflösung/FPS/Bitrate, Freigabe, Altersbeschränkung, Live-Status, Tags
  und Beschreibung – dazu ein Like/Dislike-Balken und „Im Browser öffnen“.
- **Playlists:** komplette Playlist analysieren und alle Videos in die Warteschlange legen,
  nur das erste laden oder mit dem Playlist-Picker einzelne Videos auswählen.
- **Batch-Links:** beliebig viele Links einfügen (eine pro Zeile, durch Komma oder
  Leerzeichen getrennt). Doppelte Videos – auch mit unterschiedlichen Tracking-Parametern –
  werden nur einmal eingereiht.
- **Pause & Fortsetzen:** einzelne Aufträge oder die ganze Warteschlange pausieren und
  später weiterladen; angefangene Dateien bleiben erhalten und werden mit `--continue`
  fortgesetzt.
- **Presets / Smart Mode:** fünf eingebaute Presets (Video 1080p MP4, Video beste Qualität,
  Audio MP3 320, Audio FLAC, Archiv MKV) plus eigene gespeicherte Presets übernehmen Modus,
  Format und das komplette Optionsprofil mit einem Klick.
- **Download-Archiv:** merkt sich, welches Video in welcher Ausgabeart bereits geladen wurde,
  und überspringt Duplikate automatisch (einstellbar, mit Leeren-Button).
- **Untertitel:** beliebige Sprachcodes (z. B. `de, en, es, pt-br`) als `.srt` neben dem
  Video, optional inklusive automatisch generierter Spuren und/oder eingebettet ins Video.
  Scheitert der Untertitel-Download (z. B. HTTP 429), lädt die App den Rest automatisch ohne
  Untertitel nach.
- **Job-Log:** der Log-Button bei aktiven und abgeschlossenen Aufträgen zeigt die komplette
  `yt-dlp`/FFmpeg-Ausgabe (außerdem unter `<App-Daten>/logs/<id>.log` gespeichert).
- **Thumbnail:** als eingebettetes Cover (Audio) und/oder eigene Bilddatei (JPG/PNG/WebP).
- **Frames-ZIP (nur Desktop):** unter *Erweiterte Optionen → Dateien* kannst du zusätzlich
  **jedes Einzelbild im Original-Framerate des Videos** als `<Name> - Frames.zip` neben
  die Hauptdatei legen – wahlweise JPG (kleiner) oder PNG (verlustfrei, größer), im ZIP
  als `frames/00000001.jpg` … abgelegt. Das kann sehr groß werden und dauern; die Option
  ist nicht verfügbar bei reinen Audio-Downloads, beim „Alles herunterladen“-Bundle, beim
  Aufteilen in eine Datei pro Kapitel oder in der Web-Version.
- **Erweiterte Optionen** (einklappbar unter der Download-Leiste): bevorzugter Codec
  (H.264/VP9/AV1), FPS-Limit (30/60), Audio-Bitrate (128–320 kbps), **SponsorBlock**
  (Segmente markieren oder herausschneiden, nach Kategorie), **Clip** (Start/Ende –
  nur dieser Teil wird geladen), eingebettete Untertitel, eine Datei pro Kapitel,
  die Frames-ZIP (nur Desktop) sowie Info-JSON/Description als Zusatzdateien.
- **Netzwerk & Experten:** Tempo-Limit (`--limit-rate`), parallele Fragmente (Standard 8,
  wählbar 1–16), Proxy und beliebige zusätzliche `yt-dlp`-Argumente. Diese Optionen teilen
  sich Desktop und Web-Version, der kopierbare Befehl bleibt dadurch identisch mit einem
  echten Download.
- **Fortschritt:** jeder aktive Auftrag zeigt einen Ring mit dem Gesamtprozentwert,
  geladenen/gesamten Bytes, Speed, Restzeit und Fragmentanzahl – plus einer Checkliste,
  was genau noch fehlt (Video+Audio, Untertitel, Thumbnail, Video-Datei, Audio-Datei,
  ZIP), je Schritt mit ✓ / ● / ○.
- **Schnellere Downloads:** standardmäßig acht parallele Fragmente, und „Alles
  herunterladen“ lädt den Video+Audio-Stream nur **einmal** – Video- und Audiodatei
  werden lokal mit FFmpeg abgeleitet (Stream-Copy bzw. Konvertierung), statt ein
  zweites und drites Mal geladen zu werden. Das halbiert die Netzlast ungefähr.
- **Parallele Downloads:** 1–3 gleichzeitig, weitere warten in der Queue.
- **Verlauf:** abgeschlossene Downloads bleiben über Neustarts hinweg erhalten.
- **Fertig-Benachrichtigung** mit Klick zum Ordner.
- **Konverter-Tab:** MP4 (H.264/AAC), MKV-Remux (ohne Neukodierung), WebM (VP9/Opus), MOV,
  MP3, M4A, WAV, FLAC, OGG/Opus sowie **Bildformate JPG, PNG, WebP und BMP** – inklusive
  Qualitätsprofil (CRF 18/23/28), Auflösung, Audio-Bitrate, Metadaten und Batch-Queue.
- **Darstellung:** Dunkel, Hell, AMOLED oder System – plus fünf Akzentfarben. Sprache
  (12 Sprachen: Deutsch, Englisch, Spanisch, Französisch, Italienisch, Niederländisch,
  Polnisch, Portugiesisch (Brasilien), Russisch, Türkisch, Japanisch und vereinfachtes
  Chinesisch) und Theme werden sofort übernommen; neue Installationen starten auf Englisch.
  Das eigene Icon erscheint in Fenster, Taskleiste/Dock, Alt-Tab und Verknüpfungen.
- **Werkzeuge:** yt-dlp-Update per Klick, Update-Check (höchstens 1×/24 h), App-Datenordner
  öffnen, Einstellungen zurücksetzen.
- **App-Updates:** Die installierte Version prüft etwa einmal pro Minute `latest.json`
  (standardmäßig GitHub-Releases) und installiert neue Versionen im Hintergrund: auf
  Windows still, auf Linux automatisch (AppImage ersetzt sich selbst), auf macOS wird
  das heruntergeladene Update-DMG geöffnet, damit du die App in den Programme-Ordner
  ziehen kannst. Einstellungen und Verlauf bleiben erhalten; laufende Aufträge werden
  vorher abgeschlossen.

## So werden die Werkzeuge bereitgestellt

Jeder Installer bringt die Werkzeuge **für seine eigene Plattform** mit – **yt-dlp**,
**FFmpeg/FFprobe** und **Deno** (unter Windows rund 265 MB), damit die App direkt nach
der Installation offline funktioniert. Beim ersten Start wird `yt-dlp` in den
schreibbaren App-Datenordner kopiert (dort kann `yt-dlp -U` schreiben), FFmpeg/Deno
werden aus den App-Ressourcen genutzt:

| Plattform | Werkzeuge |
|---|---|
| Windows | `yt-dlp.exe`, `ffmpeg.exe`/`ffprobe.exe` (BtbN-GPL-Build), `deno.exe` |
| macOS (x64/arm64) | `yt-dlp_macos`, `ffmpeg`/`ffprobe` (statischer GPL-Build), `deno` |
| Linux (x64/arm64) | `yt-dlp_linux`, `ffmpeg`/`ffprobe` (statischer GPL-Build), `deno` |

Falls eine Werkzeug-Datei fehlt (z. B. von einem Antivirus gelöscht), erkennt das die App
und bietet **„Jetzt reparieren“** im Banner und unter *Einstellungen → Werkzeuge* an. Die
Reparatur kopiert die Datei aus den App-Ressourcen, falls möglich, und lädt sie sonst von
der offiziellen Quelle per HTTPS nach – auf jeder Plattform, ganz ohne PowerShell oder
andere Systemwerkzeuge. FFmpeg und FFprobe werden immer zusammen im selben Ordner
gehalten, weil yt-dlp `ffprobe` neben `ffmpeg` sucht.

<p align="center">
  <img src="docs/screenshots/settings-tools.png" alt="Einstellungen → Werkzeuge" width="720">
</p>

**Nur unter Windows:** optional trägt der Installer die mitgelieferten Werkzeuge in
deinen **Benutzer-`PATH`** ein (keine Adminrechte nötig) – aber nur, wenn `yt-dlp`/`ffmpeg`
auf dem System noch nicht gefunden werden. Dadurch sind sie auch für andere Programme und
die Kommandozeile nutzbar. Der Eintrag wird bei der Deinstallation entfernt; Windows
übernimmt `PATH`-Änderungen erst nach der nächsten Anmeldung bzw. dem Explorer-Neustart.
Unter macOS/Linux liegen die Werkzeuge im App-Bundle – trage diesen Ordner selbst in
deinen `PATH` ein, wenn du sie von der Kommandozeile aufrufen möchtest.

### Cookies aus Browsern

Für Altersbeschränkungen oder Bot-Schutz in den Einstellungen „Cookies aus Browser“
aktivieren – unterstützt werden Chrome, Edge, Firefox, Brave, Chromium, Opera, Vivaldi und
Whale. **Firefox funktioniert auch bei laufendem Browser**; die Chromium-Browser müssen
geschlossen sein, weil das Betriebssystem die Cookie-Datei sonst exklusiv sperrt (die App
meldet das dann ausdrücklich).

## Selbst bauen

Node.js 20+ erforderlich (24 empfohlen).

```sh
npm install
npm run fetch:bin
npm run dev
```

`fetch:bin` lädt die Werkzeuge **für deine Plattform** nach `bin/` – Windows bekommt
`yt-dlp.exe`, `ffmpeg.exe`/`ffprobe.exe`, `deno.exe`, macOS/Linux dieselben Werkzeuge
ohne `.exe` (macOS das universelle `yt-dlp_macos`, Linux den passenden x64/arm64-Build).
Deno wird von yt-dlp für die vollständige YouTube-Extraktion benötigt. Falls PowerShell
`npm` blockiert, `npm.cmd run dev` verwenden.

Produktions-Build für die aktuelle Plattform:

```sh
npm run dist
```

Ergebnis in `dist/`:

| Plattform | Ausgabe |
|---|---|
| Windows | `YT-Downloader-<version>-setup.exe`, `…-portable.exe` |
| macOS | `YT-Downloader-<version>-arm64.dmg` (bzw. `-x64`) |
| Linux | `YT-Downloader-<version>-x86_64.AppImage`, `…-amd64.deb` |

`npm run dist:win`, `npm run dist:mac` und `npm run dist:linux` sind gleichwertige
Kurzformen; macOS-/Linux-Pakete lassen sich nur auf dem jeweiligen Betriebssystem bauen.

Web-Version (statische Seite für GitHub Pages):

```sh
npm run build:web     # -> dist-web/
npm run preview:web   # lokal ausliefern
```

## Release veröffentlichen

Die vollständigen Regeln stehen in [RELEASE_POLICY.md](RELEASE_POLICY.md). Kurz:

- **Small Updates** (Web-only-Code, Doku, CI, Checks, Skripte) brauchen keinen Full
  Release: `npm run release:check` und `npm run verify` ausführen, committen und auf
  `main` pushen. GitHub Pages deployt Web-Änderungen automatisch; kleine
  Desktop-Änderungen werden auf `main` gesammelt und mit dem nächsten Full Release
  gebündelt.
- **Full Releases** sind nötig, sobald Desktop-Nutzer eine Änderung erhalten sollen.
  Sie werden für **alle Plattformen** von GitHub Actions gebaut:

1. `npm run release:check` ausführen, die Version in `package.json` und
   `package-lock.json` erhöhen (z. B. `npm run release -- --minor`) und
   `CHANGELOG.md` aktualisieren:
   ```sh
   npm run release -- --minor     # erhöht package.json + package-lock.json und baut die lokalen Pakete
   ```
2. `npm run verify` ausführen, dann committen, auf `main` pushen, taggen und pushen:
   ```sh
   git add -A && git commit -m "Release <version>"
   git push origin main
   git tag v<version>
   git push origin v<version>
   ```
3. Der `Release`-Workflow baut Windows, macOS (x64 + arm64) und Linux, führt die
   Fragment-Dateien zu `latest.json` zusammen und veröffentlicht das Release samt
   `SHA256SUMS.txt`.

Nie Teil-Releases für nur eine Plattform veröffentlichen – dem Update-Feed fehlt dann
der Eintrag für die anderen Plattformen und deren Auto-Updater bekommt keine Updates
mehr. Lokale `--github`-Builds sind nur zum Testen gedacht.

Release-Flags:

- `npm run release -- --major` / `--minor` – Version erhöhen (Standard: Patch)
- `npm run release -- --no-bump` – aktuelle Version neu bauen/veröffentlichen
- `npm run release -- --skip-build` – nur das Update-Fragment neu schreiben
- `npm run release -- --portable` – zusätzlich die portable EXE bauen (Windows)
- `npm run release -- --github` – GitHub-Release aus einem lokalen Build anlegen/ergänzen

Standardmäßig prüft die App `https://github.com/Georg-Meinecke/yt-downloader/releases/latest/download/`
auf Updates. Der Feed (`latest.json`) enthält pro Plattform einen Eintrag, sodass jede
Installation nur ihr eigenes Paket installiert. Die Update-Quelle lässt sich in den
Einstellungen unter **App-Updates** als Ordner oder `http(s)`-Adresse eintragen.
Portable-Version und Entwicklungsmodus aktualisieren sich nicht automatisch; unter
Linux ersetzt sich nur das AppImage, eine `.deb`-Installation öffnet die Release-Seite.

## Architektur

- **Electron + React + TypeScript**, gebaut mit electron-vite.
- `src/main` – Hauptprozess: Download-Manager (`manager.ts`), yt-dlp-Wrapper (`ytdlp.ts`),
  FFmpeg-Konverter (`converter.ts`), FFmpeg-Helfer zum Ableiten der „Alles“-Dateien aus
  einem einzigen Download (`ffmpeg.ts`), Werkzeug-Erkennung/-Reparatur (`binaries.ts`),
  Plattform-Mapping und Werkzeug-Quellen (`platform.ts`), Child-Prozess-Helfer
  (`proc.ts`), ZIP-Leser ohne Abhängigkeiten (`unzip.ts`), Updater (`updater.ts`),
  Settings-/Verlauf-/Archiv-Speicher, Return-YouTube-Dislike-Client (`ryd.ts`).
- `src/renderer` – React-UI (Warteschlange mit Fortschritts-Grafik, Konverter,
  Einstellungen, i18n).
- `src/renderer/src/api` – API-Adapter: `electron.ts` kapselt den Preload-/IPC-Bridge,
  `web.ts` implementiert dieselbe Schnittstelle im Browser (oEmbed-Metadaten,
  Einstellungen in `localStorage`); `index.ts` wählt zur Laufzeit aus – der UI-Code
  ist dadurch in beiden Apps identisch.
- `src/shared` – gemeinsame Typen, die Übersetzungstabelle Deutsch/Englisch, der
  yt-dlp-Format-Selektor, die Download-Optionen mit Validierung, der Argument-Builder
  (`args.ts`), der Desktop-Download und Web-Befehl identisch hält, sowie URL-/Batch-Helfer
  (`url.ts`), Archiv-Schlüssel/-Arten (`archive.ts`) und Preset-/Profil-Helfer
  (`profile.ts`) (`npm run check:args` sichert das mit 100 Prüfungen ab). Die
  UI-Übersetzungen liegen in `src/shared/locales/*.json`; Englisch ist Standard- und
  Fallback-Sprache, und `npm run check:i18n` prüft, dass alle Sprachen dieselben Keys und
  Platzhalter haben.
- `scripts` – Binary-Fetcher (plattformabhängig), Icon-Generator (ICO/PNG/ICNS),
  Release-Build und Feed-Zusammenführung.
- `vite.web.config.mts` – eigener Web-Build (`npm run build:web`), den der
  `Pages`-Workflow auf GitHub Pages ausliefert.

Es gibt keine Telemetrie. Die App spricht nur mit YouTube (über yt-dlp), der
Return-YouTube-Dislike-API (nur Video-ID, mit Timeout) und – sofern eingestellt – deiner
Update-Quelle.

## Mitwachen

Beiträge sind willkommen. Lies bitte [CONTRIBUTING.md](CONTRIBUTING.md) für Setup, Code-Style
und Pull-Request-Checkliste, [RELEASE_POLICY.md](RELEASE_POLICY.md) für die Release-Regeln
sowie [SECURITY.md](SECURITY.md) für die Meldung von Schwachstellen.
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
