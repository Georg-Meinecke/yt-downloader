import { DEFAULT_LANGUAGE, LANGUAGE_CODES, translate } from '../../../shared/i18n'
import {
  DOWNLOAD_OPTION_DEFAULTS,
  SETTINGS_REV,
  migrateDownloadOptions,
  sanitizeDownloadOptions
} from '../../../shared/download-options'
import { sanitizePresets } from '../../../shared/profile'
import type {
  Api,
  AppState,
  BinInfo,
  ConvertJob,
  DownloadRequest,
  Job,
  Language,
  ProbeResult,
  RepairResult,
  Settings,
  ThemeName,
  UpdateResult,
  UpdateState,
  VideoInfo
} from '../../../shared/types'

const STORAGE_KEY = 'yt-downloader.web.settings'
const DEFAULT_UPDATE_SOURCE =
  'https://github.com/Georg-Meinecke/yt-downloader/releases/latest/download/'

const VERSION = import.meta.env.VITE_APP_VERSION ?? '0.0.0'

/* ---------------- Einstellungen ---------------- */

const LANGUAGES: Language[] = LANGUAGE_CODES
const THEMES: ThemeName[] = ['dark', 'light', 'amoled', 'system']
const ACCENTS: Settings['accent'][] = ['red', 'blue', 'violet', 'green', 'pink']
const MODES: Settings['defaultMode'][] = ['video', 'audio', 'both']
const PLAYLIST: Settings['playlistMode'][] = ['single', 'all']
const THUMBNAILS: Settings['thumbnailFormat'][] = ['jpg', 'png', 'webp']
const FRAME_FORMATS: Settings['framesFormat'][] = ['jpg', 'png']
const CONVERT_QUALITIES: Settings['convertQuality'][] = ['high', 'balanced', 'small']
const COOKIES = ['none', 'chrome', 'edge', 'firefox', 'brave', 'chromium', 'opera', 'vivaldi', 'whale'] as const
const CONVERT_TARGETS = [
  'mp4', 'mkv', 'webm', 'mov', 'mp3', 'm4a', 'wav', 'flac', 'ogg',
  'jpg', 'png', 'webp', 'bmp'
] as const

function detectLanguage (): Language {
  // New installations start in English; a stored choice is kept by normalize().
  return DEFAULT_LANGUAGE
}

function oneOf<T extends string> (value: unknown, allowed: readonly T[], fallback: T): T {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback
}

function defaults (): Settings {
  const language = detectLanguage()
  return {
    language,
    theme: 'dark',
    accent: 'red',
    outDir: '',
    defaultMode: 'both',
    defaultQuality: 1080,
    filenameTemplate: '%(title)s [%(id)s].%(ext)s',
    cookiesBrowser: 'none',
    zipDownloads: false,
    framesZip: false,
    framesFormat: 'jpg',
    maxParallel: 2,
    notifyOnDone: false,
    skipDownloaded: true,
    presets: [],
    autoUpdateYtDlp: false,
    playlistMode: 'single',
    saveHistory: false,
    lastUpdateCheck: 0,
    convertOutDir: 'source',
    convertSuffix: '_converted',
    convertQuality: 'balanced',
    convertOverwrite: false,
    convertTarget: 'mp4',
    updateSource: DEFAULT_UPDATE_SOURCE,
    autoInstallUpdates: false,
    settingsRev: SETTINGS_REV,
    ...DOWNLOAD_OPTION_DEFAULTS
  }
}

