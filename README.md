# YT Downloader

[![Release](https://img.shields.io/github/v/release/Georg-Meinecke/yt-downloader)](https://github.com/Georg-Meinecke/yt-downloader/releases)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Platform](https://img.shields.io/badge/platform-Windows%20%7C%20macOS%20%7C%20Linux-blue.svg)](#download)

A desktop app for **YouTube downloads** and **local file conversion**. One link, three
download modes – plus a converter tab, themes, English/German UI and a persistent history.

> **Deutsch:** siehe [README.de.md](README.de.md).

<p align="center">
  <img src="docs/screenshots/download-en.png" alt="Download view" width="360">
  &nbsp;
  <img src="docs/screenshots/converter-en.png" alt="Converter" width="360">
</p>

## Web version

The same UI also runs in the browser – no installation, hosted on GitHub Pages:

**→ <https://georg-meinecke.github.io/yt-downloader/>**

It analyses a YouTube link (title, channel and thumbnail via YouTube's oEmbed
endpoint), keeps your language/theme settings locally, and builds the exact
`yt-dlp` command for the options you picked – including the advanced ones
(SponsorBlock, clip, codec/frame rate, bitrate, network limits) – ready to copy
with one click.

**Not possible in the browser:** actual downloads, playlists, cookies, conversion,
the frame ZIP and tool repair. GitHub Pages only serves static files, so there is no
`yt-dlp` or FFmpeg behind the page – those run locally in the desktop app, which the web
version links to. Desktop-only options such as the frame ZIP are hidden in the web UI.
The page is built with `npm run build:web` and deployed automatically by the `Pages`
workflow whenever the renderer changes.

## Download

Grab the latest build for your system from the
[Releases page](https://github.com/Georg-Meinecke/yt-downloader/releases):

| Platform | File |
|---|---|
| Windows 10/11 (x64) | `YT-Downloader-<version>-setup.exe` – installer (recommended) |
| Windows 10/11 (x64) | `YT-Downloader-<version>-portable.exe` – single-file portable build |
| macOS (Apple Silicon) | `YT-Downloader-<version>-arm64.dmg` |
| macOS (Intel) | `YT-Downloader-<version>-x64.dmg` |
| Linux (x64) | `YT-Downloader-<version>-x86_64.AppImage` (all distributions) |
| Linux (Debian/Ubuntu) | `YT-Downloader-<version>-amd64.deb` |

**Nothing is code-signed yet**, so expect platform warnings on the first run:

- **Windows:** SmartScreen – “More info” → “Run anyway”.
- **macOS:** Gatekeeper blocks apps from unidentified developers – right-click the
  app → **Open** → “Open” (the bundle is only ad-hoc signed, which is required on
  Apple Silicon and sufficient to run it).
- **Linux:** the AppImage may need `chmod +x` if your browser stripped the
  permission (`chmod +x YT-Downloader-*.AppImage`). Some distributions also require
  user namespaces for Electron sandboxing; if the app does not start, try
  `--no-sandbox`.

## Features

| Mode | Result |
|---|---|
| **Video only** | MP4 (H.264 preferred) or WebM – no audio track |
| **Audio only** | MP3 (128–320 kbps selectable), M4A, WAV or FLAC |
| **Video + Audio** | **MKV** with separate video/audio streams (no re-encoding) or MP4 (H.264/AAC) |
| **Download everything** | Video, audio, video+audio, subtitles (any language) and thumbnail – fetched **once**, the video and audio files are then derived locally |

In the combined mode the audio stays its own stream inside the container, so you can edit it
independently of the video in your editor (DaVinci Resolve, Premiere, VEGAS, …).

- **Video info:** after analysing, a compact stats line (views, likes, dislikes, comments,
  upload date) plus a full detail grid: date/duration, exact counts, channel with subscriber
  count and link, category, language, resolution/FPS/bitrate, access status, age restriction,
  live status, tags and description – with a like/dislike bar and “open in browser”.
- **Playlists:** analyse a whole playlist and queue every video, just the first one, or
  pick individual videos with the playlist picker.
- **Batch links:** paste any number of links (one per line, separated by commas or
  spaces). Duplicate videos – even with different tracking parameters – are queued once.
- **Pause & resume:** pause single jobs or the whole queue and continue later; partial
  files are kept and resumed with `--continue`.
- **Presets / Smart Mode:** five built-in presets (Video 1080p MP4, Video best quality,
  Audio MP3 320, Audio FLAC, Archive MKV) plus your own saved presets apply mode, format
  and the full option profile in one click.
- **Download archive:** remembers which video was already downloaded in which output
  kind and skips duplicates automatically (configurable, with a clear button).
- **Subtitles:** any language codes (e.g. `de, en, es, pt-br`) as `.srt` next to the
  video, optionally including auto-generated tracks and/or embedded into the video. If a
  subtitle download fails (e.g. HTTP 429) the rest is fetched automatically without
  subtitles.
- **Job log:** the log button on active and finished jobs shows the full `yt-dlp`/FFmpeg
  output (also stored in `<app data>/logs/<id>.log`).
- **Thumbnail:** optional embedded cover (audio) and/or separate image file (JPG/PNG/WebP).
- **Frame ZIP (desktop only):** under *Advanced options → Files* you can additionally save
  **every frame at the video’s original frame rate** as `<name> - Frames.zip` next to the
  main file – either JPG (smaller) or PNG (lossless, larger), stored as
  `frames/00000001.jpg` … inside the ZIP. This can be very large and take a while; the
  option is not available for audio-only downloads, the “Download everything” bundle,
  one-file-per-chapter splitting or the web version.
- **Advanced options** (collapsible under the download bar): preferred codec
  (H.264/VP9/AV1), frame-rate cap (30/60 fps), audio bitrate (128–320 kbps),
  **SponsorBlock** (mark or cut out sponsor segments, category by category),
  a **clip** (start/end time – only that part is downloaded), embedded subtitles,
  one file per chapter, the frame ZIP (desktop only) and info-JSON/description sidecars.
- **Network & experts:** speed limit (`--limit-rate`), parallel fragments (8 by
  default, 1–16), a proxy and arbitrary extra `yt-dlp` arguments. These options
  are shared with the web version, so its copyable command stays identical to a
  real download.
- **Download progress:** each active job shows a ring with the overall
  percentage, bytes done/total, speed, remaining time and fragment count – plus
  a checklist of exactly what is still missing (video+audio, subtitles,
  thumbnail, video file, audio file, ZIP), with ✓ / ● / ○ per step.
- **Faster downloads:** eight parallel fragments by default, and “Download
  everything” loads the video+audio stream only **once** – the video and audio
  files are derived locally with FFmpeg (stream copy / conversion) instead of
  being downloaded a second and third time, which roughly halves the transfer.
- **Parallel downloads:** 1–3 at a time, the rest wait in the queue.
- **History:** finished downloads survive restarts.
- **Done notification** with click-to-folder.
- **Converter tab:** MP4 (H.264/AAC), MKV remux (no re-encoding), WebM (VP9/Opus), MOV,
  MP3, M4A, WAV, FLAC, OGG/Opus and **image formats JPG, PNG, WebP, BMP** – with quality
  presets (CRF 18/23/28), resolution, audio bitrate, metadata and a batch queue. Images can
  be converted between each other, and a still frame can be extracted from a video.
- **Appearance:** dark, light, AMOLED or system – plus five accent colours. Language
  (12 languages: English, German, Spanish, French, Italian, Dutch, Polish, Portuguese
  (Brazil), Russian, Turkish, Japanese and Simplified Chinese) and theme apply immediately;
  new installations start in English. The app’s own icon shows in the window, taskbar/Dock,
  Alt-Tab and shortcuts.
- **Tools:** yt-dlp update button, update check (max once per 24 h), open data folder,
  reset settings.
- **App updates:** the installed version checks `latest.json` (GitHub releases by
  default) about once a minute and installs new versions in the background –
  silently on Windows (NSIS), automatically on Linux (AppImage replaces itself),
  on macOS the downloaded DMG is opened so you can drag the app into
  *Applications*. Settings and history survive. Running downloads/conversions
  finish first, then the app restarts.

## How the tools are provided

Every installer bundles the tools **for its own platform** – **yt-dlp**,
**FFmpeg/FFprobe** and **Deno** (about 265 MB on Windows), so the app works offline
right after installation. On first start `yt-dlp` is copied to the writable app data
folder (where `yt-dlp -U` can write), while FFmpeg/Deno are used directly from the
app resources:

| Platform | Tools |
|---|---|
| Windows | `yt-dlp.exe`, `ffmpeg.exe`/`ffprobe.exe` (BtbN GPL build), `deno.exe` |
| macOS (x64/arm64) | `yt-dlp_macos`, `ffmpeg`/`ffprobe` (static GPL build), `deno` |
| Linux (x64/arm64) | `yt-dlp_linux`, `ffmpeg`/`ffprobe` (static GPL build), `deno` |

If a tool file is ever missing (for example removed by an antivirus), the app detects it and
offers **“Repair now”** in the banner and under *Settings → Tools*. Repair copies the file
from the app resources if possible, otherwise downloads it from the official source over
HTTPS – on every platform, without PowerShell or other system tools. FFmpeg and FFprobe are
always kept in the same folder, because yt-dlp looks for `ffprobe` next to `ffmpeg`.

<p align="center">
  <img src="docs/screenshots/settings-tools-en.png" alt="Settings → Tools" width="720">
</p>

**Windows only:** optionally the installer adds the bundled tools to your **user `PATH`**
(no admin rights required) – only if `yt-dlp`/`ffmpeg` are not already found on your
system. This makes them available for other programs and the terminal. The entry is
removed on uninstall; Windows applies `PATH` changes after the next sign-in or Explorer
restart. On macOS/Linux the tools live inside the app bundle; add that folder to your
`PATH` yourself if you want to call them from a terminal.

### Cookies from browsers

For age-restricted or bot-protected videos, enable *Cookies from browser* in the settings –
supported: Chrome, Edge, Firefox, Brave, Chromium, Opera, Vivaldi and Whale.
**Firefox works while it is running**; the Chromium-based browsers must be closed, because
the operating system locks their cookie database exclusively (the app says so explicitly).

## Build it yourself

Requires Node.js 20+ (24 recommended).

```sh
npm install
npm run fetch:bin
npm run dev
```

`fetch:bin` downloads the tools **for your platform** into `bin/` – Windows gets
`yt-dlp.exe`, `ffmpeg.exe`/`ffprobe.exe`, `deno.exe`, macOS/Linux the same tools
without `.exe` (macOS gets the universal `yt-dlp_macos`, Linux the matching x64/arm64
builds). Deno is needed by yt-dlp for the full YouTube extraction. If PowerShell
blocks `npm`, use `npm.cmd run dev` instead.

Production build for the current platform:

```sh
npm run dist
```

Result in `dist/`:

| Platform | Output |
|---|---|
| Windows | `YT-Downloader-<version>-setup.exe`, `…-portable.exe` |
| macOS | `YT-Downloader-<version>-arm64.dmg` (or `-x64`) |
| Linux | `YT-Downloader-<version>-x86_64.AppImage`, `…-amd64.deb` |

`npm run dist:win`, `npm run dist:mac` and `npm run dist:linux` are equivalent
shortcuts; macOS/Linux packages can only be built on that operating system.

Web version (static site for GitHub Pages):

```sh
npm run build:web     # -> dist-web/
npm run preview:web   # serve it locally
```

## Publishing a release

The full rules are in [RELEASE_POLICY.md](RELEASE_POLICY.md). In short:

- **Small updates** (web-only code, documentation, CI, checks, scripts) need no
  full release: run `npm run release:check` and `npm run verify`, commit and push
  `main`. GitHub Pages deploys web changes automatically; desktop-relevant small
  changes are collected on `main` and bundled into the next full release.
- **Full releases** are required when desktop users should receive a change.
  They are built for **all platforms** by GitHub Actions:

1. Run `npm run release:check`, bump the version in `package.json` and
   `package-lock.json` (for example `npm run release -- --minor`) and update
   `CHANGELOG.md`:
   ```sh
   npm run release -- --minor     # bumps package.json + package-lock.json and builds local packages
   ```
2. Run `npm run verify`, then commit, push `main`, tag and push:
   ```sh
   git add -A && git commit -m "Release <version>"
   git push origin main
   git tag v<version>
   git push origin v<version>
   ```
3. The `Release` workflow builds Windows, macOS (x64 + arm64) and Linux, merges the
   per-platform fragments into `latest.json`, and publishes the release together with
   `SHA256SUMS.txt`.

Never publish partial releases for a single platform – the update feed would have no
entry for the other platforms and their auto-updater would stop receiving updates.
Local `--github` builds are for testing only.

Release flags:

- `npm run release -- --major` / `--minor` – bump the version (default: patch)
- `npm run release -- --no-bump` – rebuild and publish the current version
- `npm run release -- --skip-build` – only regenerate the feed fragment
- `npm run release -- --portable` – also build the portable EXE (Windows)
- `npm run release -- --github` – create/extend the GitHub release from a local build

By default the app checks `https://github.com/Georg-Meinecke/yt-downloader/releases/latest/download/`
for updates. The feed (`latest.json`) carries one entry per platform, so every
build only ever installs its own package. You can point the update source at any
folder or http(s) URL in *Settings → App updates*. The portable build and the dev
mode do not self-update; on Linux the AppImage replaces itself while a `.deb`
installation opens the release page.

## Architecture

- **Electron + React + TypeScript**, built with electron-vite.
- `src/main` – main process: download manager (`manager.ts`), yt-dlp wrapper (`ytdlp.ts`),
  FFmpeg converter (`converter.ts`), FFmpeg helpers that derive the “download
  everything” files from a single download (`ffmpeg.ts`), tool discovery/repair
  (`binaries.ts`), platform mapping and tool sources (`platform.ts`),
  child-process helpers (`proc.ts`), dependency-free ZIP reader (`unzip.ts`),
  updater (`updater.ts`), settings/history/archive stores, Return-YouTube-Dislike client
  (`ryd.ts`).
- `src/renderer` – React UI (queue with the progress graphic, converter, settings, i18n).
- `src/renderer/src/api` – API adapter: `electron.ts` wraps the preload/IPC bridge,
  `web.ts` implements the same interface in the browser (oEmbed metadata,
  `localStorage` settings); `index.ts` picks one at runtime, so the UI code is
  identical in both apps.
- `src/shared` – shared types, the German/English translation table, the yt-dlp
  format selector, the download-option defaults/validation, the option builder
  (`args.ts`) that keeps desktop downloads and the web command identical, plus URL
  parsing/batch helpers (`url.ts`), archive keys/kinds (`archive.ts`) and
  preset/profile helpers (`profile.ts`) (`npm run check:args` asserts this with
  100 checks). The UI translations live in `src/shared/locales/*.json`; English is the
  default and fallback language, and `npm run check:i18n` verifies that all languages
  have the same keys and placeholders.
- `scripts` – binary fetcher (per platform), icon generator (ICO/PNG/ICNS),
  release builder and feed assembler.
- `vite.web.config.mts` – standalone web build (`npm run build:web`) that the
  `Pages` workflow deploys to GitHub Pages.

There is no telemetry. The app only talks to YouTube (via yt-dlp), the Return-YouTube-Dislike
API (video ID only, short timeout), and – if you configured one – your update source.

## Contributing

Contributions are welcome. Please read [CONTRIBUTING.md](CONTRIBUTING.md) for the setup,
the code style and the pull-request checklist, [RELEASE_POLICY.md](RELEASE_POLICY.md) for
the release rules, and [SECURITY.md](SECURITY.md) for reporting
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
