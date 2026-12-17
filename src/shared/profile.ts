import type { DownloadProfile, Preset, Settings, SponsorCategory } from './types'
import {
  AUDIO_BITRATES,
  FRAGMENT_VALUES,
  MAX_FPS_VALUES,
  SPONSOR_CATEGORIES,
  VIDEO_CODECS
} from './types'

/**
 * Presets (Smart Mode) and the shared options profile.
 *
 * A preset combines the format choice (mode, quality, container) with a
 * `DownloadProfile` - every setting that determines the yt-dlp arguments.
 * When a job is queued the profile is copied into the `DownloadRequest`, so
 * later settings changes never alter a job that is already waiting.
 */

/** Subtitle language tags are `de`, `pt-br` or `all`. */
const SUBTITLE_CODE_RE = /^(?:all|[a-z]{2,3}(?:-[a-z0-9]{2,8})*)$/
const MAX_SUBTITLE_LANGS = 12

/**
 * Default options profile: identical to the old settings defaults, but as its
 * own type so presets and per-job snapshots share the same fields.
 */
export const DEFAULT_DOWNLOAD_PROFILE: DownloadProfile = {
  embedMeta: true,
  embedThumbnail: false,
  saveThumbnail: false,
  thumbnailFormat: 'jpg',
  subtitleLangs: [],
  includeAutoSubs: true,
  embedSubs: false,
  audioBitrate: 320,
  videoCodec: 'auto',
  maxFps: 0,
  sponsorBlock: 'off',
  sponsorBlockCategories: ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro'],
  splitChapters: false,
  writeInfoJson: false,
  writeDescription: false,
  rateLimit: '',
  concurrentFragments: 8,
  proxy: '',
  extraArgs: ''
}

function oneOf<T extends string> (value: unknown, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback
}

function bool (value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function num<T extends number> (value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'number' && allowed.includes(value as T) ? (value as T) : fallback
}

function text (value: unknown, fallback: string, max: number): string {
  return typeof value === 'string' ? value.slice(0, max) : fallback
}

function categories (value: unknown, fallback: SponsorCategory[]): SponsorCategory[] {
  if (!Array.isArray(value)) return fallback
  const valid = value.filter((item): item is SponsorCategory =>
    SPONSOR_CATEGORIES.includes(item as SponsorCategory)
  )
  // Stable order so the UI does not jump around.
  return SPONSOR_CATEGORIES.filter((category) => valid.includes(category))
}

/** Cleans a list of subtitle language codes. */
export function sanitizeSubtitleLangs (value: unknown, fallback: string[] = []): string[] {
  if (!Array.isArray(value)) return fallback
  const seen = new Set<string>()
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const code = item.trim().toLowerCase()
    if (!SUBTITLE_CODE_RE.test(code) || seen.has(code)) continue
    seen.add(code)
    out.push(code)
    if (out.length >= MAX_SUBTITLE_LANGS) break
  }
  return out
}

