# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.12.0] - 2026-12-19

### Added

- **Frame ZIP (desktop only):** under *Advanced options → Files* you can additionally save
  every frame of a Video or Video + Audio download at the video’s original frame rate as
  `<name> - Frames.zip` next to the main file – as JPG (default) or PNG, stored as
  `frames/00000001.jpg` … inside the ZIP (collisions get a `(2)` suffix). The option is
  hidden in the web version and disabled for audio-only downloads, the “Download
  everything” bundle and one-file-per-chapter splitting (with an inline hint). The
  progress checklist shows the frame extraction step, the queue offers “Show frame ZIP in
  folder”, failed frame exports report a dedicated error while the main file is kept, and
  cancelling removes temporary frame folders. The download archive tracks frame exports as
  their own kind, so a video already downloaded without frames can still be fetched with
  frames (and vice versa). All 12 UI languages cover the new options.
- Release policy and tooling ([RELEASE_POLICY.md](RELEASE_POLICY.md)):
  - `npm run release:check` (`scripts/release-check.mjs`) classifies changes since the
    last `v*` tag and reports whether a full release is required or a small update
    (push to `main`, automatic GitHub Pages deploy) is enough.
  - `npm run verify` runs `typecheck`, `check:args`, `check:i18n`, `build` and `build:web`.
  - `scripts/release.mjs` now updates `package-lock.json` together with `package.json`
    and restores both if the release fails.
- Small updates (web-only changes, docs, CI, tooling) no longer require a full
  release; desktop-relevant small changes are collected and bundled into the next
  full release. Full releases always cover all platforms.

## [1.11.0] - 2026-12-17

### Added

- **10 new UI languages:** Spanish, French, Italian, Dutch, Polish, Brazilian
  Portuguese, Russian, Turkish, Japanese and Simplified Chinese – alongside German
  and English (12 languages in total). Selectable in *Settings → Appearance* with
  native language names, shared by the desktop app and the web version.
- `npm run check:i18n`: validates every locale dictionary against English (same keys,
  no empty values, matching `{placeholders}`, no replacement characters) and is part
  of the CI workflow.

### Changed

- UI dictionaries now live in `src/shared/locales/*.json`; the language list is
  defined once in `languages.json` (code, locale, native name).
- **English remains the default language** for new installations and “Reset settings”.
  Missing translations fall back to English instead of German.
- Dates, numbers and language names use the proper locale for each language
  (`pt-BR`, `zh-CN`, `ja-JP`, …) instead of only `de-DE`/`en-US`.

## [1.10.0] - 2026-12-17

### Added

- **Essential Pack – the most requested comfort features**, shared between the
  desktop app and the web version wherever possible:
  - **Batch links:** paste any number of links (one per line, separated by commas
    or spaces). Duplicate videos – including tracking parameters such as `si` or
    `utm_*` – are detected and only queued once; archived items are skipped.
  - **Playlist picker:** when a playlist has more than one video, you can now
    choose exactly which videos to queue instead of all-or-nothing.
  - **Pause & resume:** pause individual jobs or the whole queue. The running
    `yt-dlp` process tree is stopped and the partial files (`.part`, fragments)
    are kept; resuming continues the download with `--continue` instead of
    starting over. Jobs that never started simply start fresh.
  - **Presets / Smart Mode:** five built-in presets (Video 1080p MP4, Video best
    quality, Audio MP3 320, Audio FLAC, Archive MKV) plus your own saved presets.
    Applying a preset sets mode, format and the complete option profile
    (including subtitle languages) in one click; the selected profile is
    snapshotted into every queued request.
  - **Persistent download archive:** remembers which video was already downloaded
    for which output kind (`video:mp4:1080`, `audio:mp3:320`, `bundle:zip`, …).
    The same video in a different format is still allowed; duplicates of the same
    kind are skipped automatically (toggle in settings, clear button included).
  - **Free subtitle languages:** pick any language codes (e.g. `de, en, es,
    pt-br`) instead of the old German/English/both choice, and decide separately
    whether auto-generated captions are included.
  - **Per-job log view:** a log button on active and finished jobs shows the full
    `yt-dlp`/FFmpeg output; logs are also written to `<app data>/logs/<id>.log`.
- **English is the new default language** for new installations and after
  “Reset settings”. A stored German choice is kept.
- `npm run check:args` grew to **100 assertions** (profiles, subtitle languages,
  settings migration, URL/batch parsing, archive kinds, presets, pause/resume
  arguments).

### Changed

- Subtitles are configured via `subtitleLangs` + `includeAutoSubs`; old settings
  are migrated once (`settingsRev` 3: `none` → `[]`, `de` → `de, de-de`,
  `en` → `en, en-us`, `both` → all four).
