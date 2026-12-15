import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { DOWNLOAD_OPTION_DEFAULTS, SETTINGS_REV, migrateDownloadOptions, sanitizeDownloadOptions } from '../shared/download-options'
import type {
  Accent,
  ConvertQuality,
  ConvertTargetId,
  CookiesBrowser,
  Language,
  Mode,
  PlaylistMode,
  Settings,
  SubtitleSetting,
  ThemeName,
  ThumbnailFormat
} from '../shared/types'
import { COOKIES_BROWSERS } from '../shared/types'

function detectLanguage (): Language {
  try {
    return app.getLocale().toLowerCase().startsWith('en') ? 'en' : 'de'
  } catch {
    return 'de'
  }
}

function defaults (): Settings {
  return {
    language: detectLanguage(),
    theme: 'dark',
    accent: 'red',
    outDir: path.join(app.getPath('videos'), 'YT-Downloader'),
    defaultMode: 'both',
    defaultQuality: 1080,
    filenameTemplate: '%(title)s [%(id)s].%(ext)s',
    cookiesBrowser: 'none',
    embedMeta: true,
    embedThumbnail: false,
    saveThumbnail: false,
    thumbnailFormat: 'jpg',
    zipDownloads: true,
    maxParallel: 1,
    notifyOnDone: false,
    subtitles: 'none',
    autoUpdateYtDlp: true,
    playlistMode: 'single',
    saveHistory: true,
    lastUpdateCheck: 0,
    convertOutDir: 'source',
    convertSuffix: detectLanguage() === 'en' ? '_converted' : '_konvertiert',
    convertQuality: 'balanced',
    convertOverwrite: false,
    convertTarget: 'mp4',
    updateSource: DEFAULT_UPDATE_SOURCE,
    autoInstallUpdates: true,
    settingsRev: SETTINGS_REV,
    ...DOWNLOAD_OPTION_DEFAULTS
  }
}

const THEMES: ThemeName[] = ['dark', 'light', 'amoled', 'system']
const ACCENTS: Accent[] = ['red', 'blue', 'violet', 'green', 'pink']
const LANGUAGES: Language[] = ['de', 'en']
const MODES: Mode[] = ['video', 'audio', 'both']
const COOKIES: CookiesBrowser[] = COOKIES_BROWSERS

/**
 * Standard-Update-Quelle: GitHub-Releases dieses Projekts. In den Einstellungen
 * lässt sich eine eigene Ordner- oder http(s)-Adresse eintragen.
 */
const DEFAULT_UPDATE_SOURCE =
  'https://github.com/Georg-Meinecke/yt-downloader/releases/latest/download/'
const SUBTITLES: SubtitleSetting[] = ['none', 'de', 'en', 'both']
const PLAYLIST: PlaylistMode[] = ['single', 'all']
const QUALITY: ConvertQuality[] = ['high', 'balanced', 'small']
const THUMBNAIL_FORMATS: ThumbnailFormat[] = ['jpg', 'png', 'webp']
const TARGETS: ConvertTargetId[] = [
  'mp4', 'mkv', 'webm', 'mov', 'mp3', 'm4a', 'wav', 'flac', 'ogg',
  'jpg', 'png', 'webp', 'bmp'
]

function oneOf<T extends string> (value: unknown, allowed: T[], fallback: T): T {
  return typeof value === 'string' && (allowed as string[]).includes(value) ? (value as T) : fallback
}

function bool (value: unknown, fallback: boolean): boolean {
  return typeof value === 'boolean' ? value : fallback
}

function clamp (value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.round(value)))
    : fallback
}