/** Validates an options profile; broken values fall back to the defaults. */
export function sanitizeProfile (
  raw: Record<string, unknown>,
  base: DownloadProfile = DEFAULT_DOWNLOAD_PROFILE
): DownloadProfile {
  const rateLimit = typeof raw.rateLimit === 'string' ? raw.rateLimit.trim() : ''
  const proxy = typeof raw.proxy === 'string' ? raw.proxy.trim() : ''

  return {
    embedMeta: bool(raw.embedMeta, base.embedMeta),
    embedThumbnail: bool(raw.embedThumbnail, base.embedThumbnail),
    saveThumbnail: bool(raw.saveThumbnail, base.saveThumbnail),
    thumbnailFormat: oneOf(raw.thumbnailFormat, ['jpg', 'png', 'webp'], base.thumbnailFormat),
    subtitleLangs: sanitizeSubtitleLangs(raw.subtitleLangs, base.subtitleLangs),
    includeAutoSubs: bool(raw.includeAutoSubs, base.includeAutoSubs),
    embedSubs: bool(raw.embedSubs, base.embedSubs),
    audioBitrate: num(raw.audioBitrate, AUDIO_BITRATES, base.audioBitrate),
    videoCodec: oneOf(raw.videoCodec, VIDEO_CODECS, base.videoCodec),
    maxFps: num(raw.maxFps, MAX_FPS_VALUES, base.maxFps),
    sponsorBlock: oneOf(raw.sponsorBlock, ['off', 'mark', 'remove'], base.sponsorBlock),
    sponsorBlockCategories: categories(raw.sponsorBlockCategories, base.sponsorBlockCategories),
    splitChapters: bool(raw.splitChapters, base.splitChapters),
    writeInfoJson: bool(raw.writeInfoJson, base.writeInfoJson),
    writeDescription: bool(raw.writeDescription, base.writeDescription),
    rateLimit: /^\d+(?:\.\d+)?[KMG]?$/i.test(rateLimit) ? rateLimit : '',
    concurrentFragments:
      typeof raw.concurrentFragments === 'number' &&
      FRAGMENT_VALUES.includes(raw.concurrentFragments)
        ? (raw.concurrentFragments as DownloadProfile['concurrentFragments'])
        : base.concurrentFragments,
    proxy: /^[a-z][a-z0-9+.-]*:\/\/\S+$/i.test(proxy) ? proxy.slice(0, 300) : '',
    extraArgs: text(raw.extraArgs, base.extraArgs, 500).trim()
  }
}

/** The profile of the current settings - basis of every job snapshot. */
export function profileFromSettings (settings: Settings): DownloadProfile {
  return {
    embedMeta: settings.embedMeta,
    embedThumbnail: settings.embedThumbnail,
    saveThumbnail: settings.saveThumbnail,
    thumbnailFormat: settings.thumbnailFormat,
    subtitleLangs: [...settings.subtitleLangs],
    includeAutoSubs: settings.includeAutoSubs,
    embedSubs: settings.embedSubs,
    audioBitrate: settings.audioBitrate,
    videoCodec: settings.videoCodec,
    maxFps: settings.maxFps,
    sponsorBlock: settings.sponsorBlock,
    sponsorBlockCategories: [...settings.sponsorBlockCategories],
    splitChapters: settings.splitChapters,
    writeInfoJson: settings.writeInfoJson,
    writeDescription: settings.writeDescription,
    rateLimit: settings.rateLimit,
    concurrentFragments: settings.concurrentFragments,
    proxy: settings.proxy,
    extraArgs: settings.extraArgs
  }
}

const PRESET_ID_RE = /^[A-Za-z0-9_-]{1,64}$/

function sanitizePreset (raw: unknown, index: number): Preset | null {
  if (typeof raw !== 'object' || raw === null) return null
  const p = raw as Record<string, unknown>
  const id = typeof p.id === 'string' && PRESET_ID_RE.test(p.id) ? p.id : `preset-${index}`
  const name = typeof p.name === 'string' && p.name.trim() ? p.name.trim().slice(0, 40) : ''
  if (!name) return null
  return {
    id,
    name,
    builtin: p.builtin === true ? true : undefined,
    mode: oneOf(p.mode, ['video', 'audio', 'both'], 'both'),
    quality: typeof p.quality === 'number' && Number.isFinite(p.quality)
      ? Math.min(4320, Math.max(0, Math.round(p.quality)))
      : 1080,
    videoContainer: oneOf(p.videoContainer, ['mp4', 'webm'], 'mp4'),
    audioFormat: oneOf(p.audioFormat, ['mp3', 'm4a', 'wav', 'flac'], 'mp3'),
    bothContainer: oneOf(p.bothContainer, ['mkv', 'mp4'], 'mkv'),
    zip: bool(p.zip, false),
    embedThumbnail: bool(p.embedThumbnail, false),
    profile: sanitizeProfile(
      typeof p.profile === 'object' && p.profile !== null
        ? (p.profile as Record<string, unknown>)
        : {},
      DEFAULT_DOWNLOAD_PROFILE
    )
  }
}

