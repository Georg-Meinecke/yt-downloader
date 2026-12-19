import { BrowserWindow, Notification, shell } from 'electron'
import { type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {
  BinPaths,
  BundlePartId,
  DownloadRequest,
  Job,
  JobStep,
  JobStepId,
  JobStepStatus,
  Mode,
  Settings,
  ThumbnailFormat
} from '../shared/types'
import { translate } from '../shared/i18n'
import {
  frameSequencePattern,
  framesZipName,
  framesZipNameWithCounter,
  wantsFrames
} from '../shared/frames'
import { profileFromSettings } from '../shared/profile'
import { buildDownloadArgs, mapError, type MappedError } from './ytdlp'
import {
  extractAudio,
  extractFrames,
  extractVideo,
  type FfmpegRunOptions
} from './ffmpeg'
import { createZip, ZipCanceledError } from './zip'
import { killTree, spawnTool } from './proc'

interface ActiveDownload {
  proc: ChildProcess
  canceled: boolean
  /** true, sobald der Nutzer den laufenden Netzwerk-Download pausiert. */
  paused?: boolean
}

interface PartResult {
  code: number
  canceled: boolean
  /** Der Teillauf wurde pausiert (Prozess beendet, Reste bleiben liegen). */
  paused?: boolean
  errorLog: string
  filePath?: string
}

class BundleCanceledError extends Error {}
/** Wird geworfen, wenn ein Alles-Download waehrend des Netzwerk-Teils pausiert wird. */
class BundlePausedError extends Error {}

/** Wird geworfen, wenn eine Frames-ZIP abgebrochen wurde. */
class FramesCanceledError extends Error {}

class BundlePartError extends Error {
  constructor (
    readonly mapped: MappedError,
    readonly detail: string
  ) {
    super(mapped.key)
    this.name = 'BundlePartError'
  }
}

function formatSpeed (bytesPerSecond: number): string | undefined {
  if (!Number.isFinite(bytesPerSecond) || bytesPerSecond <= 0) return undefined
  if (bytesPerSecond >= 1024 * 1024) return `${(bytesPerSecond / (1024 * 1024)).toFixed(1)} MB/s`
  return `${Math.round(bytesPerSecond / 1024)} KB/s`
}

function formatEta (seconds: number): string | undefined {
  if (!Number.isFinite(seconds) || seconds <= 0) return undefined
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

/* ---------------- Fortschritt: Phasen, Schritte, Glättung ---------------- */

/** Bereich einer Phase auf der Gesamtskala 0–100. */
interface StageRange {
  from: number
  to: number
}

/**
 * Gewichtung der Phasen.
 *
 * Der Ring zeigt den **Gesamt**fortschritt: Der Netzwerk-Download ist der
 * größte Block, die lokale Ableitung und das ZIP-Packen die Restzeit. So sieht
 * man auf einen Blick, wie viel wirklich fertig ist – und die Checkliste sagt,
 * was genau noch fehlt.
 */
const RANGES = {
  normalDownload: { from: 0, to: 95 },
  normalProcess: { from: 95, to: 98 },
  /** Frames-ZIP: 95–98 (Extraktion 95–97, Zippen 97–98). */
  normalFrames: { from: 95, to: 98 },
  /** Frames-ZIP ohne anschließendes normales ZIP: Zippen bis 100. */
  normalFramesZipEnd: { from: 97, to: 100 },
  normalZip: { from: 98, to: 100 },
  bundleDownload: { from: 0, to: 85 },
  bundleVideo: { from: 85, to: 90 },
  bundleAudio: { from: 90, to: 98 },
  bundleZip: { from: 98, to: 100 },
  /** Alter 3-Teile-Weg (nur noch bei `--split-chapters`). */
  legacyBundle: { from: 0, to: 95 },
  legacyBundleZip: { from: 95, to: 100 }
} as const

function mapRange (range: StageRange, fraction: number): number {
  const clamped = Math.min(1, Math.max(0, fraction))
  return range.from + (range.to - range.from) * clamped
}

/** Geschwindigkeit/Restzeit geglättet, damit die Anzeige nicht springt. */
function smooth (previous: number | undefined, next: number, alpha = 0.45): number {
  if (previous === undefined || !Number.isFinite(previous)) return next
  return previous * (1 - alpha) + next * alpha
}

function setStep (job: Job, id: JobStepId, status: JobStepStatus): void {
  const step = job.steps?.find((item) => item.id === id)
  // Einmal als „übersprungen“ markiert (z. B. Untertitel-Fehler) bleibt es so.
  if (step && step.status !== 'skipped') step.status = status
}

/**
 * Netzwerk-Rohwerte zurücksetzen, sobald ein lokaler Schritt beginnt.
 * Die Zeile „14 MB von 29 MB“ wäre sonst nach dem Download stehen geblieben.
 */
function clearTelemetry (job: Job): void {
  job.speed = undefined
  job.eta = undefined
  job.speedBps = undefined
  job.etaSeconds = undefined
  job.bytesDone = undefined
  job.bytesTotal = undefined
  job.bytesBase = undefined
  job.fragmentIndex = undefined
  job.fragmentCount = undefined
}

/** Erzeugt die Schritt-Checkliste für einen neuen Auftrag. */
function initialSteps (req: DownloadRequest): JobStep[] {
  if (req.bundle) {
    // Neuer Weg: einmal laden, dann lokal Video und Audio ableiten.
    const steps: JobStep[] = [
      { id: 'both', status: 'pending' },
      { id: 'subs', status: 'pending' },
      { id: 'thumb', status: 'pending' },
      { id: 'video', status: 'pending' },
      { id: 'audio', status: 'pending' }
    ]
    if (req.bundle.zip) steps.push({ id: 'zip', status: 'pending' })
    return steps
  }
  const steps: JobStep[] = [
    { id: 'download', status: 'pending' },
    { id: 'process', status: 'pending' }
  ]
  if (wantsFrames(req)) steps.push({ id: 'frames', status: 'pending' })
  if (req.zip) steps.push({ id: 'zip', status: 'pending' })
  return steps
}

/** Checkliste für den alten 3-Teile-Weg (Kapitelsplitting). */
function legacyBundleSteps (req: DownloadRequest): JobStep[] {
  const steps: JobStep[] = [
    { id: 'video', status: 'pending' },
    { id: 'subs', status: 'pending' },
    { id: 'thumb', status: 'pending' },
    { id: 'audio', status: 'pending' },
    { id: 'both', status: 'pending' }
  ]
  if (req.bundle?.zip) steps.push({ id: 'zip', status: 'pending' })
  return steps
}

/** Namenssuffix der Hauptdatei eines Alles-Downloads. */
const BUNDLE_MAIN_SUFFIX = ' - Video+Audio'

/** Stammname einer Bundle-Hauptdatei (ohne Suffix und ohne Endung). */
function bundleStem (mainFile: string): string {
  const name = path.basename(mainFile).replace(/\.[^./\\]+$/, '')
  return name.endsWith(BUNDLE_MAIN_SUFFIX)
    ? name.slice(0, -BUNDLE_MAIN_SUFFIX.length)
    : name
}

/** Dateien, die yt-dlp als Nebenprodukt ablegt (keine Nutzdatei). */
const SIDECAR_RE =
  /\.(srt|vtt|ttml|ass|lrc|jwplayer|json3|json|description|txt|jpe?g|png|webp|gif|part|ytdl)$/i

/** Nur echte Nutzdateien (Video/Audio/Archiv) zählen als „etwas entstanden“. */
function isMediaFile (file: string): boolean {
  return !SIDECAR_RE.test(file)
}

/**
 * Nebenprodukte, die yt-dlp zusätzlich zum eigentlichen Medium lädt
 * (Untertitel, Thumbnail, Info-JSON, Description). Sie sind klein und dürfen
 * den Fortschritt des Videos nicht auf 100 % schieben.
 */
const PROGRESS_SIDECAR_RE =
  /\.(srt|vtt|ttml|ass|lrc|jwplayer|json3|json|description|txt|jpe?g|png|webp|gif)$/i

/** Sucht die von yt-dlp geschriebene Cover-Datei neben der Hauptdatei. */
function findSidecar (
  dir: string,
  mainFile: string,
  extensions: string[]
): string | undefined {
  const base = path.basename(mainFile).replace(/\.[^./\\]+$/, '')
  for (const extension of extensions) {
    const candidate = path.join(dir, `${base}.${extension}`)
    if (fs.existsSync(candidate)) return candidate
  }
  return undefined
}

/** Ein Teilschritt eines Alles-Downloads. */
interface BundlePartOptions {
  mode: Mode
  /** Suffix für den Dateinamen (`Video`, `Audio`, `Video+Audio`). */
  label: string
  /** Fortschrittsbereich dieses Teils auf der Gesamtskala. */
  range?: StageRange
  partIndex: number
  partCount: number
  /** Untertitel-Sprachen dieses Teils (leer = keine). */
  subtitleLangs: string[]
  saveThumbnail: boolean
  embedThumbnail: boolean
  thumbnailFormat: ThumbnailFormat
  /** true, wenn dieser Lauf einen pausierten Download fortsetzt. */
  resume?: boolean
}

interface BundlePartOutcome {
  result: PartResult
  /** true, wenn der Lauf wegen Untertitelfehlern ohne Untertitel wiederholt wurde. */
  retriedWithoutSubs: boolean
}

function notifyDone (job: Job, settings: Settings): void {
  if (!settings.notifyOnDone || !Notification.isSupported()) return
  const title = translate(settings.language, 'notify.downloadTitle')
  const body = translate(settings.language, 'notify.downloadBody', { title: job.request.title || job.request.url })
  const notification = new Notification({ title, body })
  notification.on('click', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
    if (job.filePath) shell.showItemInFolder(job.filePath)
  })
  notification.show()
}

const BUNDLE_PARTS: BundlePartId[] = ['video', 'audio', 'both']

/** Untertitel-Fehler, die yt-dlp vor dem eigentlichen Download abbrechen lässt. */
const SUBTITLE_ERROR = /unable to download (?:video )?subtitles?|subtitles?.*(?:429|too many requests)/i

function partLabel (part: BundlePartId): string {
  if (part === 'audio') return 'Audio'
  if (part === 'both') return 'Video+Audio'
  return 'Video'
}

/**
 * Untertitel-Sprachen fuer den Hauptteil eines Alles-Downloads: die
 * benutzten Sprachen plus Deutsch/Englisch (dafür gibt es den Bundle-Button).
 */
function bundleSubtitleLangs (langs: string[]): string[] {
  return [...new Set([...langs, 'de', 'en'])]
}

/** Hängt ein Lesbares Suffix vor die yt-dlp-Extension. */
function withSuffix (template: string, suffix: string): string {
  if (template.includes('.%(ext)s')) {
    return template.replace('.%(ext)s', ` - ${suffix}.%(ext)s`)
  }
  if (template.includes('%(ext)s')) {
    return template.replace('%(ext)s', ` - ${suffix}.%(ext)s`)
  }
  return `${template} - ${suffix}`
}

/** Marker-Datei, in die yt-dlp den fertigen Pfad schreibt (UTF-8-sicher). */
function markerPath (id: string): string {
  return path.join(os.tmpdir(), 'yt-downloader', `marker-${id}.txt`)
}

function removeMarker (file: string): void {
  try {
    fs.rmSync(file, { force: true })
  } catch {
    /* egal */
  }
}

function readMarker (file: string): string | undefined {
  try {
    if (!fs.existsSync(file)) return undefined
    const content = fs.readFileSync(file, 'utf8')
    const line = content.split(/\r?\n/).find((item) => item.startsWith('DLDONE|'))
    return line ? line.slice('DLDONE|'.length).trim() : undefined
  } catch {
    return undefined
  }
}

function sanitizeFilename (input: string): string {
  const cleaned = input
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 150)
  return cleaned || 'Download'
}

