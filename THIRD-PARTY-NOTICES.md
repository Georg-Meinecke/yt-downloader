# Third-party notices

This product bundles or invokes the following third-party components.
The full license texts are included in [`licenses/`](licenses/) where required.

## yt-dlp

- **License:** Unlicense (public domain dedication)
- **Source:** https://github.com/yt-dlp/yt-dlp
- **Used as:** separate executable, invoked by this app for extraction and downloads.
- The complete corresponding source code is available at the link above.

## FFmpeg (Windows build)

- **License:** GNU General Public License version 3
- **Source:** https://github.com/BtbN/FFmpeg-Builds
- **Full license text:** [`licenses/GPL-3.0.txt`](licenses/GPL-3.0.txt)
- **Used as:** separate executables (`ffmpeg.exe`, `ffprobe.exe`) for conversion,
  remuxing and probing. They are not linked into this application; the two
  programs merely run side by side (aggregate distribution).
- FFmpeg is built from sources that include GPL-licensed components (for
  example x264). The corresponding source code of FFmpeg is available at the
  link above. A written offer for the complete corresponding source code of
  FFmpeg, valid for three years from the distribution date, is available from
  the maintainer of this repository on request.

## Deno

- **License:** MIT
- **Source:** https://github.com/denoland/deno
- **Used as:** JavaScript runtime that yt-dlp uses for full YouTube extraction.
- Full license text: see `LICENSE` in the Deno repository.

## Electron

- **License:** MIT
- **Source:** https://github.com/electron/electron
- Electron includes Chromium, which is distributed under a BSD-style license
  and includes additional third-party components. The corresponding notices
  ship with Electron (`LICENSES.chromium.html`).

## React and React DOM

- **License:** MIT
- **Source:** https://github.com/facebook/react

## Build tools (not distributed)

The following tools are used at build time only and are not part of the
distributed binaries: TypeScript, Vite, electron-vite, electron-builder,
@vitejs/plugin-react. All are MIT licensed.

## Return-YouTube-Dislike API

- **Website:** https://returnyoutubedislikeapi.com
- The app queries this community API (video ID only, with a short timeout) to
  display estimated dislike counts, because YouTube no longer exposes them.
  The values are labelled as estimates. The API is not bundled with this app.
