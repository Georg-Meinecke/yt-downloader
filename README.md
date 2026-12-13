# YT Downloader

[![Release](https://img.shields.io/github/v/release/Georg-Meinecke/yt-downloader)](https://github.com/Georg-Meinecke/yt-downloader/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%2010%20%7C%2011-blue.svg)](#download)

A desktop app for **YouTube downloads** and **local file conversion**. One link, three
download modes – plus a converter tab, themes, English/German UI and a persistent history.

> **Deutsch:** siehe [README.de.md](README.de.md).

<p align="center">
  <img src="docs/screenshots/download-en.png" alt="Download view" width="360">
  &nbsp;
  <img src="docs/screenshots/converter-en.png" alt="Converter" width="360">
</p>

## Download

Grab the latest installer from the [Releases page](https://github.com/Georg-Meinecke/yt-downloader/releases):

- `YT-Downloader-<version>-setup.exe` – installer (recommended)
- `YT-Downloader-<version>-portable.exe` – single-file portable build

Windows 10/11, x64. No code signing yet, so SmartScreen may warn on the first run –
choose “More info” → “Run anyway” if you trust the file.

## Features

| Mode | Result |
|---|---|
| **Video only** | MP4 (H.264 preferred) or WebM – no audio track |
| **Audio only** | MP3 (320 kbps), M4A, WAV or FLAC |
| **Video + Audio** | **MKV** with separate video/audio streams (no re-encoding) or MP4 (H.264/AAC) |
| **Download everything** | Video, audio, video+audio, subtitles (DE/EN) and thumbnail in one step |

In the combined mode the audio stays its own stream inside the container, so you can edit it
independently of the video in your editor (DaVinci Resolve, Premiere, VEGAS, …).

- **Video info:** after analysing, a compact stats line (views, likes, dislikes, comments,
  upload date) plus a full detail grid: date/duration, exact counts, channel with subscriber
  count and link, category, language, resolution/FPS/bitrate, access status, age restriction,
  live status, tags and description – with a like/dislike bar and “open in browser”.
- **Playlists:** analyse a whole playlist and queue every video, or just the first one.
- **Subtitles:** optional German and/or English `.srt` next to the video (including
  auto-generated tracks). If a subtitle download fails (e.g. HTTP 429) the rest is fetched
  automatically without subtitles.
- **Thumbnail:** optional embedded cover (audio) and/or separate image file (JPG/PNG/WebP).
- **Parallel downloads:** 1–3 at a time, the rest wait in the queue.
- **History:** finished downloads survive restarts.
- **Done notification** with click-to-folder.
- **Converter tab:** MP4 (H.264/AAC), MKV remux (no re-encoding), WebM (VP9/Opus), MOV,
  MP3, M4A, WAV, FLAC, OGG/Opus and **image formats JPG, PNG, WebP, BMP** – with quality
  presets (CRF 18/23/28), resolution, audio bitrate, metadata and a batch queue. Images can
  be converted between each other, and a still frame can be extracted from a video.
- **Appearance:** dark, light, AMOLED or system – plus five accent colours. Language
  (English/German) and theme apply immediately. The app’s own icon shows in the window,
  taskbar, Alt-Tab and shortcuts.
- **Tools:** yt-dlp update button, update check (max once per 24 h), open data folder,
  reset settings.
- **App updates:** the installed version checks an update folder (or an optional http(s)
  URL) every minute and installs new versions silently in the background – running
  downloads/conversions finish first, then the app restarts. Settings and history survive.

## How the tools are provided

The installer bundles **yt-dlp**, **FFmpeg/FFprobe** and **Deno** (about 265 MB installer),
so the app works offline right after installation. On first start `yt-dlp.exe` is copied to
`%APPDATA%\yt-downloader\bin` (where `yt-dlp -U` can write), while FFmpeg/Deno are used
directly from the app resources.

If a tool file is ever missing (for example removed by an antivirus), the app detects it and
offers **“Repair now”** in the banner and under *Settings → Tools*. Repair copies the file
from the app resources if possible, otherwise downloads it from the official source over
HTTPS. FFmpeg and FFprobe are always kept in the same folder, because yt-dlp looks for
`ffprobe` next to `ffmpeg`.

<p align="center">
  <img src="docs/screenshots/settings-tools-en.png" alt="Settings → Tools" width="720">
</p>

Optionally the installer adds the bundled tools to your **user `PATH`** (no admin rights
required) – only if `yt-dlp`/`ffmpeg` are not already found on your system. This makes them
available for other programs and the terminal. The entry is removed on uninstall; Windows
applies `PATH` changes after the next sign-in or Explorer restart.

### Cookies from browsers

For age-restricted or bot-protected videos, enable *Cookies from browser* in the settings –
supported: Chrome, Edge, Firefox, Brave, Chromium, Opera, Vivaldi and Whale.
**Firefox works while it is running**; the Chromium-based browsers must be closed, because
Windows locks their cookie database exclusively (the app says so explicitly).

## Build it yourself

```bat
npm install
npm run fetch:bin
npm run dev
```

`fetch:bin` downloads `yt-dlp.exe`, `ffmpeg.exe`/`ffprobe.exe` and `deno.exe` into `bin/`.
Deno is needed by yt-dlp for the full YouTube extraction. If PowerShell blocks `npm`, use
`npm.cmd run dev` instead.

Production build:

```bat
npm run dist
```

Result in `dist/`:

- `YT-Downloader-<version>-setup.exe` – installer
- `YT-Downloader-<version>-portable.exe` – portable build

## Publishing a release

```bat
npm run release -- --minor
```

The script bumps the version, builds the installer, writes `latest.json` (with SHA-512)
into `dist/` and into `%APPDATA%\yt-downloader\updates\`. With `--github` it also creates a
GitHub release and uploads the installer, the portable build, `latest.json` and
`SHA256SUMS.txt` as assets.

A running installation detects the new version within about a minute and installs it
silently (or as soon as all downloads/conversions have finished).

- `npm run release -- --major` – bump major version
- `npm run release -- --no-bump` – rebuild and publish the current version
- `npm run release -- --skip-build` – only regenerate `latest.json` from an existing setup
- `npm run release -- --portable` – also build the portable EXE
- `npm run release -- --github` – create the GitHub release and upload assets

By default the app checks `https://github.com/Georg-Meinecke/yt-downloader/releases/latest/download/`
for updates. You can point the update source at any folder or http(s) URL in
*Settings → App updates*. The portable build and the dev mode do not self-update.

## Architecture

- **Electron + React + TypeScript**, built with electron-vite.
- `src/main` – main process: download manager (`manager.ts`), yt-dlp wrapper (`ytdlp.ts`),
  FFmpeg converter (`converter.ts`), tool discovery/repair (`binaries.ts`), updater
  (`updater.ts`), settings/history stores, Return-YouTube-Dislike client (`ryd.ts`).
- `src/renderer` – React UI (queue, converter, settings, i18n).
- `src/shared` – shared types and the German/English translation table.
- `scripts` – binary fetcher, icon generator, release script.

There is no telemetry. The app only talks to YouTube (via yt-dlp), the Return-YouTube-Dislike
API (video ID only, short timeout), and – if you configured one – your update source.

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) for the setup,
the code style and the pull-request checklist, and [SECURITY.md](SECURITY.md) for reporting
vulnerabilities. By participating you agree to the [Code of Conduct](CODE_OF_CONDUCT.md).

## Notes and disclaimers

- This project is **not affiliated with, endorsed by, or sponsored by YouTube or Google**.
  “YouTube” is a trademark of Google LLC.
- Please only download content you have the rights to. Downloading may violate YouTube’s
  Terms of Service – use at your own risk and only where it is legal.
- YouTube stopped showing dislikes in late 2021. The app queries the
  [Return-YouTube-Dislike API](https://returnyoutubedislikeapi.com) (video ID only, with a
  timeout and cache) and labels the values as **estimated**; if the query fails, the line is
  simply omitted.
- The converter works locally; audio-to-video is rejected, and no still frame can be
  extracted from pure audio files.

## License

Code in this repository is released under the [MIT License](LICENSE).

Bundled third-party tools have their own licenses – see
[THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md) and the [`licenses/`](licenses/)
folder. In particular, FFmpeg is distributed as a GPLv3 build and Deno under the MIT
license; both are invoked as separate programs and are not linked into this app.
