export type Mode = 'video' | 'audio' | 'both'
export type VideoContainer = 'mp4' | 'webm'
export type AudioFormat = 'mp3' | 'm4a' | 'wav' | 'flac'
export type BothContainer = 'mkv' | 'mp4'
export type CookiesBrowser =
  | 'none'
  | 'brave'
  | 'chrome'
  | 'chromium'
  | 'edge'
  | 'firefox'
  | 'opera'
  | 'vivaldi'
  | 'whale'

/**
 * Alle von yt-dlp unterstützten Browser (Reihenfolge bestimmt das Dropdown).
 * `safari` fehlt bewusst – das gibt es nur auf macOS.
 */
export const COOKIES_BROWSERS: CookiesBrowser[] = [
  'none',
  'chrome',
  'edge',
  'firefox',
  'brave',
  'chromium',
  'opera',
  'vivaldi',
  'whale'
]
export type Language =
  | 'de'
  | 'en'
  | 'es'
  | 'fr'
  | 'it'
  | 'nl'
  | 'pl'
  | 'pt'
  | 'ru'
  | 'tr'
  | 'ja'
  | 'zh'
export type ThemeName = 'dark' | 'light' | 'amoled' | 'system'
export type Accent = 'red' | 'blue' | 'violet' | 'green' | 'pink'
export type PlaylistMode = 'single' | 'all'
export type ConvertQuality = 'high' | 'balanced' | 'small'
export type ThumbnailFormat = 'jpg' | 'png' | 'webp'
/** Bildformat der Frames-ZIP (alle Frames im Original-Framerate). */
export type FrameFormat = 'jpg' | 'png'
export const FRAME_FORMATS: FrameFormat[] = ['jpg', 'png']
export type BundlePartId = 'video' | 'audio' | 'both'
export type ImageFormat = 'jpg' | 'png' | 'webp' | 'bmp'

/* ---------------- Download-Optionen (Desktop + Web) ---------------- */

/** Audio-Bitrate in kbit/s beim Konvertieren nach mp3/m4a/ogg. */
export type AudioBitrate = 128 | 192 | 256 | 320
/** Bevorzugter Video-Codec – `auto` folgt dem gewählten Container. */
export type VideoCodec = 'auto' | 'h264' | 'vp9' | 'av1'
/** Höchste Framerate in fps, 0 = ohne Begrenzung. */
export type MaxFps = 0 | 30 | 60
/** SponsorBlock: Segmente markieren (Kapitel) oder herausschneiden. */
export type SponsorBlockMode = 'off' | 'mark' | 'remove'
export type SponsorCategory =
  | 'sponsor'
  | 'selfpromo'
  | 'interaction'
  | 'intro'
  | 'outro'
  | 'preview'
  | 'music_offtopic'
  | 'filler'

export const AUDIO_BITRATES: AudioBitrate[] = [128, 192, 256, 320]
export const VIDEO_CODECS: VideoCodec[] = ['auto', 'h264', 'vp9', 'av1']
export const MAX_FPS_VALUES: MaxFps[] = [0, 30, 60]
export const SPONSOR_CATEGORIES: SponsorCategory[] = [
  'sponsor',
  'selfpromo',
  'interaction',
  'intro',
  'outro',
  'preview',
  'music_offtopic',
  'filler'
]
/** '' = unbegrenzt, sonst yt-dlp-Syntax (`500K`, `2M`, …). */
export const RATE_LIMITS = ['', '500K', '1M', '2M', '5M', '10M']
export const FRAGMENT_VALUES = [1, 2, 4, 8, 16]

/** „Alles herunterladen“: Video, Audio, Video+Audio, Untertitel und Thumbnail. */
export interface BundleOptions {
  /** Ein ZIP pro Video statt loser Einzeldateien. */
  zip: boolean
  thumbnailFormat: ThumbnailFormat
}

/**
 * Ein Schritt eines Downloads – die Fortschritts-Grafik zeigt damit, was schon
 * fertig ist und was genau noch fehlt.
 */
export type JobStepId =
  | 'download'
  | 'both'
  | 'video'
  | 'audio'
  | 'subs'
  | 'thumb'
  | 'process'
  | 'frames'
  | 'zip'

export type JobStepStatus = 'pending' | 'active' | 'done' | 'skipped'

export interface JobStep {
  id: JobStepId
  status: JobStepStatus
}

export interface PlaylistEntry {
  id: string
  title: string
  url: string
  duration: number
  thumbnail: string
}

