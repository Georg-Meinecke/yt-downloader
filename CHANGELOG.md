# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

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