function normalize (raw: unknown): Settings {
  const base = defaults()
  if (typeof raw !== 'object' || raw === null) return base
  const r = raw as Record<string, unknown>
  const bool = (key: keyof Settings, fallback: boolean): boolean =>
    typeof r[key] === 'boolean' ? (r[key] as boolean) : fallback
  const num = (key: keyof Settings, fallback: number, min: number, max: number): number =>
    typeof r[key] === 'number' && Number.isFinite(r[key])
      ? Math.min(max, Math.max(min, r[key] as number))
      : fallback

  // Gemeinsame Download-Optionen (Desktop + Web) an einem Ort validiert.
  // Dort läuft auch die einmalige Migration alter Standardwerte.
  const options = migrateDownloadOptions(r, sanitizeDownloadOptions(r, base))

  return {
    language: oneOf(r.language, LANGUAGES, base.language),
    theme: oneOf(r.theme, THEMES, base.theme),
    accent: oneOf(r.accent, ACCENTS, base.accent),
    outDir: typeof r.outDir === 'string' ? r.outDir : base.outDir,
    defaultMode: oneOf(r.defaultMode, MODES, base.defaultMode),
    defaultQuality: num('defaultQuality', base.defaultQuality, 0, 4320),
    filenameTemplate:
      typeof r.filenameTemplate === 'string' && r.filenameTemplate.trim()
        ? r.filenameTemplate
        : base.filenameTemplate,
    cookiesBrowser: oneOf(r.cookiesBrowser, COOKIES, base.cookiesBrowser),
    zipDownloads: bool('zipDownloads', base.zipDownloads),
    framesZip: bool('framesZip', base.framesZip),
    framesFormat: oneOf(r.framesFormat, FRAME_FORMATS, base.framesFormat),
    maxParallel: num('maxParallel', base.maxParallel, 1, 5),
    notifyOnDone: bool('notifyOnDone', base.notifyOnDone),
    skipDownloaded: bool('skipDownloaded', base.skipDownloaded),
    presets: sanitizePresets(r.presets, base.presets),
    autoUpdateYtDlp: bool('autoUpdateYtDlp', base.autoUpdateYtDlp),
    playlistMode: oneOf(r.playlistMode, PLAYLIST, base.playlistMode),
    saveHistory: bool('saveHistory', base.saveHistory),
    lastUpdateCheck: num('lastUpdateCheck', base.lastUpdateCheck, 0, Number.MAX_SAFE_INTEGER),
    convertOutDir:
      typeof r.convertOutDir === 'string' && r.convertOutDir.trim()
        ? r.convertOutDir
        : base.convertOutDir,
    convertSuffix:
      typeof r.convertSuffix === 'string' ? r.convertSuffix : base.convertSuffix,
    convertQuality: oneOf(r.convertQuality, CONVERT_QUALITIES, base.convertQuality),
    convertOverwrite: bool('convertOverwrite', base.convertOverwrite),
    convertTarget: oneOf(r.convertTarget, CONVERT_TARGETS, base.convertTarget),
    updateSource:
      typeof r.updateSource === 'string' ? r.updateSource : base.updateSource,
    autoInstallUpdates: bool('autoInstallUpdates', base.autoInstallUpdates),
    ...options,
    settingsRev: SETTINGS_REV
  }
}

function loadSettings (): Settings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return normalize(raw ? JSON.parse(raw) : null)
  } catch {
    return defaults()
  }
}

function saveSettings (next: Settings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    /* Speicher voll oder blockiert – Einstellungen gelten dann nur für diese Sitzung. */
  }
}

/* ---------------- Ereignisse ---------------- */

function createEmitter<T> () {
  const listeners = new Set<(value: T) => void>()
  return {
    on (cb: (value: T) => void): () => void {
      listeners.add(cb)
      return () => { listeners.delete(cb) }
    },
    emit (value: T): void {
      for (const cb of [...listeners]) cb(value)
    }
  }
}

const queueEvents = createEmitter<Job[]>()
const historyEvents = createEmitter<Job[]>()
const convertEvents = createEmitter<ConvertJob[]>()
const toastEvents = createEmitter<string>()
const updateEvents = createEmitter<UpdateState>()

/* ---------------- Werkzeuge / Update (im Web nicht vorhanden) ---------------- */

const bins: BinInfo = {
  ok: true,
  binDir: '',
  ytDlpPath: '',
  ytDlpVersion: null,
  ffmpeg: true,
  deno: true,
  missing: []
}

function updateState (): UpdateState {
  return {
    phase: 'disabled',
    currentVersion: VERSION,
    latestVersion: null,
    source: DEFAULT_UPDATE_SOURCE,
    autoInstall: false,
    canInstall: false,
    disabledReason: 'platform'
  }
}

function t (key: string, vars?: Record<string, string | number>): string {
  return translate(loadSettings().language, key, vars)
}

/* ---------------- YouTube-Metadaten per oEmbed ---------------- */

function youtubeVideoId (raw: string): string | null {
  const value = raw.trim()
  if (!value) return null
  try {
    const url = new URL(value.startsWith('http') ? value : `https://${value}`)
    const host = url.hostname.replace(/^www\./, '')
    if (host === 'youtu.be') {
      return url.pathname.split('/').filter(Boolean)[0] ?? null
    }
    if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      const v = url.searchParams.get('v')
      if (v) return v
      const match = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{6,})/)
      if (match) return match[1]
    }
    return null
  } catch {
    return null
  }
}

