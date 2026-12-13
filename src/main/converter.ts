import { BrowserWindow, Notification, shell } from 'electron'
import { spawn, type ChildProcess } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import {
  CONVERT_TARGETS,
  type ConvertJob,
  type ConvertRequest,
  type ConvertTargetDef,
  type Settings
} from '../shared/types'
import { translate } from '../shared/i18n'
import { probeMedia } from './ffprobe'

interface ActiveConvert {
  proc: ChildProcess
  canceled: boolean
}

function killTree (pid: number): void {
  if (process.platform === 'win32') {
    spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true })
  } else {
    try { process.kill(pid, 'SIGKILL') } catch { /* ignore */ }
  }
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

function crfFor (quality: ConvertRequest['quality']): number {
  if (quality === 'high') return 18
  if (quality === 'small') return 28
  return 23
}

/** 2 = beste JPEG-Qualität, 31 = kleinste. */
function jpegQuality (quality: ConvertRequest['quality']): number {
  if (quality === 'high') return 2
  if (quality === 'small') return 8
  return 5
}

function webpQuality (quality: ConvertRequest['quality']): number {
  if (quality === 'high') return 92
  if (quality === 'small') return 70
  return 82
}

function safeSuffix (suffix: string): string {
  return suffix.replace(/[<>:"/\\|?*]/g, '').trim()
}

function outputDirectory (settings: Settings, inputPath: string): string {
  if (settings.convertOutDir === 'source') return path.dirname(inputPath)
  if (settings.convertOutDir === 'downloads') return settings.outDir
  return settings.convertOutDir || path.dirname(inputPath)
}

function resolveOutputPath (
  settings: Settings,
  inputPath: string,
  target: ConvertTargetDef,
  claimed: Iterable<string> = []
): string {
  const dir = outputDirectory(settings, inputPath)
  const parsed = path.parse(inputPath)
  const base = `${parsed.name}${safeSuffix(settings.convertSuffix)}`
  const taken = new Set([...claimed].map((p) => p.toLowerCase()))
  let candidate = path.join(dir, `${base}.${target.ext}`)

  const sameAsInput = (p: string): boolean => p.toLowerCase() === inputPath.toLowerCase()

  if (settings.convertOverwrite) {
    if (sameAsInput(candidate)) {
      candidate = path.join(dir, `${base} (konvertiert).${target.ext}`)
    }
    return candidate
  }

  let counter = 1
  while (fs.existsSync(candidate) || taken.has(candidate.toLowerCase()) || sameAsInput(candidate)) {
    candidate = path.join(dir, `${base} (${counter}).${target.ext}`)
    counter += 1
  }
  return candidate
}

function buildArgs (job: ConvertJob, outputPath: string): string[] {
  const crf = crfFor(job.quality)
  const args = ['-hide_banner', '-nostdin', '-y', '-i', job.inputPath]
  const def = CONVERT_TARGETS.find((target) => target.id === job.target)
  if (!def) throw new Error(`Unbekanntes Zielformat: ${job.target}`)

  const scale: string[] =
    job.maxHeight > 0 && !def.remux
      ? ['-vf', `scale=-2:min(ih\\,${job.maxHeight})`]
      : []

  if (def.kind === 'image') {
    // Ein Standbild extrahieren bzw. ein Bild umkodieren.
    // -ss gehört vor -i (input seeking), sonst wird es als Dateiname gelesen.
    if (!job.sourceIsImage && job.frameTime > 0) {
      args.splice(3, 0, '-ss', String(job.frameTime))
    }
    args.push('-map', '0:v:0', '-frames:v', '1', '-an')
    if (job.maxHeight > 0) args.push(...scale)
    if (def.id === 'jpg') {
      args.push('-c:v', 'mjpeg', '-q:v', String(jpegQuality(job.quality)), '-pix_fmt', 'yuvj420p')
    } else if (def.id === 'png') {
      args.push('-c:v', 'png', '-compression_level', '6')
    } else if (def.id === 'webp') {
      args.push('-c:v', 'libwebp', '-quality', String(webpQuality(job.quality)), '-compression_level', '4')
    } else if (def.id === 'bmp') {
      args.push('-c:v', 'bmp')
    }
    args.push('-update', '1')
  } else if (def.id === 'mkv') {
    args.push('-map', '0', '-c', 'copy')
  } else if (def.id === 'mp4' || def.id === 'mov') {
    args.push('-map', '0:v:0', '-map', '0:a?')
    args.push('-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-pix_fmt', 'yuv420p')
    args.push(...scale)
    args.push('-c:a', 'aac', '-b:a', `${job.audioBitrate}k`)
    args.push('-movflags', '+faststart')
  } else if (def.id === 'webm') {
    args.push('-map', '0:v:0', '-map', '0:a?')
    args.push('-c:v', 'libvpx-vp9', '-crf', String(crf), '-b:v', '0', '-row-mt', '1')
    args.push(...scale)
    args.push('-c:a', 'libopus', '-b:a', `${job.audioBitrate}k`)
  } else {
    args.push('-vn', '-map', '0:a:0')
    if (def.id === 'mp3') args.push('-c:a', 'libmp3lame', '-b:a', `${job.audioBitrate}k`)
    else if (def.id === 'm4a') args.push('-c:a', 'aac', '-b:a', `${job.audioBitrate}k`)
    else if (def.id === 'wav') args.push('-c:a', 'pcm_s16le')
    else if (def.id === 'flac') args.push('-c:a', 'flac')
    else if (def.id === 'ogg') args.push('-c:a', 'libopus', '-b:a', `${job.audioBitrate}k`)
  }

  if (!job.metadata) args.push('-map_metadata', '-1')
  args.push('-progress', 'pipe:1', '-nostats', outputPath)
  return args
}

function notifyConvertDone (job: ConvertJob, settings: Settings): void {
  if (!settings.notifyOnDone || !Notification.isSupported()) return
  const title = translate(settings.language, 'notify.convertTitle')
  const body = translate(settings.language, 'notify.convertBody', { title: job.inputName })
  const notification = new Notification({ title, body })
  notification.on('click', () => {
    const win = BrowserWindow.getAllWindows()[0]
    if (win) {
      if (win.isMinimized()) win.restore()
      win.show()
      win.focus()
    }
    if (job.outputPath) shell.showItemInFolder(job.outputPath)
  })
  notification.show()
}

export class ConvertManager extends EventEmitter {
  private jobs: ConvertJob[] = []
  private active = new Map<string, ActiveConvert>()
  private emitTimer: NodeJS.Timeout | null = null

  constructor (
    private readonly getSettings: () => Settings,
    private readonly getBin: () => { ffmpeg: string; ffprobe: string }
  ) {
    super()
  }

  list (): ConvertJob[] {
    return this.jobs.map((job) => ({ ...job }))
  }

  async add (req: ConvertRequest): Promise<ConvertJob> {
    const job: ConvertJob = {
      id: randomUUID(),
      inputPath: req.inputPath,
      inputName: path.basename(req.inputPath),
      duration: 0,
      target: req.target,
      quality: req.quality,
      maxHeight: req.maxHeight,
      audioBitrate: req.audioBitrate,
      metadata: req.metadata,
      frameTime: Math.max(0, Number(req.frameTime) || 0),
      status: 'queued',
      progress: 0,
      createdAt: Date.now()
    }

    const def = CONVERT_TARGETS.find((target) => target.id === req.target)
    if (!def) {
      job.status = 'error'
      job.errorKey = 'error.conv.unsupportedTarget'
      this.push(job)
      return { ...job }
    }

    let info
    try {
      info = await probeMedia(this.getBin().ffprobe, req.inputPath)
    } catch (err) {
      job.status = 'error'
      job.errorKey = 'error.conv.probeFailed'
      job.errorDetail = err instanceof Error ? err.message : String(err)
      this.push(job)
      return { ...job }
    }

    job.duration = info.duration
    job.sourceHeight = info.height
    job.sourceIsImage = info.isImage

    if (def.kind === 'video' && (!info.hasVideo || info.isImage)) {
      job.status = 'error'
      job.errorKey = 'error.conv.noVideo'
      this.push(job)
      return { ...job }
    }
    if (def.kind === 'audio' && !info.hasAudio) {
      job.status = 'error'
      job.errorKey = 'error.conv.noAudio'
      this.push(job)
      return { ...job }
    }
    if (def.kind === 'image' && !info.hasVideo) {
      job.status = 'error'
      job.errorKey = 'error.conv.noImage'
      this.push(job)
      return { ...job }
    }

    const settings = this.getSettings()
    try {
      fs.mkdirSync(outputDirectory(settings, req.inputPath), { recursive: true })
    } catch (err) {
      job.status = 'error'
      job.errorKey = 'error.conv.outputDir'
      job.errorDetail = err instanceof Error ? err.message : String(err)
      this.push(job)
      return { ...job }
    }

    job.outputPath = resolveOutputPath(
      settings,
      req.inputPath,
      def,
      this.jobs.flatMap((item) => (item.outputPath ? [item.outputPath] : []))
    )
    this.jobs.push(job)
    this.emitUpdate(true)
    this.pump()
    return { ...job }
  }

  cancel (id: string): void {
    const active = this.active.get(id)
    if (active) {
      active.canceled = true
      if (active.proc.pid) killTree(active.proc.pid)
      return
    }
    const job = this.jobs.find((item) => item.id === id)
    if (job && job.status === 'queued') {
      job.status = 'canceled'
      this.emitUpdate(true)
    }
  }

  retry (id: string): void {
    const job = this.jobs.find((item) => item.id === id)
    if (!job || (job.status !== 'error' && job.status !== 'canceled')) return
    job.status = 'queued'
    job.progress = 0
    job.error = undefined
    job.errorKey = undefined
    job.errorDetail = undefined
    job.errorVars = undefined
    job.speed = undefined
    job.eta = undefined
    job.outputSize = undefined
    this.emitUpdate(true)
    this.pump()
  }

  remove (id: string): void {
    const active = this.active.get(id)
    if (active) {
      active.canceled = true
      if (active.proc.pid) killTree(active.proc.pid)
    }
    this.jobs = this.jobs.filter((job) => job.id !== id)
    this.emitUpdate(true)
  }

  private push (job: ConvertJob): void {
    this.jobs.push(job)
    this.emitUpdate(true)
  }

  private emitUpdate (immediate = false): void {
    if (immediate) {
      if (this.emitTimer) {
        clearTimeout(this.emitTimer)
        this.emitTimer = null
      }
      this.emit('update', this.list())
      return
    }
    if (this.emitTimer) return
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null
      this.emit('update', this.list())
    }, 150)
  }

  private pump (): void {
    if (this.active.size >= 1) return
    const next = this.jobs.find((job) => job.status === 'queued')
    if (next) this.start(next)
  }

  private start (job: ConvertJob): void {
    const settings = this.getSettings()
    const { ffmpeg } = this.getBin()

    if (!job.outputPath) {
      job.status = 'error'
      job.errorKey = 'error.conv.outputMissing'
      this.emitUpdate(true)
      this.pump()
      return
    }

    let args: string[]
    try {
      args = buildArgs(job, job.outputPath)
    } catch (err) {
      job.status = 'error'
      job.errorKey = 'error.conv.startFailed'
      job.errorVars = { detail: err instanceof Error ? err.message : String(err) }
      this.emitUpdate(true)
      this.pump()
      return
    }

    job.status = 'downloading'
    job.progress = 0
    job.speed = undefined
    job.eta = undefined
    job.error = undefined
    job.errorKey = undefined
    job.errorDetail = undefined
    job.errorVars = undefined
    this.emitUpdate(true)

    const proc = spawn(ffmpeg, args, { windowsHide: true })
    const active: ActiveConvert = { proc, canceled: false }
    this.active.set(job.id, active)

    let stdoutBuf = ''
    let stderrBuf = ''
    let errorLog = ''

    proc.stdout?.setEncoding('utf8')
    proc.stdout?.on('data', (chunk: string) => {
      stdoutBuf += chunk
      const lines = stdoutBuf.split(/\r?\n/)
      stdoutBuf = lines.pop() ?? ''
      for (const line of lines) this.handleProgress(job, line)
    })

    proc.stderr?.setEncoding('utf8')
    proc.stderr?.on('data', (chunk: string) => {
      stderrBuf += chunk
      const lines = stderrBuf.split(/\r?\n/)
      stderrBuf = lines.pop() ?? ''
      for (const line of lines) {
        if (line.trim()) {
          errorLog += line + '\n'
          if (errorLog.length > 20000) errorLog = errorLog.slice(-20000)
        }
      }
    })

    proc.on('error', (err) => {
      this.active.delete(job.id)
      job.status = 'error'
      job.errorKey = 'error.conv.startFailed'
      job.errorVars = { detail: err.message }
      job.error = translate(settings.language, 'error.conv.startFailed', { detail: err.message })
      this.emitUpdate(true)
      this.pump()
    })

    proc.on('close', (code) => {
      this.active.delete(job.id)
      const outputPath = job.outputPath as string
      job.speed = undefined
      job.eta = undefined

      if (active.canceled) {
        job.status = 'canceled'
        this.removePartial(outputPath)
      } else if (code === 0) {
        try {
          const stat = fs.statSync(outputPath)
          job.outputSize = stat.size
          job.status = 'done'
          job.progress = 100
          notifyConvertDone(job, this.getSettings())
        } catch {
          job.status = 'error'
          job.errorKey = 'error.conv.outputMissing'
        }
      } else {
        const lastLine = errorLog
          .split(/\r?\n/)
          .map((line) => line.trim())
          .filter((line) => line.length > 0)
          .pop()
        job.status = 'error'
        job.errorKey = 'error.conv.failed'
        job.errorVars = { detail: lastLine ? `: ${lastLine}` : '' }
        job.error = translate(settings.language, 'error.conv.failed', job.errorVars)
        this.removePartial(outputPath)
      }

      this.emitUpdate(true)
      this.pump()
    })
  }

  private removePartial (outputPath: string): void {
    try {
      fs.rmSync(outputPath, { force: true })
    } catch {
      /* egal */
    }
  }

  private handleProgress (job: ConvertJob, line: string): void {
    const index = line.indexOf('=')
    if (index === -1) return
    const key = line.slice(0, index).trim()
    const value = line.slice(index + 1).trim()

    if (key === 'out_time_us' || key === 'out_time_ms') {
      const seconds = Number(value) / 1_000_000
      if (Number.isFinite(seconds) && seconds > 0 && job.duration > 0) {
        job.progress = Math.min(99, (seconds / job.duration) * 100)
        this.emitUpdate()
      }
      return
    }

    if (key === 'speed') {
      if (value && value !== 'N/A') {
        job.speed = value.replace(/x$/, '×')
        const factor = Number(value.replace('x', ''))
        if (Number.isFinite(factor) && factor > 0 && job.duration > 0) {
          const doneSeconds = (job.progress / 100) * job.duration
          job.eta = formatEta((job.duration - doneSeconds) / factor)
        }
      } else {
        job.speed = undefined
        job.eta = undefined
      }
      this.emitUpdate()
      return
    }

    if (key === 'progress' && value === 'end') {
      job.progress = 100
      this.emitUpdate(true)
    }
  }
}