/** Alte settings.json bleibt kompatibel: fehlende Felder werden ergänzt. */
function sanitize (raw: Partial<Settings>, base: Settings): Settings {
  return {
    ...base,
    language: oneOf(raw.language, LANGUAGES, base.language),
    theme: oneOf(raw.theme, THEMES, base.theme),
    accent: oneOf(raw.accent, ACCENTS, base.accent),
    outDir: typeof raw.outDir === 'string' && raw.outDir.trim() ? raw.outDir : base.outDir,
    defaultMode: oneOf(raw.defaultMode, MODES, base.defaultMode),
    defaultQuality: clamp(raw.defaultQuality, 0, 4320, base.defaultQuality),
    filenameTemplate:
      typeof raw.filenameTemplate === 'string' && raw.filenameTemplate.trim()
        ? raw.filenameTemplate
        : base.filenameTemplate,
    cookiesBrowser: oneOf(raw.cookiesBrowser, COOKIES, base.cookiesBrowser),
    embedMeta: bool(raw.embedMeta, base.embedMeta),
    embedThumbnail: bool(raw.embedThumbnail, base.embedThumbnail),
    saveThumbnail: bool(raw.saveThumbnail, base.saveThumbnail),
    thumbnailFormat: oneOf(raw.thumbnailFormat, THUMBNAIL_FORMATS, base.thumbnailFormat),
    zipDownloads: bool(raw.zipDownloads, base.zipDownloads),
    maxParallel: clamp(raw.maxParallel, 1, 3, base.maxParallel),
    notifyOnDone: bool(raw.notifyOnDone, base.notifyOnDone),
    subtitles: oneOf(raw.subtitles, SUBTITLES, base.subtitles),
    autoUpdateYtDlp: bool(raw.autoUpdateYtDlp, base.autoUpdateYtDlp),
    playlistMode: oneOf(raw.playlistMode, PLAYLIST, base.playlistMode),
    saveHistory: bool(raw.saveHistory, base.saveHistory),
    lastUpdateCheck: typeof raw.lastUpdateCheck === 'number' ? raw.lastUpdateCheck : base.lastUpdateCheck,
    convertOutDir:
      typeof raw.convertOutDir === 'string' && raw.convertOutDir.trim()
        ? raw.convertOutDir
        : base.convertOutDir,
    convertSuffix: typeof raw.convertSuffix === 'string' ? raw.convertSuffix : base.convertSuffix,
    convertQuality: oneOf(raw.convertQuality, QUALITY, base.convertQuality),
    convertOverwrite: bool(raw.convertOverwrite, base.convertOverwrite),
    convertTarget: oneOf(raw.convertTarget, TARGETS, base.convertTarget),
    updateSource:
      typeof raw.updateSource === 'string' && raw.updateSource.trim()
        ? raw.updateSource.trim()
        : base.updateSource,
    autoInstallUpdates: bool(raw.autoInstallUpdates, base.autoInstallUpdates),
    // Gemeinsame Download-Optionen (Desktop + Web) an einem Ort validiert.
    // Dort läuft auch die einmalige Migration alter Standardwerte.
    ...migrateDownloadOptions(raw as Record<string, unknown>,
      sanitizeDownloadOptions(raw as Record<string, unknown>, base)),
    settingsRev: SETTINGS_REV
  }
}

export class SettingsStore {
  private file: string
  private data: Settings

  constructor () {
    this.file = path.join(app.getPath('userData'), 'settings.json')
    this.data = this.load()
  }

  private load (): Settings {
    const base = defaults()
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8')) as Partial<Settings>
      return sanitize(raw, base)
    } catch {
      return base
    }
  }

  private save (): void {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true })
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8')
    } catch (err) {
      console.error('Einstellungen konnten nicht gespeichert werden:', err)
    }
  }

  get (): Settings {
    return { ...this.data }
  }

  update (patch: Partial<Settings>): Settings {
    this.data = sanitize({ ...this.data, ...patch }, defaults())
    this.save()
    return this.get()
  }

  reset (): Settings {
    this.data = defaults()
    this.save()
    return this.get()
  }

  ensureOutDir (): void {
    try {
      fs.mkdirSync(this.data.outDir, { recursive: true })
    } catch {
      /* Ordner wird beim Download erneut versucht */
    }
  }
}

/** Hintergrundfarbe für den BrowserWindow, damit beim Start nichts aufblitzt. */
export function themeBackground (theme: ThemeName, systemIsLight: boolean): string {
  const resolved = theme === 'system' ? (systemIsLight ? 'light' : 'dark') : theme
  if (resolved === 'light') return '#f3f6fb'
  if (resolved === 'amoled') return '#000000'
  return '#0b0f16'
}