/** Validates the stored custom presets (at most 24). */
export function sanitizePresets (raw: unknown, fallback: Preset[] = []): Preset[] {
  if (!Array.isArray(raw)) return fallback
  const out: Preset[] = []
  const seen = new Set<string>()
  raw.forEach((item, index) => {
    if (out.length >= 24) return
    const preset = sanitizePreset(item, index)
    if (!preset || seen.has(preset.id)) return
    seen.add(preset.id)
    out.push(preset)
  })
  return out
}

/** The active preset is the one whose options match the current selection. */
export function presetMatches (
  preset: Preset,
  ui: {
    mode: Preset['mode']
    quality: number
    videoContainer: Preset['videoContainer']
    audioFormat: Preset['audioFormat']
    bothContainer: Preset['bothContainer']
    embedThumbnail: boolean
    zip: boolean
  },
  profile: DownloadProfile
): boolean {
  if (
    preset.mode !== ui.mode ||
    preset.quality !== ui.quality ||
    preset.videoContainer !== ui.videoContainer ||
    preset.audioFormat !== ui.audioFormat ||
    preset.bothContainer !== ui.bothContainer ||
    preset.embedThumbnail !== ui.embedThumbnail ||
    preset.zip !== ui.zip
  ) {
    return false
  }
  const keys = Object.keys(profile) as Array<keyof DownloadProfile>
  return keys.every((key) => {
    const a = preset.profile[key]
    const b = profile[key]
    if (Array.isArray(a) && Array.isArray(b)) return a.join('|') === b.join('|')
    return a === b
  })
}

/**
 * Built-in presets: cover the most common cases and stay stable because they
 * only reference i18n keys (no hard-coded language).
 */
export function builtinPresets (): Preset[] {
  const base = DEFAULT_DOWNLOAD_PROFILE
  return [
    {
      id: 'builtin-video-1080',
      name: 'Video 1080p MP4',
      nameKey: 'preset.builtin.video1080',
      builtin: true,
      mode: 'video',
      quality: 1080,
      videoContainer: 'mp4',
      audioFormat: 'mp3',
      bothContainer: 'mkv',
      zip: false,
      embedThumbnail: false,
      profile: { ...base }
    },
    {
      id: 'builtin-video-best',
      name: 'Video best',
      nameKey: 'preset.builtin.videoBest',
      builtin: true,
      mode: 'video',
      quality: 0,
      videoContainer: 'mp4',
      audioFormat: 'mp3',
      bothContainer: 'mkv',
      zip: false,
      embedThumbnail: false,
      profile: { ...base, videoCodec: 'auto', maxFps: 0 }
    },
    {
      id: 'builtin-audio-mp3',
      name: 'Audio MP3 320',
      nameKey: 'preset.builtin.audioMp3',
      builtin: true,
      mode: 'audio',
      quality: 0,
      videoContainer: 'mp4',
      audioFormat: 'mp3',
      bothContainer: 'mkv',
      zip: false,
      embedThumbnail: true,
      profile: { ...base, audioBitrate: 320, embedThumbnail: true }
    },
    {
      id: 'builtin-audio-flac',
      name: 'Audio FLAC',
      nameKey: 'preset.builtin.audioFlac',
      builtin: true,
      mode: 'audio',
      quality: 0,
      videoContainer: 'mp4',
      audioFormat: 'flac',
      bothContainer: 'mkv',
      zip: false,
      embedThumbnail: false,
      profile: { ...base, embedThumbnail: false }
    },
    {
      id: 'builtin-archive',
      name: 'Archive MKV',
      nameKey: 'preset.builtin.archive',
      builtin: true,
      mode: 'both',
      quality: 0,
      videoContainer: 'mp4',
      audioFormat: 'mp3',
      bothContainer: 'mkv',
      zip: false,
      embedThumbnail: false,
      profile: {
        ...base,
        subtitleLangs: ['en', 'de'],
        saveThumbnail: true,
        writeInfoJson: true
      }
    }
  ]
}

/** All presets in display order: built-ins first. */
export function allPresets (custom: Preset[]): Preset[] {
  return [...builtinPresets(), ...custom]
}