function uniqueZipPath (outDir: string, title: string, videoId?: string): string {
  const idPart = videoId ? ` [${sanitizeFilename(videoId)}]` : ''
  const base = `${sanitizeFilename(title)}${idPart}`
  let candidate = path.join(outDir, `${base}.zip`)
  let counter = 2
  while (fs.existsSync(candidate)) {
    candidate = path.join(outDir, `${base} (${counter}).zip`)
    counter += 1
  }
  return candidate
}

function uniqueFramesZipPath (dir: string, stem: string): string {
  let candidate = path.join(dir, framesZipName(stem))
  let counter = 2
  while (fs.existsSync(candidate)) {
    candidate = path.join(dir, framesZipNameWithCounter(stem, counter))
    counter += 1
  }
  return candidate
}

function listFiles (dir: string): string[] {
  const result: string[] = []
  const walk = (current: string): void => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) walk(full)
      else if (entry.isFile()) result.push(full)
    }
  }
  walk(dir)
  return result.sort((a, b) => a.localeCompare(b))
}

export class DownloadManager extends EventEmitter {
  private jobs: Job[] = []
  private active = new Map<string, ActiveDownload>()
  private running = new Set<string>()
  private canceledIds = new Set<string>()
  /** Pausierte Jobs: Prozess beendet, Reste (.part) bleiben erhalten. */
  private pausedIds = new Set<string>()
  /** Pausierte Jobs mit angefangenen Dateien - nur die nutzen `--continue`. */
  private partialIds = new Set<string>()
  /** Beim naechsten Start fortsetzen (weiterladen statt ueberschreiben). */
  private resumeIds = new Set<string>()
  /** Gesperrte Warteschlange: es startet kein neuer Job. */
  private queuePaused = false
  private bundleDirs = new Map<string, string>()
  /** Jobs, die nach einem Untertitel-Fehler schon einmal ohne Untertitel liefen. */
  private subtitleRetried = new Set<string>()
  /** Letzte Protokollzeilen pro Job (yt-dlp/FFmpeg) fuer die Log-Ansicht. */
  private logs = new Map<string, string[]>()
  private emitTimer: NodeJS.Timeout | null = null

  constructor (
    private readonly getSettings: () => Settings,
    private readonly getBin: () => BinPaths,
    private readonly onFinished?: (job: Job) => void,
    /** Ordner fuer die Logdateien (`userData/logs`); ohne werden keine geschrieben. */
    private readonly logDir?: string
  ) {
    super()
  }

  /**
   * Einstellungen dieses Auftrags: globale Werte plus Preset-Schnappschuss.
   *
   * Ein in der Warteschlange liegender Job behaelt seine Optionen, auch wenn
   * der Nutzer danach Preset oder Einstellungen aendert.
   */
  private effectiveSettings (job: Job): Settings {
    const settings = this.getSettings()
    return job.request.profile ? { ...settings, ...job.request.profile } : settings
  }

  /** Haengt eine Protokollzeile an den Job (hochstens 200 Zeilen). */
  private appendLog (job: Job, line: string): void {
    if (!line.trim()) return
    let buffer = this.logs.get(job.id)
    if (!buffer) {
      buffer = []
      this.logs.set(job.id, buffer)
    }
    buffer.push(line)
    if (buffer.length > 200) buffer.splice(0, buffer.length - 200)
  }

  /** Schreibt das Protokoll eines fertigen Jobs auf die Platte. */
  private writeLog (job: Job): void {
    const buffer = this.logs.get(job.id)
    if (!buffer || buffer.length === 0 || !this.logDir) return
    try {
      fs.mkdirSync(this.logDir, { recursive: true })
      fs.writeFileSync(path.join(this.logDir, `${job.id}.log`), buffer.join('\n'), 'utf8')
    } catch {
      /* Logdatei ist reine Hilfe - ein Schreibfehler blockiert nie den Job. */
    }
  }

  /** Vollstaendiges Protokoll eines Jobs (leer, wenn keines existiert). */
  getLog (id: string): string {
    const buffer = this.logs.get(id)
    if (buffer) return buffer.join('\n')
    // Logdatei vom letzten Lauf (z. B. Verlaufseintrag nach Neustart).
    if (this.logDir) {
      try {
        return fs.readFileSync(path.join(this.logDir, `${id}.log`), 'utf8')
      } catch {
        /* keine Logdatei vorhanden */
      }
    }
    return ''
  }

  /** true, wenn die Warteschlange pausiert ist. */
  isQueuePaused (): boolean {
    return this.queuePaused
  }

  list (): Job[] {
    return this.snapshot()
  }