/** Zusatzinfos zum analysierten Video – nur gesetzt, wenn der Wert vorliegt. */
export interface VideoDetails {
  /** Upload-Datum (ms, lokal) – aus `timestamp` oder `upload_date`. */
  uploadDate?: number
  /** Upload-Datum als `YYYYMMDD`-Text (Fallback ohne Uhrzeit). */
  uploadDateText?: string
  likeCount?: number
  /** Geschätzte Dislikes (Return-YouTube-Dislike-API). */
  dislikeCount?: number
  /** true, wenn `dislikeCount` geschätzt ist (externe Quelle). */
  dislikeEstimated?: boolean
  /** Like-Ratio 0–5 (nur externe Quelle). */
  rating?: number
  commentCount?: number
  followerCount?: number
  channelUrl?: string
  verified?: boolean
  category?: string
  tags?: string[]
  language?: string
  width?: number
  height?: number
  fps?: number
  /** Bitrate der besten Video-Audio-Kombination in kbit/s. */
  tbr?: number
  availability?: string
  /** 0 = ohne Altersbeschränkung, sonst Mindestalter. */
  ageLimit?: number
  liveStatus?: string
  description?: string
}

export interface VideoInfo {
  id: string
  title: string
  channel: string
  duration: number
  thumbnail: string
  viewCount?: number
  webpageUrl: string
  extractor?: string
  isPlaylist?: boolean
  playlistTitle?: string
  playlistCount?: number
  entries?: PlaylistEntry[]
  details?: VideoDetails
}

export interface DownloadRequest {
  url: string
  title: string
  /** Video-ID (für eindeutige Dateinamen, z. B. ZIP). */
  videoId?: string
  thumbnail?: string
  mode: Mode
  /** maximale Höhe in Pixeln, 0 = beste verfügbare */
  quality: number
  videoContainer: VideoContainer
  audioFormat: AudioFormat
  bothContainer: BothContainer
  embedMeta: boolean
  embedThumbnail: boolean
  /** Thumbnail zusätzlich als Bilddatei neben dem Download speichern. */
  saveThumbnail?: boolean
  thumbnailFormat?: ThumbnailFormat
  /** Alle Dateien dieses Auftrags nach dem Download in eine ZIP packen. */
  zip?: boolean
  /** Zusätzlich alle Frames des Videos als ZIP (`frames/…`) ablegen. */
  framesZip?: boolean
  framesFormat?: FrameFormat
  /** Gesetzt, wenn dieser Job ein „Alles herunterladen“-Bundle ausführt. */
  bundle?: BundleOptions
  playlistTitle?: string
  /** Ausschnitt: `HH:MM:SS`/`MM:SS` – nur dieser Teil wird geladen. */
  sectionStart?: string
  sectionEnd?: string
  /**
   * Options-Schnappschuss (Presets) zum Zeitpunkt des Einreihens.
   *
   * Waehrend der Job in der Warteschlange liegt, geaenderte Einstellungen
   * duerfen dessen Download nicht veraendern - sonst wuerde z. B. ein
   * eingereihter "Archiv"-Download plaetzlich als MP3 landen.
   */
  profile?: DownloadProfile
}

/**
 * Gemeinsamer Options-Schnitt aus den Einstellungen: alles, was die
 * yt-dlp-Argumente eines Auftrags bestimmt (Desktop-Download und Web-Befehl).
 */
export type DownloadProfile = Pick<
  Settings,
  | 'embedMeta'
  | 'embedThumbnail'
  | 'saveThumbnail'
  | 'thumbnailFormat'
  | 'subtitleLangs'
  | 'includeAutoSubs'
  | 'embedSubs'
  | 'audioBitrate'
  | 'videoCodec'
  | 'maxFps'
  | 'sponsorBlock'
  | 'sponsorBlockCategories'
  | 'splitChapters'
  | 'writeInfoJson'
  | 'writeDescription'
  | 'rateLimit'
  | 'concurrentFragments'
  | 'proxy'
  | 'extraArgs'
>

/** Ein gespeichertes Preset (Smart Mode): Formatabwahl + Optionsprofil. */
export interface Preset {
  id: string
  /** Anzeigename eigener Presets; Built-ins uebersetzen ueber `nameKey`. */
  name: string
  nameKey?: string
  builtin?: boolean
  mode: Mode
  quality: number
  videoContainer: VideoContainer
  audioFormat: AudioFormat
  bothContainer: BothContainer
  zip: boolean
  embedThumbnail: boolean
  profile: DownloadProfile
}

