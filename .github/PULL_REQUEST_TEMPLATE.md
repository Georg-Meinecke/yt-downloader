## What does this PR change?

<!-- Describe the change and why it is needed. -->

## How was it tested?

<!-- e.g. `npm run typecheck`, `npm run check:args`, `npm run build`, manual test in `npm run dev` with … -->

- [ ] `npm run typecheck` passes
- [ ] `npm run check:args` passes (shared yt-dlp arguments)
- [ ] `npm run build` passes
- [ ] I tested the change manually (describe above)
- [ ] New/changed UI strings exist in **both** `de` and `en` in `src/shared/i18n.ts`
- [ ] If `src/renderer` or `src/shared` changed: `npm run build:web` passes
- [ ] New download options were added in `src/shared` (types + args) so the
      desktop app and the web version stay in sync

## Checklist

- [ ] The change is focused and does not contain unrelated refactoring
- [ ] I have not committed generated files (`out/`, `dist/`, `bin/`, `node_modules/`)
- [ ] I agree that my contribution is licensed under the MIT License of this project