  add (req: DownloadRequest): Job {
    // Preset-Schnappschuss: der Job behaelt seine Optionen, auch wenn der
    // Nutzer danach Einstellungen oder Presets aendert.
    const request: DownloadRequest = req.profile
      ? req
      : { ...req, profile: profileFromSettings(this.getSettings()) }
    const job: Job = {
      id: randomUUID(),
      request,
      status: 'queued',
      progress: 0,
      steps: initialSteps(request),
      createdAt: Date.now()
    }
    this.jobs.push(job)
    this.emitUpdate(true)
    this.pump()
    return { ...job }
  }

  addMany (reqs: DownloadRequest[]): Job[] {
    return reqs.map((req) => this.add(req))
  }

  cancel (id: string): void {
    const job = this.jobs.find((item) => item.id === id)
    if (!job) return

    if (job.status === 'queued') {
      job.status = 'canceled'
      job.finishedAt = Date.now()
      this.emitUpdate(true)
      return
    }

    if (job.status === 'paused') {
      job.status = 'canceled'
      job.finishedAt = Date.now()
      this.pausedIds.delete(id)
      this.partialIds.delete(id)
      this.resumeIds.delete(id)
      this.cleanupBundleDir(id)
      this.cleanupFramesDir(id)
      this.writeLog(job)
      this.emitUpdate(true)
      return
    }

    if (job.request.bundle || job.request.zip || wantsFrames(job.request)) {
      this.canceledIds.add(id)
    }
    const activeDownload = this.active.get(id)
    if (activeDownload) {
      activeDownload.canceled = true
      if (activeDownload.proc.pid) killTree(activeDownload.proc.pid)
      return
    }
    // Kein laufender Prozess: Job packt gerade die ZIP – Abbruch über die
    // canceledIds-Prüfung im createZip-Callback.
    if (job.request.zip && job.status === 'processing') {
      this.emitUpdate(true)
    }
  }

  /**
   * Pausiert einen Job.
   *
   * Nur der Netzwerk-Download laesst sich sauber anhalten: der yt-dlp-Prozess
   * wird beendet, aber `.part`- und Fragmentdateien bleiben liegen. Laeufige
   * lokale Schritte (FFmpeg, ZIP) laufen zu Ende - die UI blendet die Pause
   * waehrend `processing` deshalb aus.
   */
  pause (id: string): void {
    const job = this.jobs.find((item) => item.id === id)
    if (!job) return
    if (job.status === 'queued') {
      job.status = 'paused'
      this.emitUpdate(true)
      return
    }
    if (job.status !== 'downloading') return

    this.pausedIds.add(id)
    this.partialIds.add(id)
    const activeDownload = this.active.get(id)
    if (activeDownload) {
      activeDownload.paused = true
      if (activeDownload.proc.pid) killTree(activeDownload.proc.pid)
    } else {
      // Kein Prozess mehr aktiv (Zwischenzustand): direkt als pausiert markieren.
      job.status = 'paused'
      this.pausedIds.delete(id)
      this.writeLog(job)
    }
    this.emitUpdate(true)
  }

  /** Setzt einen pausierten Job fort - die Restdateien werden weitergeladen. */
  resume (id: string): void {
    const job = this.jobs.find((item) => item.id === id)
    if (!job || job.status !== 'paused') return
    this.pausedIds.delete(id)
    // Nur mit angefangenen Dateien lohnt sich `--continue`; ein nie gestarteter
    // Job startet frisch und darf vorhandene Dateien ueberschreiben.
    if (this.partialIds.delete(id)) this.resumeIds.add(id)
    job.status = 'queued'
    job.finishedAt = undefined
    this.emitUpdate(true)
    this.pump()
  }

  /** Pausiert die ganze Warteschlange (laufende Jobs + keine neuen Starts). */
  pauseAll (): void {
    this.queuePaused = true
    for (const job of this.jobs) {
      if (job.status === 'downloading' || job.status === 'queued') this.pause(job.id)
    }
    this.emitUpdate(true)
  }

  /** Setzt die Warteschlange und alle pausierten Jobs fort. */
  resumeAll (): void {
    this.queuePaused = false
    for (const job of this.jobs) {
      if (job.status === 'paused') this.resume(job.id)
    }
    this.pump()
    this.emitUpdate(true)
  }

  retry (id: string): void {
    const job = this.jobs.find((j) => j.id === id)
    if (!job || (job.status !== 'error' && job.status !== 'canceled')) return
    this.canceledIds.delete(id)
    this.pausedIds.delete(id)
    this.partialIds.delete(id)
    this.resumeIds.delete(id)
    this.subtitleRetried.delete(id)
    this.cleanupBundleDir(id)
    this.cleanupFramesDir(id)
    job.status = 'queued'
    job.progress = 0
    job.error = undefined
    job.errorKey = undefined
    job.errorDetail = undefined
    job.errorVars = undefined
    job.filePath = undefined
    job.framesPath = undefined
    job.speed = undefined
    job.eta = undefined
    job.speedBps = undefined
    job.etaSeconds = undefined
    job.bytesDone = undefined
    job.bytesTotal = undefined
    job.bytesBase = undefined
    job.fragmentIndex = undefined
    job.fragmentCount = undefined
    job.startedAt = undefined
    job.finishedAt = undefined
    job.steps = this.stepsFor(job.request)
    this.emitUpdate(true)
    this.pump()
  }

  /** Schritt-Checkliste passend zum eingeschlagenen Weg (neu vs. Kapitelsplitting). */
  private stepsFor (req: DownloadRequest): JobStep[] {
    if (req.bundle && this.getSettings().splitChapters) return legacyBundleSteps(req)
    return initialSteps(req)
  }

  remove (id: string): void {
    const activeDownload = this.active.get(id)
    if (activeDownload) {
      activeDownload.canceled = true
      if (activeDownload.proc.pid) killTree(activeDownload.proc.pid)
    }
    this.canceledIds.add(id)
    this.pausedIds.delete(id)
    this.partialIds.delete(id)
    this.resumeIds.delete(id)
    this.subtitleRetried.delete(id)
    this.logs.delete(id)
    if (this.logDir) {
      try {
        fs.rmSync(path.join(this.logDir, `${id}.log`), { force: true })
      } catch {
        /* Logdatei war nie da */
      }
    }
    this.jobs = this.jobs.filter((j) => j.id !== id)
    this.cleanupBundleDir(id)
    this.cleanupFramesDir(id)
    this.emitUpdate(true)
  }

  private snapshot (): Job[] {
    return this.jobs.map((job) => ({
      ...job,
      request: { ...job.request }
    }))
  }