export type JobStatus =
  | 'queued'
  | 'paused'
  | 'downloading'
  | 'processing'
  | 'done'
  | 'error'
  | 'canceled'

export interface Job {
  id: string
  request: DownloadRequest
  status: JobStatus
  progress: number
  speed?: string
  eta?: string
  /** Geschwindigkeit in Bytes/s (geglättet) für die Fortschritts-Grafik. */
  speedBps?: number
  /** Restzeit in Sekunden (geglättet) für die Fortschritts-Grafik. */
  etaSeconds?: number
  /** Bereits geladene Bytes der laufenden Datei. */
  bytesDone?: number
  /** Gesamtbytes der laufenden Datei (0/undefined = unbekannt). */
  bytesTotal?: number
  /**
   * Bytes bereits abgeschlossener Spuren.
   *
   * yt-dlp lädt Video und Audio nacheinander und startet den Zähler dabei bei
   * 0. Ohne diese Basis würde der Prozentwert beim Spurwechsel zurückspringen
   * bzw. beim zweiten Lauf stehen bleiben.
   */
  bytesBase?: number
  /** Fragment-Position von yt-dlp (nur bei fragmentierten Formaten). */
  fragmentIndex?: number
  fragmentCount?: number
  /** Startzeitpunkt in ms – Basis für die Restzeit-Anzeige. */
  startedAt?: number
  filePath?: string
  /** Pfad der zusätzlich erzeugten Frames-ZIP (wenn `framesZip` aktiv war). */
  framesPath?: string
  error?: string
  errorKey?: string
  errorDetail?: string
  errorVars?: Record<string, string | number>
  createdAt: number
  finishedAt?: number
  /** Offene/erledigte Schritte – treibt die Schritt-Checkliste in der UI. */
  steps?: JobStep[]
}

export interface Settings {
  language: Language
  theme: ThemeName
  accent: Accent
  outDir: string
  defaultMode: Mode
  defaultQuality: number
  filenameTemplate: string
  cookiesBrowser: CookiesBrowser
  embedMeta: boolean
  embedThumbnail: boolean
  saveThumbnail: boolean
  thumbnailFormat: ThumbnailFormat
  /** Standard für „Alle Dateien als ZIP“ in der Download-Leiste. */
  zipDownloads: boolean
  /** Zusätzlich alle Frames des Videos als ZIP (`frames/…`) ablegen (Desktop). */
  framesZip: boolean
  /** Bildformat der Frames-ZIP. */
  framesFormat: FrameFormat
  maxParallel: number
  notifyOnDone: boolean
  /**
   * Gew�?nschte Untertitel-Sprachen (BCP-47, z. B. `de`, `en`, `pt-br`),
   * `[]` = keine. Ersetzt bis 1.10.0 das alte `subtitles`-Feld.
   */
  subtitleLangs: string[]
  /** Auch automatisch generierte Untertitel mitladen. */
  includeAutoSubs: boolean
  /** Video als .srt ins Video einbetten (zus�?tzlich ablegen). */
  embedSubs: boolean
  /** Bereits geladene Videos derselben Ausgabeart �?berspringen (Batch/Playlist). */
  skipDownloaded: boolean
  /** Eigene Presets (Built-ins sind statisch und werden nicht gespeichert). */
  presets: Preset[]
  autoUpdateYtDlp: boolean
  playlistMode: PlaylistMode
  saveHistory: boolean
  lastUpdateCheck: number
  convertOutDir: string
  convertSuffix: string
  convertQuality: ConvertQuality
  convertOverwrite: boolean
  convertTarget: ConvertTargetId
  /** Leer = Standardordner (%APPDATA%\yt-downloader\updates). Ordner oder http(s)-URL. */
  updateSource: string
  /** Neue App-Versionen im Hintergrund installieren und neu starten. */
  autoInstallUpdates: boolean
  /* --- Download-Optionen, die Desktop und Web gemeinsam nutzen --- */
  audioBitrate: AudioBitrate
  videoCodec: VideoCodec
  maxFps: MaxFps
  sponsorBlock: SponsorBlockMode
  sponsorBlockCategories: SponsorCategory[]
  /** Eine Datei pro Kapitel (`--split-chapters`). */
  splitChapters: boolean
  writeInfoJson: boolean
  writeDescription: boolean
  /** '' = unbegrenzt, sonst yt-dlp-Syntax (`500K`, `2M`, …). */
  rateLimit: string
  concurrentFragments: number
  proxy: string
  /** Frei eingebene yt-dlp-Argumente, am Ende des Befehls angehängt. */
  extraArgs: string
  /**
   * Version der gespeicherten Einstellungen. Wird angehoben, wenn sich ein
   * Standardwert ändert und alte `settings.json`/`localStorage`-Daten einmalig
   * migriert werden müssen (z. B. `concurrentFragments` 1 → 8).
   */
  settingsRev: number
}