interface OEmbedResponse {
  title?: string
  author_name?: string
  author_url?: string
  thumbnail_url?: string
}

async function fetchInfo (url: string): Promise<VideoInfo> {
  const id = youtubeVideoId(url)
  if (!id) throw new Error(t('web.error.notYoutube'))

  const canonical = `https://www.youtube.com/watch?v=${id}`
  const endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(canonical)}&format=json`

  let response: Response
  try {
    response = await fetch(endpoint, { signal: AbortSignal.timeout(15000) })
  } catch {
    throw new Error(t('web.error.fetch'))
  }
  if (!response.ok) {
    throw new Error(response.status === 404 ? t('web.error.notFound') : t('web.error.fetch'))
  }

  let data: OEmbedResponse
  try {
    data = await response.json() as OEmbedResponse
  } catch {
    throw new Error(t('web.error.fetch'))
  }

  return {
    id,
    title: data.title ?? canonical,
    channel: data.author_name ?? '',
    duration: 0,
    thumbnail: data.thumbnail_url ?? '',
    webpageUrl: canonical,
    extractor: 'youtube',
    isPlaylist: false,
    details: data.author_url ? { channelUrl: data.author_url } : undefined
  }
}

/* ---------------- API ---------------- */

export const webApi: Api = {
  async getState (): Promise<AppState> {
    return {
      settings: loadSettings(),
      jobs: [],
      history: [],
      convertJobs: [],
      bins,
      version: VERSION,
      update: updateState(),
      queuePaused: false
    }
  },

  fetchInfo,

  async addDownload (): Promise<Job> {
    throw new Error(t('web.desktopOnly'))
  },

  async addDownloads (requests: DownloadRequest[]): Promise<Job[]> {
    if (requests.length > 0) throw new Error(t('web.desktopOnly'))
    return []
  },

  async addBundles (requests: DownloadRequest[]): Promise<Job[]> {
    if (requests.length > 0) throw new Error(t('web.desktopOnly'))
    return []
  },

  async cancel (): Promise<void> {},
  async pause (): Promise<void> {},
  async resume (): Promise<void> {},
  async pauseAll (): Promise<void> {},
  async resumeAll (): Promise<void> {},
  async retry (): Promise<void> {},
  async remove (): Promise<void> {},
  async getLog (): Promise<string> {
    return ''
  },
  async checkArchive (): Promise<string[]> {
    // Die Web-Version ldt nicht - es gibt auch nichts zu sperren.
    return []
  },
  async clearArchive (): Promise<void> {},
  async clearHistory (): Promise<void> {},
  async removeHistory (): Promise<void> {},

  async updateSettings (patch: Partial<Settings>): Promise<Settings> {
    const next = normalize({ ...loadSettings(), ...patch })
    saveSettings(next)
    return next
  },

  async resetSettings (): Promise<Settings> {
    const next = defaults()
    saveSettings(next)
    return next
  },

  async chooseFolder (): Promise<string | null> {
    return null
  },

  async openPath (): Promise<void> {},
  async showItem (): Promise<void> {},
  async openDataDir (): Promise<void> {},

  async updateYtDlp (): Promise<UpdateResult> {
    return { ok: false, version: null, message: t('web.desktopOnly') }
  },

  async repairBinaries (): Promise<RepairResult> {
    return { ok: false, repaired: [], failed: [], bins }
  },

  async readClipboard (): Promise<string> {
    try {
      return await navigator.clipboard.readText()
    } catch {
      return ''
    }
  },

  async chooseMediaFiles (): Promise<string[]> {
    return []
  },

  async probeMedia (): Promise<ProbeResult[]> {
    return []
  },

  async convertAdd (): Promise<ConvertJob> {
    throw new Error(t('web.desktopOnly'))
  },

  async convertCancel (): Promise<void> {},
  async convertRetry (): Promise<void> {},
  async convertRemove (): Promise<void> {},

  async checkAppUpdate (): Promise<UpdateState> {
    return updateState()
  },

  async installAppUpdate (): Promise<UpdateState> {
    return updateState()
  },

  async openUpdateDir (): Promise<void> {},

  getPathForFile (file: unknown): string {
    return file instanceof File ? file.name : ''
  },

  onQueue: (cb) => queueEvents.on((jobs) => cb(jobs, false)),
  onHistory: historyEvents.on,
  onConvertQueue: convertEvents.on,
  onToast: toastEvents.on,
  onUpdate: updateEvents.on,
  onBinariesProgress: () => () => {}
}
