# Contributing to YT Downloader

Thanks for your interest in improving this project.

## Getting started

Requirements: **Windows, macOS or Linux**, **Node.js 20+** (24 recommended), npm.
(Installers for other platforms can only be built on that platform.)

```sh
git clone https://github.com/Georg-Meinecke/yt-downloader.git
cd yt-downloader
npm install
npm run fetch:bin
npm run dev
```

`fetch:bin` downloads yt-dlp, FFmpeg/FFprobe and Deno **for your platform** into `bin/`
(git-ignored, about 470 MB on Windows). Run it once after cloning. If PowerShell blocks
`npm`, use `npm.cmd run dev`.

## Checks before you push

```sh
npm run typecheck
npm run check:args
npm run build
```

All must pass. `npm run check:args` compiles `src/shared` and verifies the
yt-dlp arguments that the desktop app and the web version share – it is the
guard that keeps both versions in sync. If you touched `src/renderer` or `src/shared`, also run
`npm run build:web` – that bundle is what GitHub Pages serves. There is no
unit-test suite yet, so please also verify your change manually in `npm run dev`
and describe what you tested in the pull request.

## Branches

`main` is protected: it can neither be force-pushed nor deleted, so the history
stays intact. Normal pushes are allowed – open a pull request whenever a change
should be reviewed first.

## Web version

The browser app at <https://georg-meinecke.github.io/yt-downloader/> is built from
the same renderer. The `Pages` workflow deploys it automatically on every push to
`main` that touches `src/renderer`, `src/shared`, `vite.web.config.mts`, the icon
or the workflow itself – there is no manual step. Because GitHub Pages only serves
static files, the web build must not depend on Electron: everything behind
`window.api` lives in the adapter under `src/renderer/src/api`.

## Releasing (maintainers)

- User-visible changes go into `CHANGELOG.md` as they land (Keep a Changelog format).
- Cut a release when: a feature or fix is finished and tested on at least one platform,
  or bundled tools need refreshing, or a bug in a released version should reach users.
- Version bumps follow SemVer: **patch** for fixes, **minor** for features and platform
  support, **major** for breaking changes (settings format, supported OS).
- Process: `npm run release -- --minor` → update the changelog date → commit →
  `git tag v<version>` → `git push --follow-tags`. GitHub Actions builds all platforms
  and publishes the release; check the `Release` workflow before announcing it.

## Code style

- TypeScript with the existing style: 2-space indent, no semicolons, single quotes,
  named exports, `type` imports for types.
- German comments where the surrounding code uses German comments; keep new comments
  short and explain *why*, not *what*.
- UI strings must be added to **both** language tables in `src/shared/i18n.ts`
  (`de` and `en`) with identical keys. Please run a quick parity check.
- Prefer small, focused changes over large rewrites.

## What to work on

Good first contributions: bug reports with reproduction steps, translations, docs,
screenshots, accessibility improvements, tests.

Please open an issue first for larger features so the direction can be discussed.

## Pull requests

1. Fork and create a branch: `git checkout -b feature/my-change`.
2. Make the change, add tests or manual verification notes.
3. Run `npm run typecheck`, `npm run check:args` and `npm run build`.
4. Open a pull request against `main` and fill in the template.

## Releases

Releases are created by the maintainer with `npm run release` (see README). Please do not
open pull requests that bump the version in `package.json`.

## License

By contributing you agree that your contributions are licensed under the
[MIT License](LICENSE) of this project, and you confirm that you have the right to
submit them.
