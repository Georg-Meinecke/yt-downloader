import { BrowserWindow, Notification, shell } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import type {
  BundlePartId,
  DownloadRequest,
  Job,
  Settings
} from '../shared/types'
import { translate } from '../shared/i18n'
import { buildDownloadArgs, mapError, type MappedError } from './ytdlp'
import { createZip, ZipCanceledError } from './zip'

interface ActiveDownload {
  proc: ChildProcess
  canceled: boolean
}

interface PartResult {
  code: number
  canceled: boolean
  errorLog: string
  filePath?: string
}

class BundleCanceledError extends Error {}

class BundlePartError extends Error {
  constructor (
    readonly mapped: MappedError,
    readonly detail: string
  ) {
    super(mapped.key)
    this.name = 'BundlePartError'
  }
}

function killTree (pid: number): void {
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true })
  } else {
    try { process.kill(pid, 'SIGKILL') } catch { /* ignore */ }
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
  private bundleDirs = new Map<string, string>()
  /** Jobs, die nach einem Untertitel-Fehler schon einmal ohne Untertitel liefen. */
  private subtitleRetried = new Set<string>()
  private emitTimer: NodeJS.Timeout | null = null

  constructor (
    private readonly getSettings: () => Settings,
    private readonly getBin: () => { ytDlp: string; binDir: string },
    private readonly onFinished?: (job: Job) => void
  ) {
    super()
  }

  list (): Job[] {
    return this.snapshot()
  }

  add (req: DownloadRequest): Job {
    const job: Job = {
      id: randomUUID(),
      request: req,
      status: 'queued',
      progress: 0,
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

    if (job.request.bundle || job.request.zip) {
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

  retry (id: string): void {
    const job = this.jobs.find((j) => j.id === id)
    if (!job || (job.status !== 'error' && job.status !== 'canceled')) return
    this.canceledIds.delete(id)
    this.subtitleRetried.delete(id)
    this.cleanupBundleDir(id)
    job.status = 'queued'
    job.progress = 0
    job.error = undefined
    job.errorKey = undefined
    job.errorDetail = undefined
    job.errorVars = undefined
    job.filePath = undefined
    job.speed = undefined
    job.eta = undefined
    job.finishedAt = undefined
    job.bundleStage = undefined
    this.emitUpdate(true)
    this.pump()
  }

  remove (id: string): void {
    const activeDownload = this.active.get(id)
    if (activeDownload) {
      activeDownload.canceled = true
      if (activeDownload.proc.pid) killTree(activeDownload.proc.pid)
    }
    this.canceledIds.add(id)
    this.subtitleRetried.delete(id)
    this.jobs = this.jobs.filter((j) => j.id !== id)
    this.cleanupBundleDir(id)
    this.emitUpdate(true)
  }

  private snapshot (): Job[] {
    return this.jobs.map((job) => ({
      ...job,
      request: { ...job.request },
      bundleStage: job.bundleStage ? { ...job.bundleStage } : undefined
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
    const max = Math.max(1, Math.min(3, this.getSettings().maxParallel || 1))
    while (this.running.size < max) {
      const next = this.jobs.find((job) => job.status === 'queued')
      if (!next) break
      this.start(next)
    }
  }

  private start (job: Job): void {
    if (job.request.bundle) {
      void this.startBundle(job)
      return
    }

    const settings = this.getSettings()
    const { ytDlp, binDir } = this.getBin()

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
    job.speed = undefined
    job.eta = undefined
    job.finishedAt = undefined

    const markerFile = markerPath(job.id)
    removeMarker(markerFile)

    let args: string[]
    try {
      // Nach einem Untertitel-Fehler läuft der Job nur noch ohne Untertitel.
      const argsSettings = this.subtitleRetried.has(job.id)
        ? { ...settings, subtitles: 'none' as const }
        : settings
      args = buildDownloadArgs(job.request, settings.outDir, binDir, argsSettings, markerFile)
    } catch (err) {
      job.status = 'error'
      job.error = err instanceof Error ? err.message : 'Unbekannter Fehler'
      job.finishedAt = Date.now()
      this.emitUpdate(true)
      this.pump()
      return
    }

    this.running.add(job.id)
    const proc = spawn(ytDlp, args, { windowsHide: true })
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
      for (const line of lines) this.handleProgressLine(job, line)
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
          if (errorLog.length > 40000) errorLog = errorLog.slice(-40000)
        }
      }
    })

    const finish = (): void => {
      this.active.delete(job.id)
      this.running.delete(job.id)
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

      if (code === 0) {
        this.subtitleRetried.delete(job.id)
        if (job.request.zip && job.filePath) {
          // Alle Dateien dieses Auftrags in eine ZIP packen.
          job.status = 'processing'
          job.bundleStage = { partIndex: 1, partCount: 1, part: 'zip' }
          this.emitUpdate(true)
          void this.packJobFiles(job, settings).finally(() => {
            if (!job.request.bundle) this.canceledIds.delete(job.id)
            finish()
          })
          return
        }
        job.status = 'done'
        job.progress = 100
        if (!job.request.bundle) this.canceledIds.delete(job.id)
        notifyDone(job, this.getSettings())
        this.onFinished?.({ ...job, request: { ...job.request } })
        finish()
        return
      }

      const mapped = mapError(errorLog, code ?? -1, settings.cookiesBrowser)

      // Untertitel können z. B. mit HTTP 429 scheitern, bevor das Video
      // geladen wird – ein zweiter Lauf ohne Untertitel rettet den Download.
      if (
        SUBTITLE_ERROR.test(errorLog) &&
        !this.subtitleRetried.has(job.id) &&
        settings.subtitles !== 'none'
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
   * Packt alle Dateien eines abgeschlossenen Auftrags (Video, Untertitel,
   * Thumbnail, …) in eine ZIP und entfernt die Einzeldateien.
   */
  private async packJobFiles (job: Job, settings: Settings): Promise<void> {
    const filePath = job.filePath
    const finishJob = (status: 'done' | 'canceled' | 'error'): void => {
      job.status = status
      job.bundleStage = undefined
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
      job.progress = 0
      await createZip(
        zipPath,
        entries,
        (progress) => {
          job.progress =
            progress.bytesTotal > 0
              ? Math.min(99.5, (progress.bytesDone / progress.bytesTotal) * 100)
              : 0
          this.emitUpdate()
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

  private async startBundle (job: Job): Promise<void> {
    const settings = this.getSettings()
    const { ytDlp, binDir } = this.getBin()
    const bundle = job.request.bundle
    if (!bundle) return

    const tempDir = bundle.zip
      ? path.join(os.tmpdir(), 'yt-downloader', `bundle-${job.id}`)
      : null
    const workDir = tempDir ?? settings.outDir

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
      return
    }

    if (tempDir) this.bundleDirs.set(job.id, tempDir)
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
    job.finishedAt = undefined
    job.bundleStage = { partIndex: 0, partCount: BUNDLE_PARTS.length, part: 'video' }

    const files: string[] = []

    try {
      for (let index = 0; index < BUNDLE_PARTS.length; index += 1) {
        if (this.canceledIds.has(job.id)) throw new BundleCanceledError()
        const part = BUNDLE_PARTS[index]
        job.bundleStage = {
          partIndex: index + 1,
          partCount: BUNDLE_PARTS.length,
          part
        }

        const partSettings: Settings = {
          ...settings,
          filenameTemplate: withSuffix(settings.filenameTemplate, partLabel(part)),
          subtitles: part === 'video' ? 'both' : 'none'
        }
        const partRequest: DownloadRequest = {
          ...job.request,
          mode: part,
          saveThumbnail: part === 'video',
          thumbnailFormat: bundle.thumbnailFormat,
          embedThumbnail:
            part === 'audio' &&
            settings.embedThumbnail &&
            (job.request.audioFormat === 'mp3' || job.request.audioFormat === 'm4a')
        }

        const partMarker = markerPath(`${job.id}-${index}`)
        removeMarker(partMarker)
        const args = buildDownloadArgs(partRequest, workDir, binDir, partSettings, partMarker)
        const before = new Set(listFiles(workDir))
        let result = await this.runPart(job, args, index, BUNDLE_PARTS.length, partMarker)
        if (result.canceled || this.canceledIds.has(job.id)) throw new BundleCanceledError()

        // Untertitel können z. B. mit HTTP 429 scheitern – yt-dlp bricht dann
        // ab, bevor das Video geladen wird. Ein zweiter Lauf ohne Untertitel
        // rettet den Download.
        if (result.code !== 0 && SUBTITLE_ERROR.test(result.errorLog)) {
          removeMarker(partMarker)
          const retryArgs = buildDownloadArgs(
            partRequest,
            workDir,
            binDir,
            { ...partSettings, subtitles: 'none' },
            partMarker
          )
          result = await this.runPart(job, retryArgs, index, BUNDLE_PARTS.length, partMarker)
          if (result.canceled || this.canceledIds.has(job.id)) throw new BundleCanceledError()
        }

        if (result.code !== 0) {
          // Falls doch noch eine Nutzdatei entstanden ist, fortfahren.
          const produced = listFiles(workDir).filter(
            (file) =>
              !before.has(file) &&
              !/\.(srt|vtt|ttml|ass|lrc|jwplayer|json3)$/i.test(file)
          )
          if (produced.length === 0) {
            throw new BundlePartError(
              mapError(result.errorLog, result.code, settings.cookiesBrowser),
              result.errorLog
            )
          }
        }
        if (result.filePath) files.push(result.filePath)
      }

      if (bundle.zip && tempDir) {
        job.status = 'processing'
        job.progress = 0
        job.bundleStage = {
          partIndex: BUNDLE_PARTS.length,
          partCount: BUNDLE_PARTS.length,
          part: 'zip'
        }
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
            job.progress =
              progress.bytesTotal > 0
                ? Math.min(99.5, (progress.bytesDone / progress.bytesTotal) * 100)
                : 0
            this.emitUpdate()
          },
          () => this.canceledIds.has(job.id)
        )
        fs.rmSync(tempDir, { recursive: true, force: true })
        this.bundleDirs.delete(job.id)
        job.filePath = zipPath
      } else {
        job.filePath = files[0] ?? settings.outDir
      }

      job.status = 'done'
      job.progress = 100
      job.speed = undefined
      job.eta = undefined
      job.bundleStage = undefined
      job.finishedAt = Date.now()
      notifyDone(job, this.getSettings())
      this.onFinished?.({ ...job, request: { ...job.request } })
    } catch (err) {
      job.speed = undefined
      job.eta = undefined
      job.finishedAt = Date.now()

      if (
        err instanceof BundleCanceledError ||
        err instanceof ZipCanceledError ||
        this.canceledIds.has(job.id)
      ) {
        job.status = 'canceled'
        this.cleanupBundleDir(job.id)
      } else if (err instanceof BundlePartError) {
        job.status = 'error'
        job.errorKey = err.mapped.key
        job.errorVars = err.mapped.vars
        job.error = translate(settings.language, err.mapped.key, err.mapped.vars)
        job.errorDetail = err.detail.slice(-4000)
        this.cleanupBundleDir(job.id)
      } else {
        const detail = err instanceof Error ? err.message : String(err)
        job.status = 'error'
        job.errorKey = 'error.zipFailed'
        job.errorVars = { detail }
        job.error = translate(settings.language, 'error.zipFailed', { detail })
        job.errorDetail = detail
        this.cleanupBundleDir(job.id)
      }
    } finally {
      this.canceledIds.delete(job.id)
      this.active.delete(job.id)
      this.running.delete(job.id)
      this.emitUpdate(true)
      this.pump()
    }
  }

  private runPart (
    job: Job,
    args: string[],
    partIndex: number,
    partCount: number,
    markerFile?: string
  ): Promise<PartResult> {
    return new Promise((resolve) => {
      const { ytDlp } = this.getBin()
      const proc = spawn(ytDlp, args, { windowsHide: true })
      const activeDownload: ActiveDownload = { proc, canceled: false }
      this.active.set(job.id, activeDownload)
      job.status = 'downloading'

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
          const [, downloadedRaw, totalRaw, totalEstRaw, speedRaw, etaRaw] = line.split('|')
          const downloaded = Number(downloadedRaw) || 0
          const total = Number(totalRaw) || Number(totalEstRaw) || 0
          if (total > 0) {
            const fraction = Math.min(0.995, downloaded / total)
            job.progress = Math.max(
              job.progress,
              ((partIndex + fraction) / partCount) * 100
            )
          }
          job.speed = formatSpeed(Number(speedRaw))
          job.eta = formatEta(Number(etaRaw))
          this.emitUpdate()
          return true
        }
        if (line.startsWith('PPPROG|')) {
          job.status = 'processing'
          job.speed = undefined
          job.eta = undefined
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
        finish({ code: -1, canceled: activeDownload.canceled, errorLog, filePath: marked ?? filePath })
      })

      proc.on('close', (code) => {
        const marked = markerFile ? readMarker(markerFile) : undefined
        finish({
          code: code ?? -1,
          canceled: activeDownload.canceled,
          errorLog,
          filePath: marked ?? filePath
        })
      })
    })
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

  private handleProgressLine (job: Job, line: string): boolean {
    if (!line) return false
    if (line.startsWith('DLPROG|')) {
      const [, downloadedRaw, totalRaw, totalEstRaw, speedRaw, etaRaw] = line.split('|')
      const downloaded = Number(downloadedRaw) || 0
      const total = Number(totalRaw) || Number(totalEstRaw) || 0
      if (total > 0) {
        job.progress = Math.min(99.5, (downloaded / total) * 100)
      }
      job.speed = formatSpeed(Number(speedRaw))
      job.eta = formatEta(Number(etaRaw))
      if (job.status !== 'downloading') job.status = 'downloading'
      this.emitUpdate()
      return true
    }
    if (line.startsWith('PPPROG|')) {
      job.status = 'processing'
      job.speed = undefined
      job.eta = undefined
      this.emitUpdate()
      return true
    }
    if (line.startsWith('DLDONE|')) {
      job.filePath = line.slice('DLDONE|'.length).trim()
      job.progress = 100
      this.emitUpdate(true)
      return true
    }
    return false
  }
}