export type UpdatePhase =
  | 'disabled'
  | 'idle'
  | 'checking'
  | 'up-to-date'
  | 'available'
  | 'downloading'
  | 'ready'
  | 'installing'
  | 'error'

export type UpdateDisabledReason = 'dev' | 'portable' | 'platform'

/**
 * Wie die nächste Version installiert wird:
 * `silent` = stilles NSIS-Setup (Windows), `appimage` = Datei ersetzen
 * (Linux), `dmg` = DMG öffnen (macOS), `manual` = Release-Seite öffnen.
 */
export type UpdateInstallMode = 'silent' | 'appimage' | 'dmg' | 'manual'

export interface UpdateState {
  phase: UpdatePhase
  currentVersion: string
  latestVersion: string | null
  source: string
  autoInstall: boolean
  progress?: number
  error?: string
  checkedAt?: number
  canInstall: boolean
  disabledReason?: UpdateDisabledReason
  installMode?: UpdateInstallMode
}

export interface BinInfo {
  ok: boolean
  binDir: string
  ytDlpPath: string
  ytDlpVersion: string | null
  ffmpeg: boolean
  deno: boolean
  missing: string[]
  ffmpegPath?: string
  ffprobePath?: string
  denoPath?: string
}

/**
 * Aufgelöste Pfade der Werkzeuge. Die Dateien können in zwei Ordnern liegen:
 * `resources/bin` (mitgeliefert) und `%APPDATA%/yt-downloader/bin`
 * (beschreibbar, für `yt-dlp -U` und Reparaturen).
 */
export interface BinPaths {
  ytDlp: string
  binDir: string
  ffmpeg: string
  ffprobe: string
  deno: string
}

export interface RepairProgress {
  file: string
  index: number
  total: number
  phase: 'copy' | 'download' | 'extract' | 'done'
  percent?: number
}

export interface RepairResult {
  ok: boolean
  repaired: string[]
  failed: { file: string; error: string }[]
  bins: BinInfo
}

export interface AppState {
  settings: Settings
  jobs: Job[]
  history: Job[]
  convertJobs: ConvertJob[]
  bins: BinInfo
  version: string
  update: UpdateState
  /** Die Warteschlange pausiert: es startet kein neuer Job. */
  queuePaused: boolean
}

export interface UpdateResult {
  ok: boolean
  version: string | null
  message: string
}

/* ---------------- Konverter ---------------- */

export type ConvertTargetId =
  | 'mp4'
  | 'mkv'
  | 'webm'
  | 'mov'
  | 'mp3'
  | 'm4a'
  | 'wav'
  | 'flac'
  | 'ogg'
  | 'jpg'
  | 'png'
  | 'webp'
  | 'bmp'

export type ConvertKind = 'video' | 'audio' | 'image'

export interface ConvertTargetDef {
  id: ConvertTargetId
  kind: ConvertKind
  ext: string
  labelKey: string
  needsBitrate: boolean
  remux?: boolean
}

export const CONVERT_TARGETS: ConvertTargetDef[] = [
  { id: 'mp4', kind: 'video', ext: 'mp4', labelKey: 'convTarget.mp4', needsBitrate: false },
  { id: 'mkv', kind: 'video', ext: 'mkv', labelKey: 'convTarget.mkv', needsBitrate: false, remux: true },
  { id: 'webm', kind: 'video', ext: 'webm', labelKey: 'convTarget.webm', needsBitrate: false },
  { id: 'mov', kind: 'video', ext: 'mov', labelKey: 'convTarget.mov', needsBitrate: false },
  { id: 'mp3', kind: 'audio', ext: 'mp3', labelKey: 'convTarget.mp3', needsBitrate: true },
  { id: 'm4a', kind: 'audio', ext: 'm4a', labelKey: 'convTarget.m4a', needsBitrate: true },
  { id: 'wav', kind: 'audio', ext: 'wav', labelKey: 'convTarget.wav', needsBitrate: false },
  { id: 'flac', kind: 'audio', ext: 'flac', labelKey: 'convTarget.flac', needsBitrate: false },
  { id: 'ogg', kind: 'audio', ext: 'ogg', labelKey: 'convTarget.ogg', needsBitrate: true },
  { id: 'jpg', kind: 'image', ext: 'jpg', labelKey: 'convTarget.jpg', needsBitrate: false },
  { id: 'png', kind: 'image', ext: 'png', labelKey: 'convTarget.png', needsBitrate: false },
  { id: 'webp', kind: 'image', ext: 'webp', labelKey: 'convTarget.webp', needsBitrate: false },
  { id: 'bmp', kind: 'image', ext: 'bmp', labelKey: 'convTarget.bmp', needsBitrate: false }
]