- Download logs are no longer quiet: `--no-quiet` is passed so `yt-dlp` and
  FFmpeg messages are captured while progress templates keep driving the queue.
- Saving settings no longer resets a preset/mode that was just selected in the UI.

## [1.9.0] – 2026-12-15

### Added

- **Download progress graphic.** Every active job in the queue now shows a ring
  with the overall percentage plus the bytes done/total, speed, remaining time
  and the fragment count (`Fragment 12/58`). Underneath sits a checklist of
  exactly what is still missing – video+audio, subtitles, thumbnail, video file,
  audio file and ZIP – marked ✓ (done), ● (running), ○ (open) or – (skipped),
  together with a “N left” summary. Speed and ETA are smoothed so the numbers
  no longer jump around.
- The web version’s copyable command reflects the new fragment default
  (`--concurrent-fragments 8`) through the shared option builder.

### Changed

- **“Download everything” now downloads only once.** It used to start three
  `yt-dlp` runs (video, audio, video+audio) and therefore transferred the video
  and the audio track twice. The video+audio stream is now fetched a single time
  and the video and audio files are derived locally with FFmpeg – stream copy
  for the video (no re-encoding), conversion for the audio with the configured
  bitrate and embedded cover art. That is roughly half the network traffic and
  about twice as fast. Subtitles and thumbnail come from the same run, so there
  is only one metadata fetch instead of three.
  If a file cannot be derived (missing stream, FFmpeg error) that part is
  downloaded separately as before, and an incompatible video container (e.g.
  H.264 with a WebM preference) falls back to Matroska instead of re-encoding.
  `--split-chapters` keeps the previous three-part path for now, because it
  produces one output file per chapter. With *SponsorBlock → remove* the
  sponsor segments are now also cut out of the derived audio file.
- **Parallel fragments default: 1 → 8** (`--concurrent-fragments 8`, adjustable
  1–16). Existing installations that still carry the old default are migrated
  once (`settingsRev`); a value you picked yourself stays as it is.
- Progress is tracked per completed stream: `yt-dlp` downloads video and audio
  one after another and restarts its byte counter for each, so the percentage
  now keeps moving while the second stream downloads instead of stalling at the
  end of the first one.
- `npm run check:args` grew to 62 assertions (fragment default and migration
  included).

## [1.8.0] – 2026-12-15

### Added

- **Advanced download options**, shared by the desktop app and the web version:
  preferred codec (H.264/VP9/AV1), frame-rate cap (30/60 fps), audio bitrate
  (128–320 kbps instead of a fixed 320), **SponsorBlock** (mark or cut out
  sponsor segments, category by category), a **clip** (start/end time – only that
  part is downloaded), embedded subtitles, one file per chapter
  (`--split-chapters`) and info-JSON/description sidecars.
- **Network & expert settings:** speed limit (`--limit-rate`), parallel
  fragments, a proxy and arbitrary extra `yt-dlp` arguments – all of them appear
  in the copyable command of the web version as well.
- `npm run check:args`: compiles `src/shared` and asserts the generated yt-dlp
  arguments (55 checks), so a desktop download and the web command cannot drift
  apart. The CI runs it next to the typecheck.

### Changed

- All download options are now produced by one shared `src/shared/args.ts`
  (`buildOptionArgs`): the desktop process only adds progress templates, the
  FFmpeg path and the target folder, the web version adds `-o` and the URL.
  Defaults and validation for the new options live in
  `src/shared/download-options.ts`.
- The command shown in the web version gained `--no-playlist` and quotes
  shell-sensitive characters (`?`, `*`, `[`, `&`, …), so it is safe to paste into
  bash/zsh.
- GitHub Actions updated to `checkout` v7, `setup-node` v7 and `cache` v6;
  `@types/node` deliberately stays on v24 because Electron 45 ships Node 24.

### Fixed

- `npm run typecheck` now runs `tsc -b --noEmit`. The previous `tsc --noEmit`
  compiled nothing at all (solution-style tsconfig with `files: []`), so the CI
  typecheck was a no-op – it now checks every file and had real errors to report.
- Nullability of `proc.stdout` / `proc.stderr` in `runYtDlp`.

## [1.7.0] – 2026-12-14

### Added

- **Web version** of the app, hosted on GitHub Pages at
  <https://georg-meinecke.github.io/yt-downloader/>: the same React UI, built with
  `npm run build:web` and deployed automatically by the new `Pages` workflow.
  It analyses YouTube links (title, channel and thumbnail via oEmbed), keeps
  language/theme settings in `localStorage` and builds the exact `yt-dlp` command
  for the selected options, ready to copy – downloads, playlists, cookies,
  conversion and tool repair stay desktop-only and are linked to the release page.
- `npm run build:web` / `npm run preview:web` for the standalone web build
  (`vite.web.config.mts`), including favicon and a CSP limited to YouTube's
  oEmbed endpoint.

