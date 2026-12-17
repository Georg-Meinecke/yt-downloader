import type { DownloadProfile, Settings } from './types'
import { DEFAULT_DOWNLOAD_PROFILE, sanitizeProfile, sanitizeSubtitleLangs } from './profile'

/**
 * Defaults and migration of the shared download options.
 *
 * Both settings stores (`src/main/settings.ts` and `api/web.ts`) mix these
 * values into their own defaults so both apps start with identical options.
 * `SETTINGS_REV` moves along whenever a default changes - old
 * `settings.json`/`localStorage` data is then migrated once.
 */
export const DOWNLOAD_OPTION_DEFAULTS: DownloadProfile = DEFAULT_DOWNLOAD_PROFILE

/**
 * Version of the stored settings.
 *
 * - Rev 2 (1.9.0): `concurrentFragments` 1 -> 8.
 * - Rev 3 (1.10.0): `subtitles` (`none|de|en|both`) -> `subtitleLangs` +
 *   `includeAutoSubs`.
 */
export const SETTINGS_REV = 3

/** Translates the legacy `subtitles` field into the new language list. */
function legacySubtitleLangs (value: unknown): string[] {
  switch (value) {
    case 'de':
      return ['de', 'de-de']
    case 'en':
      return ['en', 'en-us']
    case 'both':
      return ['de', 'de-de', 'en', 'en-us']
    default:
      return []
  }
}

/**
 * Runs the one-time migration of old settings.
 *
 * Until 1.8.0 `concurrentFragments` defaulted to 1 (single connection) - the
 * biggest brake for YouTube DASH. Anyone who never changed the value now gets
 * the faster default 8; a deliberately chosen 1 stays, because `settingsRev`
 * is already current.
 *
 * Until 1.10.0 there were only four subtitle options; they become the free
 * language list.
 */
export function migrateDownloadOptions<T extends DownloadProfile> (
  raw: Record<string, unknown>,
  options: T
): T {
  const rev = typeof raw.settingsRev === 'number' ? raw.settingsRev : 0
  if (rev >= SETTINGS_REV) return options
  if (raw.concurrentFragments === 1) options.concurrentFragments = 8
  if (!Array.isArray(raw.subtitleLangs) && 'subtitles' in raw) {
    options.subtitleLangs = legacySubtitleLangs(raw.subtitles)
  }
  return options
}

/**
 * Validates the shared download options. Old `settings.json` and
 * `localStorage` data stays readable: missing or invalid values fall back to
 * the defaults.
 */
export function sanitizeDownloadOptions (
  raw: Record<string, unknown>,
  base: Settings
): DownloadProfile {
  return sanitizeProfile(raw, base)
}

/** Parses a subtitle language text field (`de, pt-br`) into a clean list. */
export function parseSubtitleLangs (input: string): string[] {
  return sanitizeSubtitleLangs(
    input
      .split(/[\s,;]+/)
      .map((item) => item.trim())
      .filter(Boolean)
  )
}
