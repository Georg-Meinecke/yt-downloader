import type {
  AudioBitrate,
  MaxFps,
  Settings,
  SponsorBlockMode,
  SponsorCategory,
  VideoCodec
} from './types'
import {
  AUDIO_BITRATES,
  FRAGMENT_VALUES,
  MAX_FPS_VALUES,
  SPONSOR_CATEGORIES,
  VIDEO_CODECS
} from './types'

/**
 * Standardwerte der Download-Optionen, die Desktop-App und Web-Version teilen.
 *
 * Beide Einstellungs-Speicher (`src/main/settings.ts` und `api/web.ts`) mischen
 * diese Werte in ihre eigenen Defaults ein, damit dieselben Optionen in beiden
 * Apps existieren und identisch starten.
 */
export const DOWNLOAD_OPTION_DEFAULTS: Pick<
  Settings,
  | 'audioBitrate'
  | 'videoCodec'
  | 'maxFps'
  | 'embedSubs'
  | 'sponsorBlock'
  | 'sponsorBlockCategories'
  | 'splitChapters'
  | 'writeInfoJson'
  | 'writeDescription'
  | 'rateLimit'
  | 'concurrentFragments'
  | 'proxy'
  | 'extraArgs'
> = {
  audioBitrate: 320,
  videoCodec: 'auto',
  maxFps: 0,
  embedSubs: false,
  sponsorBlock: 'off',
  sponsorBlockCategories: ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'],
  splitChapters: false,
  writeInfoJson: false,
  writeDescription: false,
  rateLimit: '',
  // YouTube liefert DASH-Fragmente; mit 8 parallelen Verbindungen lädt yt-dlp
  // deutlich schneller als mit einer einzigen.
  concurrentFragments: 8,
  proxy: '',
  extraArgs: ''
}

/**
 * Version der gespeicherten Einstellungen.
 *
 * Wird angehoben, wenn sich ein Standardwert ändert und alte Daten einmalig
 * migriert werden müssen. Der Wert liegt bewusst **hier** (neben den Defaults),
 * damit Desktop- und Web-Speicher dieselbe Migration ausführen.
 */
export const SETTINGS_REV = 2

/**
 * Führt die einmalige Migration alter Einstellungen durch.
 *
 * Bis 1.8.0 war `concurrentFragments` standardmäßig 1 (eine Verbindung) –
 * für YouTube-DASH der größte Bremsklotz. Wer den Wert nie angepasst hat,
 * bekommt jetzt den schnelleren Standard 8. Eine danach bewusst gewählte 1
 * bleibt erhalten, weil `settingsRev` dann schon aktuell ist.
 */
export function migrateDownloadOptions<T extends { concurrentFragments: number }> (
  raw: Record<string, unknown>,
  options: T
): T {
  const rev = typeof raw.settingsRev === 'number' ? raw.settingsRev : 0
  if (rev >= SETTINGS_REV) return options
  if (raw.concurrentFragments === 1) options.concurrentFragments = 8
  return options
}

/** `500K`, `2M`, `4.2M` – sonst ungültig. */
const RATE_LIMIT_RE = /^\d+(?:\.\d+)?[KMG]?$/i
/** `http://…`, `socks5://…` – alles andere wird verworfen. */
const PROXY_RE = /^[a-z][a-z0-9+.-]*:\/\/\S+$/i
const MAX_EXTRA_ARGS = 500

function oneOf<T> (value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

function bool (value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function num (value: unknown, allowed: readonly number[], fallback: number): number {
  return typeof value === 'number' && allowed.includes(value) ? value : fallback
}

function text (value: unknown, fallback: string, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : fallback
}

function categories (value: unknown, fallback: SponsorCategory[]): SponsorCategory[] {
  if (!Array.isArray(value)) return fallback
  const valid = value.filter((item): item is SponsorCategory =>
    SPONSOR_CATEGORIES.includes(item as SponsorCategory)
  )
  // Reihenfolge stabilisieren, damit die Anzeige nicht springt.
  return SPONSOR_CATEGORIES.filter((category) => valid.includes(category))
}

/**
 * Validiert die gemeinsamen Download-Optionen. Alte `settings.json`- und
 * `localStorage`-Daten bleiben lesbar: fehlende oder ungültige Felder fallen
 * zurück auf die Standards.
 */
export function sanitizeDownloadOptions (
  raw: Record<string, unknown>,
  base: Settings
): Pick<Settings, keyof typeof DOWNLOAD_OPTION_DEFAULTS> {
  const rateLimit = typeof raw.rateLimit === 'string' ? raw.rateLimit.trim() : ''
  const proxy = typeof raw.proxy === 'string' ? raw.proxy.trim() : ''

  return {
    audioBitrate: num(raw.audioBitrate, AUDIO_BITRATES, base.audioBitrate) as AudioBitrate,
    videoCodec: oneOf(raw.videoCodec, VIDEO_CODECS, base.videoCodec) as VideoCodec,
    maxFps: num(raw.maxFps, MAX_FPS_VALUES, base.maxFps) as MaxFps,
    embedSubs: bool(raw.embedSubs, base.embedSubs),
    sponsorBlock: oneOf(raw.sponsorBlock, ['off', 'mark', 'remove'], base.sponsorBlock) as SponsorBlockMode,
    sponsorBlockCategories: categories(raw.sponsorBlockCategories, base.sponsorBlockCategories),
    splitChapters: bool(raw.splitChapters, base.splitChapters),
    writeInfoJson: bool(raw.writeInfoJson, base.writeInfoJson),
    writeDescription: bool(raw.writeDescription, base.writeDescription),
    rateLimit: RATE_LIMIT_RE.test(rateLimit) ? rateLimit : '',
    concurrentFragments:
      typeof raw.concurrentFragments === 'number' &&
      FRAGMENT_VALUES.includes(raw.concurrentFragments)
        ? raw.concurrentFragments
        : base.concurrentFragments,
    proxy: PROXY_RE.test(proxy) ? proxy.slice(0, 300) : '',
    extraArgs: text(raw.extraArgs, base.extraArgs, MAX_EXTRA_ARGS).trim()
  }
}