  private emitUpdate (immediate = false): void {
    if (immediate) {
      if (this.emitTimer) {
        clearTimeout(this.emitTimer)
        this.emitTimer = null
      }
      this.emit('update', this.snapshot())
      return
    }
    if (this.emitTimer) return
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null
      this.emit('update', this.snapshot())
    }, 150)
  }

  pump (): void {
    if (this.queuePaused) return
    const max = Math.max(1, Math.min(3, this.getSettings().maxParallel || 1))
    while (this.running.size < max) {
      const next = this.jobs.find((job) => job.status === 'queued')
      if (!next) break
      this.start(next)
    }
  }

  private start (job: Job): void {
    // Beim Fortsetzen einen pausierten Job mit `--continue` weiterladen.
    const resume = this.resumeIds.delete(job.id)
    if (job.request.bundle) {
      void this.startBundle(job, resume)
      return
    }

    const settings = this.effectiveSettings(job)
    const bins = this.getBin()

    try {
      fs.mkdirSync(settings.outDir, { recursive: true })
    } catch {
      job.status = 'error'
      job.errorKey = 'error.folderCreate'
      job.errorVars = { path: settings.outDir }
      job.error = translate(settings.language, 'error.folderCreate', { path: settings.outDir })
      job.finishedAt = Date.now()
      this.emitUpdate(true)
      this.pump()
      return
    }

    job.status = 'downloading'
    job.progress = 0
    job.error = undefined
    job.errorKey = undefined
    job.errorDetail = undefined
    job.errorVars = undefined
    job.filePath = undefined
    job.framesPath = undefined
    job.speed = undefined
    job.eta = undefined
    job.speedBps = undefined
    job.etaSeconds = undefined
    job.bytesDone = undefined
    job.bytesTotal = undefined
    job.bytesBase = undefined
    job.fragmentIndex = undefined
    job.fragmentCount = undefined
    job.startedAt = Date.now()
    job.finishedAt = undefined
    job.steps = this.stepsFor(job.request)
    setStep(job, 'download', 'active')

    const markerFile = markerPath(job.id)
    removeMarker(markerFile)

    let args: string[]
    try {
      // Nach einem Untertitel-Fehler läuft der Job nur noch ohne Untertitel.
      const argsSettings = this.subtitleRetried.has(job.id)
        ? { ...settings, subtitleLangs: [] }
        : settings
      args = buildDownloadArgs(job.request, settings.outDir, bins, argsSettings, markerFile, resume)
    } catch (err) {
      job.status = 'error'
      job.error = err instanceof Error ? err.message : 'Unbekannter Fehler'
      job.finishedAt = Date.now()
      this.emitUpdate(true)
      this.pump()
      return
    }

    this.running.add(job.id)
    const proc = spawnTool(bins.ytDlp, args)
    const activeDownload: ActiveDownload = { proc, canceled: false }
    this.active.set(job.id, activeDownload)
    this.emitUpdate(true)

    let stdoutBuf = ''
    let stderrBuf = ''
    let errorLog = ''

    proc.stdout?.setEncoding('utf8')
    proc.stdout?.on('data', (chunk: string) => {
      stdoutBuf += chunk
      const lines = stdoutBuf.split(/\r?\n/)
      stdoutBuf = lines.pop() ?? ''
      for (const line of lines) {
        if (this.handleProgressLine(job, line)) continue
        this.appendLog(job, line)
      }
    })

    proc.stderr?.setEncoding('utf8')
    proc.stderr?.on('data', (chunk: string) => {
      stderrBuf += chunk
      const lines = stderrBuf.split(/\r?\n/)
      stderrBuf = lines.pop() ?? ''
      for (const line of lines) {
        if (this.handleProgressLine(job, line)) continue
        if (line.trim()) {
          errorLog += line + '\n'
          this.appendLog(job, line)
          if (errorLog.length > 40000) errorLog = errorLog.slice(-40000)
        }
      }
    })

    const finish = (): void => {
      this.active.delete(job.id)
      this.running.delete(job.id)
      this.writeLog(job)
      this.emitUpdate(true)
      this.pump()
    }

    proc.on('error', (err) => {
      if (job.status !== 'error') {
        job.status = 'error'
        job.errorKey = 'error.startFailed'
        job.errorVars = { detail: err.message }
        job.error = translate(settings.language, 'error.startFailed', { detail: err.message })
        job.finishedAt = Date.now()
      }
      finish()
    })

    proc.on('close', (code) => {
      job.finishedAt = Date.now()
      job.speed = undefined
      job.eta = undefined
      job.speedBps = undefined
      job.etaSeconds = undefined

      // Marker hat Vorrang: yt-dlp stript Nicht-ASCII auf der Konsole.
      const markedPath = readMarker(markerFile)
      if (markedPath) job.filePath = markedPath
      removeMarker(markerFile)

      if (activeDownload.canceled) {
        job.status = 'canceled'
        if (!job.request.bundle) this.canceledIds.delete(job.id)
        finish()
        return
      }

      if (activeDownload.paused) {
        // Pausiert: .part- und Fragmentdateien bleiben liegen, der naechste
        // Start lädt mit `--continue` weiter.
        job.status = 'paused'
        job.finishedAt = undefined
        this.pausedIds.delete(job.id)
        finish()
        return
      }

      if (code === 0) {
        // Marker/`--print` können fehlen (z.B. wenn yt-dlp die Datei als
        // bereits vorhanden übersprungen hat) - dann den Pfad sonstwo suchen.
        if (!job.filePath) job.filePath = this.recoverFilePath(job, settings)
        this.subtitleRetried.delete(job.id)
        void this.completeDownload(job, settings, finish)
        return
      }

      const mapped = mapError(errorLog, code ?? -1, settings.cookiesBrowser)

      // Untertitel können z. B. mit HTTP 429 scheitern, bevor das Video
      // geladen wird – ein zweiter Lauf ohne Untertitel rettet den Download.
      if (
        SUBTITLE_ERROR.test(errorLog) &&
        !this.subtitleRetried.has(job.id) &&
        settings.subtitleLangs.length > 0
      ) {
        this.subtitleRetried.add(job.id)
        finish()
        this.start(job)
        return
      }

      job.status = 'error'
      job.errorKey = mapped.key
      job.errorVars = mapped.vars
      job.error = translate(settings.language, mapped.key, mapped.vars)
      this.subtitleRetried.delete(job.id)
      if (!job.request.bundle) this.canceledIds.delete(job.id)
      finish()
    })
  }

  /**
   * Sucht die Ausgabedatei eines fertigen Downloads, wenn Marker und
   * `--print` keinen Pfad lieferten (z.B. uebersprungene Datei oder
   * Nicht-ASCII-Konsole).
   */
  private recoverFilePath (job: Job, settings: Settings): string | undefined {
    const req = job.request
    try {
      const files = fs
        .readdirSync(settings.outDir)
        .filter((name) => isMediaFile(name))
        .map((name) => {
          const full = path.join(settings.outDir, name)
          let mtime = 0
          try {
            mtime = fs.statSync(full).mtimeMs
          } catch {
            /* Datei gerade weg */
          }
          return { name, full, mtime }
        })
        .sort((a, b) => b.mtime - a.mtime)
      if (files.length === 0) return undefined
      if (req.videoId) {
        const bracket = `[${req.videoId}]`
        const hit = files.find((file) => file.name.includes(bracket))
        if (hit) return hit.full
      }
      if (req.title && req.title.length >= 8) {
        const stem = req.title.replace(/[<>:"/\\|?*]/g, '_').slice(0, 60)
        const hit = files.find((file) => file.name.startsWith(stem))
        if (hit) return hit.full
      }
    } catch {
      /* Zielordner nicht lesbar */
    }
    return undefined
  }

  /**
   * Schließt einen erfolgreichen yt-dlp-Lauf ab: optionale Frames-ZIP,
   * optionales ZIP aller Dateien, sonst direkt „fertig“.
   */
  private async completeDownload (
    job: Job,
    settings: Settings,
    finish: () => void
  ): Promise<void> {
    try {
      // Wurde die Nachbearbeitung nie angekündigt, gab es keine – dann als
      // „übersprungen“ markieren, sonst als erledigt (ein bereits erledigter
      // Schritt darf nicht zurückfallen).
      const processStep = job.steps?.find((step) => step.id === 'process')
      if (processStep?.status === 'active') setStep(job, 'process', 'done')
      else if (processStep?.status === 'pending') setStep(job, 'process', 'skipped')

      if (wantsFrames(job.request) && job.filePath) {
        const ok = await this.runFramesStep(job, settings)
        if (!ok) return
      }

      if (job.request.zip && job.filePath) {
        // Alle Dateien dieses Auftrags in eine ZIP packen.
        job.status = 'processing'
        setStep(job, 'zip', 'active')
        this.emitUpdate(true)
        await this.packJobFiles(job, settings)
        return
      }

      job.status = 'done'
      job.progress = 100
      job.speed = undefined
      job.eta = undefined
      job.speedBps = undefined
      job.etaSeconds = undefined
      job.finishedAt = Date.now()
      notifyDone(job, this.getSettings())
      this.onFinished?.({ ...job, request: { ...job.request } })
    } finally {
      if (!job.request.bundle) this.canceledIds.delete(job.id)
      finish()
    }
  }

  /** Extrahiert alle Frames und packt sie in `frames/…` innerhalb einer ZIP. */
  private async runFramesStep (job: Job, settings: Settings): Promise<boolean> {
    const mainPath = job.filePath
    if (!mainPath || !fs.existsSync(mainPath)) {
      return this.failFrames(job, settings, 'Keine Videodatei gefunden.')
    }

    const requestedFormat = job.request.framesFormat ?? settings.framesFormat
    const format = requestedFormat === 'png' ? 'png' : 'jpg'
    const dir = path.dirname(mainPath)
    const stem = path.basename(mainPath).replace(/\.[^./\\]+$/, '')
    const temp = this.framesTempDir(job.id)
    const framesDir = path.join(temp, 'frames')

    job.status = 'processing'
    job.progress = Math.max(job.progress, RANGES.normalFrames.from)
    clearTelemetry(job)
    setStep(job, 'frames', 'active')
    this.emitUpdate(true)

    try {
      fs.rmSync(temp, { recursive: true, force: true })
      fs.mkdirSync(framesDir, { recursive: true })

      const bins = this.getBin()
      await extractFrames({
        ffmpeg: bins.ffmpeg,
        ffprobe: bins.ffprobe,
        input: mainPath,
        outputDir: framesDir,
        format,
        pattern: frameSequencePattern(format),
        opts: this.ffmpegOptions(job, (percent) => {
          job.progress = Math.max(
            job.progress,
            mapRange({ from: RANGES.normalFrames.from, to: 97 }, percent / 100)
          )
          this.emitUpdate()
        })
      })
      this.active.delete(job.id)
      if (this.canceledIds.has(job.id)) throw new FramesCanceledError()

      const names = fs
        .readdirSync(framesDir)
        .filter((name) => name.toLowerCase().endsWith(`.${format}`))
        .sort((a, b) => a.localeCompare(b))
      if (names.length === 0) throw new Error('Keine Frames extrahiert.')

      const entries = names.map((name) => ({
        path: path.join(framesDir, name),
        name: `frames/${name}`
      }))
      const zipPath = uniqueFramesZipPath(dir, stem)
      const zipRange = job.request.zip
        ? { from: 97, to: RANGES.normalFrames.to }
        : RANGES.normalFramesZipEnd
      await createZip(
        zipPath,
        entries,
        (progress) => {
          if (progress.bytesTotal > 0) {
            job.progress = Math.max(
              job.progress,
              mapRange(zipRange, progress.bytesDone / progress.bytesTotal)
            )
            this.emitUpdate()
          }
        },
        () => this.canceledIds.has(job.id)
      )

      job.framesPath = zipPath
      setStep(job, 'frames', 'done')
      job.speed = undefined
      job.eta = undefined
      job.speedBps = undefined
      job.etaSeconds = undefined
      this.emitUpdate(true)
      return true
    } catch (err) {
      this.active.delete(job.id)
      job.speed = undefined
      job.eta = undefined
      job.speedBps = undefined
      job.etaSeconds = undefined
      job.finishedAt = Date.now()
      if (
        err instanceof FramesCanceledError ||
        err instanceof ZipCanceledError ||
        this.canceledIds.has(job.id)
      ) {
        job.status = 'canceled'
        this.emitUpdate(true)
        return false
      }
      const detail = err instanceof Error ? err.message : String(err)
      this.failFrames(job, settings, detail)
      return false
    } finally {
      this.cleanupFramesDir(job.id)
    }
  }

  /** Markiert den Job mit einem übersetzten Frames-Fehler. */
  private failFrames (job: Job, settings: Settings, detail: string): false {
    job.status = 'error'
    job.errorKey = 'error.framesFailed'
    job.errorVars = { detail }
    job.error = translate(settings.language, 'error.framesFailed', { detail })
    job.errorDetail = detail
    job.finishedAt = Date.now()
    this.emitUpdate(true)
    return false
  }

  /**
   * Packt alle Dateien eines abgeschlossenen Auftrags (Video, Untertitel,
   * Thumbnail, …) in eine ZIP und entfernt die Einzeldateien.
   */
  private async packJobFiles (job: Job, settings: Settings): Promise<void> {
    const filePath = job.filePath
    const finishJob = (status: 'done' | 'canceled' | 'error'): void => {
      job.status = status
      job.finishedAt = Date.now()
      this.emitUpdate(true)
      if (status === 'done') {
        notifyDone(job, this.getSettings())
        this.onFinished?.({ ...job, request: { ...job.request } })
      }
    }

    if (!filePath) {
      job.errorKey = 'error.zipFailed'
      job.errorVars = { detail: 'Keine heruntergeladene Datei gefunden.' }
      job.error = translate(settings.language, 'error.zipFailed', job.errorVars)
      finishJob('error')
      return
    }

    try {
      const dir = path.dirname(filePath)
      const base = path.basename(filePath).replace(/\.[^./\\]+$/, '')
      // Untertitel/Thumbnail tragen denselben Basisnamen wie die Hauptdatei.
      const entries = fs
        .readdirSync(dir)
        .filter(
          (name) =>
            name.toLowerCase().startsWith(`${base.toLowerCase()}.`) &&
            !name.toLowerCase().endsWith('.zip')
        )
        .map((name) => ({ path: path.join(dir, name), name }))
        .sort((a, b) => a.name.localeCompare(b.name))

      if (entries.length === 0) {
        throw new Error('Keine Dateien für das ZIP gefunden.')
      }

      const zipPath = uniqueZipPath(dir, base)
      job.progress = RANGES.normalZip.from
      await createZip(
        zipPath,
        entries,
        (progress) => {
          if (progress.bytesTotal > 0) {
            job.progress = mapRange(
              RANGES.normalZip,
              progress.bytesDone / progress.bytesTotal
            )
            this.emitUpdate()
          }
        },
        () => this.canceledIds.has(job.id)
      )

      // Einzeldateien erst nach erfolgreichem Zippen entfernen.
      for (const entry of entries) {
        try {
          fs.rmSync(entry.path, { force: true })
        } catch {
          /* Reste räumt der nächste Start auf */
        }
      }
      job.filePath = zipPath
      job.progress = 100
      setStep(job, 'zip', 'done')
      finishJob('done')
    } catch (err) {
      if (err instanceof ZipCanceledError || this.canceledIds.has(job.id)) {
        // Einzeldateien bleiben erhalten, die unvollständige ZIP wird entfernt.
        finishJob('canceled')
        return
      }
      const detail = err instanceof Error ? err.message : String(err)
      job.errorKey = 'error.zipFailed'
      job.errorVars = { detail }
      job.error = translate(settings.language, 'error.zipFailed', { detail })
      job.errorDetail = detail
      finishJob('error')
    }
  }

  /**
   * „Alles herunterladen“.
   *
   * **Ein** Netzwerk-Download (Video + Audio) – die übrigen Dateien entstehen
   * lokal: Videospur per Stream-Copy, Audiodatei per FFmpeg-Konvertierung.
   * Bis 1.8.0 liefen hier drei yt-dlp-Läufe und luden Video- und Audiospur
   * doppelt; rund die Hälfte der Netzlast war überflüssig.
   *
   * Ausnahme `splitChapters`: dort entstehen pro Kapitel eigene Dateien,
   * deshalb läuft vorerst `startBundleLegacy`.
   */
  private async startBundle (job: Job, resume = false): Promise<void> {
    const settings = this.effectiveSettings(job)
    const bins = this.getBin()
    const bundle = job.request.bundle
    if (!bundle) return

    if (settings.splitChapters) {
      await this.startBundleLegacy(job, resume)
      return
    }

    const tempDir = bundle.zip
      ? path.join(os.tmpdir(), 'yt-downloader', `bundle-${job.id}`)
      : null
    const workDir = tempDir ?? settings.outDir

    if (!this.prepareBundle(job, settings, workDir, initialSteps(job.request))) return
    if (tempDir) this.bundleDirs.set(job.id, tempDir)

    const total = Math.max(job.steps?.length ?? 1, 1)

    setStep(job, 'both', 'active')
    this.emitUpdate(true)

    try {
      // ---- 1) Ein Netzwerk-Download: Video + Audio, Untertitel, Thumbnail ----
      const main = await this.downloadBundlePart(job, settings, bins, workDir, {
        mode: 'both',
        label: partLabel('both'),
        range: RANGES.bundleDownload,
        partIndex: 1,
        partCount: total,
        subtitleLangs: bundleSubtitleLangs(settings.subtitleLangs),
        saveThumbnail: true,
        embedThumbnail: false,
        thumbnailFormat: bundle.thumbnailFormat,
        resume
      })
      if (main.result.paused || this.pausedIds.has(job.id)) throw new BundlePausedError()
      if (main.result.canceled || this.canceledIds.has(job.id)) throw new BundleCanceledError()

      const mainPath = main.result.filePath
      if (!mainPath || !fs.existsSync(mainPath)) {
        throw new BundlePartError(
          { key: 'error.downloadFailed', vars: { code: main.result.code, detail: '' } },
          main.result.errorLog
        )
      }

      setStep(job, 'both', 'done')
      setStep(job, 'subs', main.retriedWithoutSubs ? 'skipped' : 'done')
      setStep(
        job,
        'thumb',
        findSidecar(workDir, mainPath, [bundle.thumbnailFormat, 'jpg', 'png', 'webp'])
          ? 'done'
          : 'skipped'
      )

      // ---- 2) Videospur ableiten (Stream-Copy, keine Neukodierung) ----
      setStep(job, 'video', 'active')
      job.status = 'processing'
      job.progress = Math.max(job.progress, RANGES.bundleVideo.from)
      clearTelemetry(job)
      this.emitUpdate(true)

      let videoPath: string | undefined
      try {
        videoPath = await extractVideo({
          ffmpeg: bins.ffmpeg,
          ffprobe: bins.ffprobe,
          input: mainPath,
          outputDir: path.dirname(mainPath),
          stem: bundleStem(mainPath),
          wanted: job.request.videoContainer,
          keepSubtitles: settings.embedSubs,
          opts: this.ffmpegOptions(job, (percent) => {
            job.progress = mapRange(RANGES.bundleVideo, percent / 100)
            this.emitUpdate()
          })
        })
      } catch (err) {
        if (this.canceledIds.has(job.id)) throw new BundleCanceledError()
        // Ableitung unmöglich (z. B. fehlende Spur) → Videospur separat laden.
        console.warn('Videospur konnte nicht abgeleitet werden – lade sie separat:', err)
        const fallback = await this.downloadBundlePart(job, settings, bins, workDir, {
          mode: 'video',
          label: partLabel('video'),
          range: RANGES.bundleVideo,
          partIndex: 2,
          partCount: total,
          subtitleLangs: [],
          saveThumbnail: false,
          embedThumbnail: false,
          thumbnailFormat: bundle.thumbnailFormat,
          resume
        })
        if (fallback.result.paused || this.pausedIds.has(job.id)) throw new BundlePausedError()
        if (fallback.result.canceled || this.canceledIds.has(job.id)) throw new BundleCanceledError()
        videoPath = fallback.result.filePath
      }
      this.active.delete(job.id)
      setStep(job, 'video', videoPath ? 'done' : 'skipped')

      // ---- 3) Audiodatei ableiten ----
      setStep(job, 'audio', 'active')
      job.progress = Math.max(job.progress, RANGES.bundleAudio.from)
      this.emitUpdate(true)

      const wantCover =
        settings.embedThumbnail &&
        (job.request.audioFormat === 'mp3' || job.request.audioFormat === 'm4a')
      const cover = wantCover
        ? findSidecar(workDir, mainPath, [bundle.thumbnailFormat, 'jpg', 'png', 'webp'])
        : undefined

      let audioPath: string | undefined
      try {
        audioPath = await extractAudio({
          ffmpeg: bins.ffmpeg,
          ffprobe: bins.ffprobe,
          input: mainPath,
          outputDir: path.dirname(mainPath),
          stem: bundleStem(mainPath),
          format: job.request.audioFormat,
          bitrate: settings.audioBitrate,
          cover,
          opts: this.ffmpegOptions(job, (percent) => {
            job.progress = mapRange(RANGES.bundleAudio, percent / 100)
            this.emitUpdate()
          })
        })
      } catch (err) {
        if (this.canceledIds.has(job.id)) throw new BundleCanceledError()
        // Ableitung unmöglich → Audiodatei separat laden (altes Verhalten).
        console.warn('Audiodatei konnte nicht abgeleitet werden – lade sie separat:', err)
        const fallback = await this.downloadBundlePart(job, settings, bins, workDir, {
          mode: 'audio',
          label: partLabel('audio'),
          range: RANGES.bundleAudio,
          partIndex: 3,
          partCount: total,
          subtitleLangs: [],
          saveThumbnail: false,
          embedThumbnail: wantCover,
          thumbnailFormat: bundle.thumbnailFormat,
          resume
        })
        if (fallback.result.paused || this.pausedIds.has(job.id)) throw new BundlePausedError()
        if (fallback.result.canceled || this.canceledIds.has(job.id)) throw new BundleCanceledError()
        audioPath = fallback.result.filePath
      }
      this.active.delete(job.id)
      setStep(job, 'audio', audioPath ? 'done' : 'skipped')

      // ---- 4) ZIP (optional) ----
      if (bundle.zip && tempDir) {
        job.status = 'processing'
        job.progress = RANGES.bundleZip.from
        setStep(job, 'zip', 'active')
        this.emitUpdate(true)

        const collected = listFiles(tempDir)
        if (collected.length === 0) {
          throw new Error('Keine Dateien für das ZIP gefunden.')
        }
        const zipPath = uniqueZipPath(settings.outDir, job.request.title, job.request.videoId)
        const entries = collected.map((file) => ({
          path: file,
          name: path.relative(tempDir, file)
        }))
        await createZip(
          zipPath,
          entries,
          (progress) => {
            if (progress.bytesTotal > 0) {
              job.progress = mapRange(
                RANGES.bundleZip,
                progress.bytesDone / progress.bytesTotal
              )
              this.emitUpdate()
            }
          },
          () => this.canceledIds.has(job.id)
        )
        fs.rmSync(tempDir, { recursive: true, force: true })
        this.bundleDirs.delete(job.id)
        job.filePath = zipPath
        setStep(job, 'zip', 'done')
      } else {
        // „Im Ordner zeigen“ öffnet die Hauptdatei (Video + Audio).
        job.filePath = mainPath
      }

      job.status = 'done'
      job.progress = 100
      job.speed = undefined
      job.eta = undefined
      job.speedBps = undefined
      job.etaSeconds = undefined
      job.finishedAt = Date.now()
      notifyDone(job, this.getSettings())
      this.onFinished?.({ ...job, request: { ...job.request } })
    } catch (err) {
      this.failBundle(job, settings, err)
    } finally {
      this.canceledIds.delete(job.id)
      this.pausedIds.delete(job.id)
      this.active.delete(job.id)
      this.running.delete(job.id)
      this.writeLog(job)
      this.emitUpdate(true)
      this.pump()
    }
  }

  /**
   * Alter 3-Teile-Weg (Video, Audio, Video+Audio) – nur noch bei
   * `--split-chapters`, weil dort pro Kapitel eigene Ausgaben entstehen.
   */
  private async startBundleLegacy (job: Job, resume = false): Promise<void> {
    const settings = this.effectiveSettings(job)
    const bins = this.getBin()
    const bundle = job.request.bundle
    if (!bundle) return

    const tempDir = bundle.zip
      ? path.join(os.tmpdir(), 'yt-downloader', `bundle-${job.id}`)
      : null
    const workDir = tempDir ?? settings.outDir

    if (!this.prepareBundle(job, settings, workDir, legacyBundleSteps(job.request))) return
    if (tempDir) this.bundleDirs.set(job.id, tempDir)

    const total = BUNDLE_PARTS.length
    const files: string[] = []

    try {
      for (let index = 0; index < BUNDLE_PARTS.length; index += 1) {
        if (this.canceledIds.has(job.id)) throw new BundleCanceledError()
        const part = BUNDLE_PARTS[index]
        setStep(job, part, 'active')

        const outcome = await this.downloadBundlePart(job, settings, bins, workDir, {
          mode: part,
          label: partLabel(part),
          partIndex: index,
          partCount: total,
          subtitleLangs: part === 'video' ? bundleSubtitleLangs(settings.subtitleLangs) : [],
          saveThumbnail: part === 'video',
          thumbnailFormat: bundle.thumbnailFormat,
          resume,
          embedThumbnail:
            part === 'audio' &&
            settings.embedThumbnail &&
            (job.request.audioFormat === 'mp3' || job.request.audioFormat === 'm4a')
        })
        if (outcome.result.paused || this.pausedIds.has(job.id)) throw new BundlePausedError()
        if (outcome.result.canceled || this.canceledIds.has(job.id)) throw new BundleCanceledError()

        setStep(job, part, 'done')
        if (part === 'video') {
          setStep(job, 'subs', outcome.retriedWithoutSubs ? 'skipped' : 'done')
          setStep(
            job,
            'thumb',
            findSidecar(workDir, outcome.result.filePath ?? '', [
              bundle.thumbnailFormat,
              'jpg',
              'png',
              'webp'
            ])
              ? 'done'
              : 'skipped'
          )
        }
        if (outcome.result.filePath) files.push(outcome.result.filePath)
      }

      if (bundle.zip && tempDir) {
        job.status = 'processing'
        job.progress = RANGES.legacyBundleZip.from
        setStep(job, 'zip', 'active')
        this.emitUpdate(true)

        const collected = listFiles(tempDir)
        if (collected.length === 0) {
          throw new Error('Keine Dateien für das ZIP gefunden.')
        }
        const zipPath = uniqueZipPath(settings.outDir, job.request.title, job.request.videoId)
        const entries = collected.map((file) => ({
          path: file,
          name: path.relative(tempDir, file)
        }))
        await createZip(
          zipPath,
          entries,
          (progress) => {
            if (progress.bytesTotal > 0) {
              job.progress = mapRange(
                RANGES.legacyBundleZip,
                progress.bytesDone / progress.bytesTotal
              )
              this.emitUpdate()
            }
          },
          () => this.canceledIds.has(job.id)
        )
        fs.rmSync(tempDir, { recursive: true, force: true })
        this.bundleDirs.delete(job.id)
        job.filePath = zipPath
        setStep(job, 'zip', 'done')
      } else {
        job.filePath = files[0] ?? settings.outDir
      }

      job.status = 'done'
      job.progress = 100
      job.speed = undefined
      job.eta = undefined
      job.speedBps = undefined
      job.etaSeconds = undefined
      job.finishedAt = Date.now()
      notifyDone(job, this.getSettings())
      this.onFinished?.({ ...job, request: { ...job.request } })
    } catch (err) {
      this.failBundle(job, settings, err)
    } finally {
      this.canceledIds.delete(job.id)
      this.pausedIds.delete(job.id)
      this.active.delete(job.id)
      this.running.delete(job.id)
      this.writeLog(job)
      this.emitUpdate(true)
      this.pump()
    }
  }

  /** Zielordner anlegen und den Job in den Startzustand versetzen. */
  private prepareBundle (
    job: Job,
    settings: Settings,
    workDir: string,
    steps: JobStep[]
  ): boolean {
    try {
      fs.mkdirSync(workDir, { recursive: true })
    } catch {
      job.status = 'error'
      job.errorKey = 'error.folderCreate'
      job.errorVars = { path: workDir }
      job.error = translate(settings.language, 'error.folderCreate', { path: workDir })
      job.finishedAt = Date.now()
      this.emitUpdate(true)
      this.pump()
      return false
    }

    this.running.add(job.id)
    job.status = 'downloading'
    job.progress = 0
    job.error = undefined
    job.errorKey = undefined
    job.errorDetail = undefined
    job.errorVars = undefined
    job.filePath = undefined
    job.speed = undefined
    job.eta = undefined
    job.speedBps = undefined
    job.etaSeconds = undefined
    job.bytesDone = undefined
    job.bytesTotal = undefined
    job.bytesBase = undefined
    job.fragmentIndex = undefined
    job.fragmentCount = undefined
    job.startedAt = Date.now()
    job.finishedAt = undefined
    job.steps = steps
    return true
  }

  /** Optionen für einen lokalen FFmpeg-Schritt inklusive Abbruch und Fortschritt. */
  private ffmpegOptions (
    job: Job,
    onProgress?: (percent: number) => void
  ): FfmpegRunOptions {
    return {
      isCanceled: () => this.canceledIds.has(job.id),
      onStart: (proc) => this.active.set(job.id, { proc, canceled: false }),
      onProgress
    }
  }

  /** Fehlschlag eines Alles-Downloads in einen übersetzten Job-Fehler übersetzen. */
  private failBundle (job: Job, settings: Settings, err: unknown): void {
    job.speed = undefined
    job.eta = undefined
    job.speedBps = undefined
    job.etaSeconds = undefined
    job.finishedAt = Date.now()

    if (err instanceof BundlePausedError || this.pausedIds.has(job.id)) {
      // Pausiert: Temp-Ordner bleibt erhalten, damit der Fortsetzen-Lauf die
      // bereits geladenen Dateien weiterverwenden kann.
      job.status = 'paused'
      job.finishedAt = undefined
      this.pausedIds.delete(job.id)
      return
    }
    if (
      err instanceof BundleCanceledError ||
      err instanceof ZipCanceledError ||
      this.canceledIds.has(job.id)
    ) {
      job.status = 'canceled'
      this.cleanupBundleDir(job.id)
      return
    }
    if (err instanceof BundlePartError) {
      job.status = 'error'
      job.errorKey = err.mapped.key
      job.errorVars = err.mapped.vars
      job.error = translate(settings.language, err.mapped.key, err.mapped.vars)
      job.errorDetail = err.detail.slice(-4000)
      this.cleanupBundleDir(job.id)
      return
    }
    const detail = err instanceof Error ? err.message : String(err)
    job.status = 'error'
    job.errorKey = 'error.zipFailed'
    job.errorVars = { detail }
    job.error = translate(settings.language, 'error.zipFailed', { detail })
    job.errorDetail = detail
    this.cleanupBundleDir(job.id)
  }

  /**
   * Führt einen Teildownload eines Alles-Auftrags aus – inklusive
   * Untertitel-Retry und der Prüfung, ob überhaupt eine Nutzdatei entstand.
   */
  private async downloadBundlePart (
    job: Job,
    settings: Settings,
    bins: BinPaths,
    workDir: string,
    options: BundlePartOptions
  ): Promise<BundlePartOutcome> {
    const partSettings: Settings = {
      ...settings,
      filenameTemplate: withSuffix(settings.filenameTemplate, options.label),
      subtitleLangs: options.subtitleLangs
    }
    const partRequest: DownloadRequest = {
      ...job.request,
      mode: options.mode,
      saveThumbnail: options.saveThumbnail,
      thumbnailFormat: options.thumbnailFormat,
      embedThumbnail: options.embedThumbnail
    }

    const marker = markerPath(`${job.id}-${options.label}`)
    removeMarker(marker)
    const before = new Set(listFiles(workDir))
    const args = buildDownloadArgs(
      partRequest,
      workDir,
      bins,
      partSettings,
      marker,
      options.resume
    )

    let result = await this.runPart(
      job,
      args,
      options.partIndex,
      options.partCount,
      marker,
      options.range
    )
    let retriedWithoutSubs = false

    if (result.canceled || result.paused || this.canceledIds.has(job.id) || this.pausedIds.has(job.id)) {
      return { result, retriedWithoutSubs }
    }

    // Untertitel können z. B. mit HTTP 429 scheitern, bevor das Video geladen
    // wird – ein zweiter Lauf ohne Untertitel rettet den Download.
    if (result.code !== 0 && SUBTITLE_ERROR.test(result.errorLog)) {
      retriedWithoutSubs = true
      removeMarker(marker)
      const retryArgs = buildDownloadArgs(
        partRequest,
        workDir,
        bins,
        { ...partSettings, subtitleLangs: [] },
        marker,
        options.resume
      )
      result = await this.runPart(
        job,
        retryArgs,
        options.partIndex,
        options.partCount,
        marker,
        options.range
      )
      if (result.canceled || result.paused || this.canceledIds.has(job.id) || this.pausedIds.has(job.id)) {
        return { result, retriedWithoutSubs }
      }
    }

    if (!result.filePath || !fs.existsSync(result.filePath)) {
      // Marker/`--print` lieferten keinen Pfad (z. B. Nicht-ASCII-Probleme) –
      // dann die neu entstandene Nutzdatei suchen. Beim Fortsetzen liegt die
      // Datei schon vollstaendig vor: nur Dateien mit dem Teilsuffix (und
      // moeglichst der Video-ID) kommen in Frage - nie fremde Dateien im
      // Zielordner.
      const files = listFiles(workDir)
      const produced = files.filter((file) => !before.has(file) && isMediaFile(file))
      let existing: string[] = []
      if (options.resume) {
        const media = files.filter(isMediaFile)
        const labelled = media.filter((file) =>
          path.basename(file, path.extname(file)).includes(` - ${options.label}`)
        )
        const pool = labelled.length > 0 ? labelled : media
        const withId = job.request.videoId
          ? pool.filter((file) => path.basename(file).includes(`[${job.request.videoId}]`))
          : []
        existing = withId.length > 0 ? withId : pool
      }
      result = { ...result, filePath: produced[0] ?? existing[0] }
    }

    if (result.code !== 0 && !result.filePath) {
      throw new BundlePartError(
        mapError(result.errorLog, result.code, settings.cookiesBrowser),
        result.errorLog
      )
    }
    return { result, retriedWithoutSubs }
  }

  /**
   * Führt einen yt-dlp-Teillauf aus.
   *
   * `range` legt fest, wie sich der Fortschritt dieses Laufs auf die
   * Gesamtskala 0–100 verteilt; ohne `range` laufen die Teile anteilig
   * nacheinander (alter 3-Teile-Weg).
   */
  private runPart (
    job: Job,
    args: string[],
    partIndex: number,
    partCount: number,
    markerFile?: string,
    range?: StageRange
  ): Promise<PartResult> {
    return new Promise((resolve) => {
      const { ytDlp } = this.getBin()
      const proc = spawnTool(ytDlp, args)
      const activeDownload: ActiveDownload = { proc, canceled: false }
      this.active.set(job.id, activeDownload)
      job.status = 'downloading'

      // Jeder Teillauf ist ein eigener yt-dlp-Prozess mit eigenen Zählern –
      // sonst würde die Basis von Teil 1 den Fortschritt von Teil 2 verfälschen.
      clearTelemetry(job)

      let stdoutBuf = ''
      let stderrBuf = ''
      let errorLog = ''
      let filePath: string | undefined
      let settled = false

      const finish = (result: PartResult): void => {
        if (settled) return
        settled = true
        this.active.delete(job.id)
        if (markerFile) removeMarker(markerFile)
        resolve(result)
      }

      const handleLine = (line: string): boolean => {
        if (line.startsWith('DLPROG|')) {
          const fraction = this.readProgress(job, line)
          if (fraction !== null) {
            const value = range
              ? mapRange(range, fraction)
              : ((partIndex + fraction) / partCount) * RANGES.legacyBundle.to
            const ceiling = range ? range.to : RANGES.legacyBundle.to
            job.progress = Math.max(job.progress, Math.min(ceiling, value))
          }
          this.emitUpdate()
          return true
        }
        if (line.startsWith('PPPROG|')) {
          job.status = 'processing'
          job.speed = undefined
          job.eta = undefined
          job.speedBps = undefined
          job.etaSeconds = undefined
          this.emitUpdate()
          return true
        }
        if (line.startsWith('DLDONE|')) {
          filePath = line.slice('DLDONE|'.length).trim()
          return true
        }
        return false
      }

      proc.stdout?.setEncoding('utf8')
      proc.stdout?.on('data', (chunk: string) => {
        stdoutBuf += chunk
        const lines = stdoutBuf.split(/\r?\n/)
        stdoutBuf = lines.pop() ?? ''
        for (const line of lines) handleLine(line)
      })

      proc.stderr?.setEncoding('utf8')
      proc.stderr?.on('data', (chunk: string) => {
        stderrBuf += chunk
        const lines = stderrBuf.split(/\r?\n/)
        stderrBuf = lines.pop() ?? ''
        for (const line of lines) {
          if (handleLine(line)) continue
          if (line.trim()) {
            errorLog += line + '\n'
            if (errorLog.length > 40000) errorLog = errorLog.slice(-40000)
          }
        }
      })

      proc.on('error', (err) => {
        errorLog += err.message
        const marked = markerFile ? readMarker(markerFile) : undefined
        finish({
          code: -1,
          canceled: activeDownload.canceled,
          paused: activeDownload.paused,
          errorLog,
          filePath: marked ?? filePath
        })
      })

      proc.on('close', (code) => {
        const marked = markerFile ? readMarker(markerFile) : undefined
        finish({
          code: code ?? -1,
          canceled: activeDownload.canceled,
          paused: activeDownload.paused,
          errorLog,
          filePath: marked ?? filePath
        })
      })
    })
  }

  private framesTempDir (id: string): string {
    return path.join(os.tmpdir(), 'yt-downloader', `frames-${id}`)
  }

  private cleanupFramesDir (id: string): void {
    try {
      fs.rmSync(this.framesTempDir(id), { recursive: true, force: true })
    } catch {
      /* beim nächsten Start erneut versuchen */
    }
  }

  private cleanupBundleDir (id: string): void {
    const dir = this.bundleDirs.get(id)
    if (!dir) return
    this.bundleDirs.delete(id)
    try {
      fs.rmSync(dir, { recursive: true, force: true })
    } catch {
      /* beim nächsten Start erneut versuchen */
    }
  }

  /**
   * Liesst einen `DLPROG`-Datensatz in den Job (Bytes, Fragmente, Speed, ETA –
   * Speed und ETA geglättet) und liefert den Fortschrittsbruchteil.
   * `null` = Gesamtgröße (noch) unbekannt.
   */
  private readProgress (job: Job, line: string): number | null {
    const parts = line.split('|')
    const downloadedRaw = parts[1]
    const totalRaw = parts[2]
    const totalEstRaw = parts[3]
    const speedRaw = parts[4]
    const etaRaw = parts[5]
    const fragIndexRaw = parts[6]
    const fragCountRaw = parts[7]
    // Letztes Feld: Dateiname (kann `|` enthalten – der Rest gehört dazu).
    const filename = parts.length > 8 ? parts.slice(8).join('|') : (parts[8] ?? '')

    // Untertitel, Thumbnail und Info-JSON sind Nebenprodukte im Kilobyte-Bereich.
    // Würden sie als „fertige Spur“ zählen, stünde der Ring sofort auf 100 %,
    // bevor das eigentliche Video überhaupt geladen wird.
    if (filename && PROGRESS_SIDECAR_RE.test(filename)) return null

    const downloaded = Number(downloadedRaw) || 0
    const streamTotal = Number(totalRaw) || Number(totalEstRaw) || 0

    // Spurwechsel erkennen: yt-dlp lädt Video und Audio nacheinander und
    // startet den Zähler pro Spur neu. Die bereits fertige Spur addieren wir,
    // damit der Prozentwert global stimmt und nicht beim zweiten Lauf stehen
    // bleibt (oder zurückspringt).
    const base = job.bytesBase ?? 0
    const streamDone = (job.bytesDone ?? 0) - base
    const previousStreamTotal = (job.bytesTotal ?? 0) - base
    if (
      previousStreamTotal > 0 &&
      streamDone >= previousStreamTotal * 0.9 &&
      downloaded < streamDone * 0.5
    ) {
      job.bytesBase = base + previousStreamTotal
    }

    const accumulated = job.bytesBase ?? 0
    job.bytesDone = accumulated + downloaded
    job.bytesTotal = streamTotal > 0 ? accumulated + streamTotal : undefined

    const fragmentIndex = Number(fragIndexRaw)
    const fragmentCount = Number(fragCountRaw)
    job.fragmentIndex =
      Number.isFinite(fragmentIndex) && fragmentIndex > 0 ? fragmentIndex : undefined
    job.fragmentCount =
      Number.isFinite(fragmentCount) && fragmentCount > 0 ? fragmentCount : undefined

    const speed = Number(speedRaw)
    job.speedBps =
      Number.isFinite(speed) && speed > 0 ? smooth(job.speedBps, speed) : undefined
    job.speed = formatSpeed(job.speedBps ?? 0)

    const eta = Number(etaRaw)
    job.etaSeconds =
      Number.isFinite(eta) && eta > 0 ? smooth(job.etaSeconds, eta, 0.5) : undefined
    job.eta = formatEta(job.etaSeconds ?? 0)

    return streamTotal > 0 ? (job.bytesDone ?? 0) / (accumulated + streamTotal) : null
  }

  private handleProgressLine (job: Job, line: string): boolean {
    if (!line) return false
    if (line.startsWith('DLPROG|')) {
      const fraction = this.readProgress(job, line)
      if (fraction !== null) {
        job.progress = Math.max(job.progress, mapRange(RANGES.normalDownload, fraction))
      }
      if (job.status !== 'downloading') job.status = 'downloading'
      this.emitUpdate()
      return true
    }
    if (line.startsWith('PPPROG|')) {
      job.status = 'processing'
      job.speed = undefined
      job.eta = undefined
      job.speedBps = undefined
      job.etaSeconds = undefined
      setStep(job, 'download', 'done')
      setStep(job, 'process', 'active')
      job.progress = Math.max(job.progress, RANGES.normalProcess.from)
      this.emitUpdate()
      return true
    }
    if (line.startsWith('DLDONE|')) {
      job.filePath = line.slice('DLDONE|'.length).trim()
      // Nach `after_move` ist der Download samt Nachbearbeitung abgeschlossen.
      setStep(job, 'download', 'done')
      if (job.steps?.find((step) => step.id === 'process')?.status === 'active') {
        setStep(job, 'process', 'done')
      }
      job.progress = Math.max(job.progress, RANGES.normalProcess.to)
      this.emitUpdate(true)
      return true
    }
    return false
  }
}