### Changed

- The renderer now talks to an **API adapter** (`src/renderer/src/api`) instead of
  `window.api` directly: `electron.ts` wraps the existing preload/IPC bridge,
  `web.ts` implements the same interface in the browser. Desktop behaviour is
  unchanged; the UI code is shared between both apps.
- The yt-dlp format selector moved to `src/shared/format.ts`, and the new
  `src/shared/command.ts` builds the human-readable command shown in the web
  version – both apps derive it from the same logic.

## [1.6.0] – 2026-12-13

### Added

- **macOS support** (Intel and Apple Silicon): DMG packages with the matching bundled
  tools, an application menu with the standard shortcuts (⌘C/V/X/A, ⌘Q) and an
  ad-hoc code signature so the app starts on Apple Silicon.
- **Linux support**: AppImage (all distributions) and `.deb` (Debian/Ubuntu) with the
  matching bundled tools.
- Platform-specific tool bundles: `yt-dlp_macos` / `yt-dlp_linux` (x64 and arm64),
  static GPL FFmpeg/FFprobe builds and Deno for each operating system and CPU.
- Update feed with **per-platform entries** (`platforms` in `latest.json`): Windows
  keeps installing silently, the Linux AppImage replaces itself and restarts, macOS
  opens the downloaded DMG, other Linux packages open the release page.
- Icons for every platform generated from one source: `icon.ico`, `icon.png` and
  `icon.icns` (`npm run icon`).

### Changed

- Tool self-repair no longer needs PowerShell: ZIP archives are read by a small
  built-in reader that works on every platform.
- Cancelling a download or conversion now terminates the whole process group on
  macOS/Linux, so FFmpeg started by yt-dlp no longer keeps running.
- GitHub Actions now build and publish **all platforms** on a tag: the release script
  writes one fragment per platform, `assemble-release.mjs` merges them into
  `latest.json` plus `SHA256SUMS.txt`.
- Texts that referred to Windows only now apply to all systems (cookie locking,
  “System” theme).

## [1.5.0] – 2026-12-13

### Added

- Open-source release: MIT license, third-party notices, contributing guide, code of
  conduct, security policy, issue/PR templates and CI/release GitHub workflows.
- Self-repair for bundled tools: if `yt-dlp`, `ffmpeg`, `ffprobe` or `deno` is missing,
  the app detects it and offers **Repair now** (banner and *Settings → Tools*). Files are
  copied from the app resources when possible, otherwise downloaded from the official
  source over HTTPS, with progress feedback.
- Optional installer step: the bundled tools are added to the **user `PATH`** only if
  `yt-dlp`/`ffmpeg` are not already found on the system; the entry is removed on uninstall.
- GitHub Releases as the default update channel (`latest.json` + installer + portable +
  checksums as release assets), created by `npm run release -- --github`.

### Changed

- Tool discovery now resolves each binary path individually, so yt-dlp/FFmpeg/Deno can
  live in the app resources and in `%APPDATA%\yt-downloader\bin` at the same time.
- The tool-missing message now points to the repair action instead of “reinstall the app”.
- Update feed (`latest.json`) no longer embeds an absolute local path; it uses the file
  name relative to the update source, which makes it portable to GitHub Releases.

## [1.4.0]

### Added

- Cookies from **all** browsers supported by yt-dlp: Chrome, Edge, Firefox, Brave,
  Chromium, Opera, Vivaldi and Whale (Safari is macOS-only).
- Clear German/English error messages for locked or missing cookie databases, naming the
  selected browser, instead of the raw yt-dlp output. Firefox works while it is running;
  Chromium-based browsers must be closed because Windows locks their cookie database.
- The app’s own icon is now shipped (`resources/icon.ico`) and applied to the window,
  taskbar, Alt-Tab and shortcuts. Dev and installed builds use separate AppUserModelIDs
  so they no longer group together under the generic “Electron” entry.

## [1.3.0]

### Added

- **Video info:** stats line (views, likes, dislikes, comments, upload date) plus a full
  detail grid with channel info, category, language, technical data, access status, tags
  and description, a like/dislike bar and “open in browser”.
- Return-YouTube-Dislike integration (video ID only, 2.5 s timeout, 30-minute cache) to
  show estimated dislike counts, clearly labelled as estimates.

## [1.2.0]

### Added

- Bundle mode “Download everything” (video, audio, combined, subtitles, thumbnail) with
  optional ZIP packaging and per-job progress.

## [1.1.0]

### Added

- File converter tab with video, audio and image targets, quality presets and batch queue.

## [1.0.0]

### Added

- Initial public release: yt-dlp-based downloads (video, audio, video+audio), subtitles,
  thumbnails, parallel queue, history, themes, English/German UI and silent auto-updates.