export interface MediaInfo {
  path: string
  name: string
  size: number
  duration: number
  hasVideo: boolean
  hasAudio: boolean
  isImage: boolean
  width?: number
  height?: number
  videoCodec?: string
  audioCodec?: string
  bitrate?: number
  channels?: number
}

export interface ProbeResult {
  path: string
  name: string
  info?: MediaInfo
  error?: string
}

export interface ConvertRequest {
  inputPath: string
  target: ConvertTargetId
  quality: ConvertQuality
  /** 0 = Originalauflösung */
  maxHeight: number
  audioBitrate: number
  metadata: boolean
  /** Sekunden; 0 = erstes Frame. Nur für Video → Bild relevant. */
  frameTime: number
}

export interface ConvertJob {
  id: string
  inputPath: string
  inputName: string
  duration: number
  sourceHeight?: number
  sourceIsImage?: boolean
  target: ConvertTargetId
  quality: ConvertQuality
  maxHeight: number
  audioBitrate: number
  metadata: boolean
  frameTime: number
  outputPath?: string
  status: JobStatus
  progress: number
  speed?: string
  eta?: string
  outputSize?: number
  error?: string
  errorKey?: string
  errorVars?: Record<string, string | number>
  errorDetail?: string
  createdAt: number
}

/* ---------------- API ---------------- */

export interface Api {
  getState(): Promise<AppState>
  fetchInfo(url: string, playlistMode: PlaylistMode): Promise<VideoInfo>
  addDownload(req: DownloadRequest): Promise<Job>
  addDownloads(reqs: DownloadRequest[]): Promise<Job[]>
  addBundles(reqs: DownloadRequest[]): Promise<Job[]>
  cancel(id: string): Promise<void>
  pause(id: string): Promise<void>
  resume(id: string): Promise<void>
  pauseAll(): Promise<void>
  resumeAll(): Promise<void>
  retry(id: string): Promise<void>
  remove(id: string): Promise<void>
  /** Vollst�ndiges yt-dlp-/FFmpeg-Protokoll eines Jobs (leer = keines). */
  getLog(id: string): Promise<string>
  /** Liefert die `key|kind`-Token der Auftrage, die bereits im Archiv sind. */
  checkArchive(reqs: DownloadRequest[]): Promise<string[]>
  clearArchive(): Promise<void>
  clearHistory(): Promise<void>
  removeHistory(id: string): Promise<void>
  updateSettings(patch: Partial<Settings>): Promise<Settings>
  resetSettings(): Promise<Settings>
  chooseFolder(): Promise<string | null>
  openPath(p: string): Promise<void>
  showItem(p: string): Promise<void>
  openDataDir(): Promise<void>
  updateYtDlp(): Promise<UpdateResult>
  readClipboard(): Promise<string>
  chooseMediaFiles(): Promise<string[]>
  probeMedia(paths: string[]): Promise<ProbeResult[]>
  convertAdd(req: ConvertRequest): Promise<ConvertJob>
  convertCancel(id: string): Promise<void>
  convertRetry(id: string): Promise<void>
  convertRemove(id: string): Promise<void>
  checkAppUpdate(): Promise<UpdateState>
  installAppUpdate(): Promise<UpdateState>
  openUpdateDir(): Promise<void>
  repairBinaries(): Promise<RepairResult>
  getPathForFile(file: unknown): string
  onQueue(cb: (jobs: Job[], queuePaused: boolean) => void): () => void
  onHistory(cb: (jobs: Job[]) => void): () => void
  onConvertQueue(cb: (jobs: ConvertJob[]) => void): () => void
  onToast(cb: (message: string) => void): () => void
  onUpdate(cb: (state: UpdateState) => void): () => void
  onBinariesProgress(cb: (progress: RepairProgress) => void): () => void
}
