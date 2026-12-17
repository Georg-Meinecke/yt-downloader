# Release policy

This project has two release paths: **full releases** for the desktop app and
**small updates** for the web app, documentation and tooling. The goal is to
ship web and documentation changes immediately without cutting a new desktop
build for every small change.

## Quick decision guide

| Change | Path |
|---|---|
| Desktop runtime code (`src/main`, `src/preload`, `src/renderer`, `src/shared`) | Full release to reach desktop users |
| Desktop build/package files (`electron.vite.config.ts`, `electron-builder.yml`, `build/`, `tsconfig*`, runtime dependencies) | Full release |
| Bundled tools (`scripts/fetch-binaries.mjs`, `scripts/make-icon.mjs`, `bin/`) | Full release |
| Installer, updater, update feed format, security fixes | Full release (patch for fixes) |
| Web-only code (`src/renderer/src/api/web.ts`, `src/renderer/web.html`, `vite.web.config.mts`, `isWeb`-only branches) | Small update - pushed to `main`, GitHub Pages deploys automatically |
| Documentation, CI workflows, checks, scripts (`README`, `CHANGELOG`, `docs/`, `.github/`, `scripts/check-*`) | Small update - no release |
| yt-dlp version | No release - the app updates yt-dlp at runtime (`autoUpdateYtDlp`) |

## Full release

A full release is required whenever **desktop users** should receive a change.
Small desktop-relevant changes (for example a translation fix, a typo in the UI
or a small renderer fix) are collected on `main` and bundled into the next full
release. The web version may already receive them through GitHub Pages in the
meantime.

A full release always builds **all platforms** (`win32-x64`, `darwin-arm64`,
`darwin-x64`, `linux-x64`) and publishes the installers, `latest.json` and
`SHA256SUMS.txt`. Do not publish partial releases for a single platform: the
update feed would have no entry for the other platforms, so their auto-updater
would silently stop receiving updates.

### Versioning

Follow SemVer:

- **patch** (`1.11.x`) - bug and security fixes
- **minor** (`1.x.0`) - features and platform support
- **major** (`x.0.0`) - breaking changes (settings format, supported OS, update feed)

### Checklist

1. Run `npm run release:check` and make sure the changes are classified as a
   full release.
2. Bump the version in `package.json` and `package-lock.json` (the
   `npm run release -- --minor` script updates both) and update `CHANGELOG.md`
   (move the entries out of `Unreleased` into a dated version section).
3. Run `npm run verify` and check that everything passes.
4. Commit, push `main`, then tag and push the tag:
   ```sh
   git add -A && git commit -m "Release <version>"
   git push origin main
   git tag v<version>
   git push origin v<version>
   ```
5. Wait for the `CI`, `Pages` and `Release` workflows. The `Release` workflow
   builds all four platforms, merges the fragments into `latest.json` and
   publishes the release with `SHA256SUMS.txt`.
6. Verify the release page: 8 assets, `latest.json` with version and all four
   platforms, matching `SHA256SUMS.txt`, and the web version on GitHub Pages.

Release flags:

- `npm run release -- --major` / `--minor` - bump the version (default: patch)
- `npm run release -- --no-bump` - rebuild and publish the current version
- `npm run release -- --skip-build` - only regenerate the feed fragment
- `npm run release -- --portable` - also build the portable EXE (Windows)
- `npm run release -- --github` - create/extend the GitHub release from a local
  build (for testing; official releases go through the tag workflow)

## Small updates (no full release)

No tag, no version bump, no binaries - just commit and push to `main`:

- **Web-only changes:** `src/renderer/src/api/web.ts`, `src/renderer/web.html`,
  `vite.web.config.mts` or renderer/shared changes explicitly marked as web-only
  (`npm run release:check -- --web-only`). The `Pages` workflow deploys the new
  web build automatically on push to `main`. Desktop users receive the change
  with the next full release.
- **Documentation and tooling:** `README*`, `CHANGELOG.md`, `docs/**`,
  `.github/**`, `scripts/check-*`, `scripts/release-check.mjs` and other
  non-runtime scripts. Only CI runs; Pages deploys only if a Pages-relevant
  path was touched.
- **yt-dlp:** the app updates yt-dlp at runtime, so a new yt-dlp release needs no
  app release. Only changing the bundled tools or their download sources
  (`scripts/fetch-binaries.mjs`) requires a full release.

### Checklist

1. Run `npm run release:check` (use `--web-only` for explicitly web-only
   renderer/shared changes). It reports whether a full release is needed and
   whether GitHub Pages will deploy.
2. Run `npm run verify` (or at least the checks relevant to your change).
3. Commit and push `main`. Do not bump the version, do not create a tag and do
   not create a GitHub release.
4. If Pages was triggered, wait for the `Pages` workflow to finish and check the
   web version.

## Release check and verification

- `npm run release:check` compares the working tree (committed, staged,
  unstaged and untracked files) against the last `v*` tag and classifies every
  changed path. Use `--json` for machine-readable output and `--tag <tag>` to
  compare against a specific tag.
- `npm run verify` runs `typecheck`, `check:args`, `check:i18n`, `build` and
  `build:web`.
