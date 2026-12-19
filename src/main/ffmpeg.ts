import type { ChildProcess } from 'node:child_process'
import fsp from 'node:fs/promises'
import path from 'node:path'
import type { AudioFormat, FrameFormat, VideoContainer } from '../shared/types'
import { spawnTool } from './proc'

/**
 * FFmpeg-/ffprobe-Helfer für die Desktop-App.
 *
 * „Alles herunterladen“ lädt nur noch **einmal** (Video + Audio) und erzeugt
 * die weiteren Dateien daraus – Stream-Copy für Video, Konvertierung für Audio.
 * Das spart die Hälfte der Netzlast, weil Video- und Audiospur nicht ein
 * zweites Mal geladen werden.
 */

export class FfmpegError extends Error {
  constructor (
    message: string,
    readonly detail: string
  ) {
    super(message)
    this.name = 'FfmpegError'
  }
}

export interface FfmpegRunOptions {
  /** Liefert true, sobald der Auftrag abgebrochen wurde. */
  isCanceled?: () => boolean
  /** Dauer der Datei in Sekunden – Basis für die Fortschrittsanzeige. */
  duration?: number
  /** Fortschritt in Prozent (0–100) – nur sinnvoll mit `duration`. */
  onProgress?: (percent: number) => void
  /** Meldet den laufenden Prozess, damit der Abbruch ihn beenden kann. */
  onStart?: (proc: ChildProcess) => void
}

export interface ProbeInfo {
  duration: number
  videoCodec?: string
  audioCodec?: string
  hasVideo: boolean
  hasAudio: boolean
}

/** Letzte Zeilen des Fehlerprotokolls – reichen für eine verständliche Meldung. */
function tail (text: string, lines = 12): string {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .slice(-lines)
    .join('\n')
}

/** `HH:MM:SS.micro` aus `out_time=` in Sekunden. */
function parseOutTime (value: string): number | null {
  const match = /^(\d+):(\d{2}):(\d{2})(?:\.(\d+))?$/.exec(value.trim())
  if (!match) return null
  const hours = Number(match[1])
  const minutes = Number(match[2])
  const seconds = Number(match[3])
  const fraction = match[4] ? Number(`0.${match[4]}`) : 0
  return hours * 3600 + minutes * 60 + seconds + fraction
}

/** Startet ffmpeg und wartet auf das Ende. */
export function runFfmpeg (
  ffmpeg: string,
  args: string[],
  opts: FfmpegRunOptions = {}
): Promise<void> {
  return new Promise((resolve, reject) => {
    if (opts.isCanceled?.()) {
      reject(new FfmpegError('Abgebrochen', ''))
      return
    }

    const proc = spawnTool(ffmpeg, args)
    opts.onStart?.(proc)

    let stderr = ''
    let stdoutBuf = ''
    let settled = false

    const done = (error?: Error): void => {
      if (settled) return
      settled = true
      if (error) reject(error)
      else resolve()
    }

    proc.stdout?.setEncoding('utf8')
    proc.stdout?.on('data', (chunk: string) => {
      stdoutBuf += chunk
      const lines = stdoutBuf.split(/\r?\n/)
      stdoutBuf = lines.pop() ?? ''
      if (!opts.onProgress || !opts.duration || opts.duration <= 0) return
      for (const line of lines) {
        if (!line.startsWith('out_time=')) continue
        const seconds = parseOutTime(line.slice('out_time='.length))
        if (seconds === null) continue
        opts.onProgress(Math.min(99.5, (seconds / opts.duration) * 100))
      }
    })

    proc.stderr?.setEncoding('utf8')
    proc.stderr?.on('data', (chunk: string) => {
      stderr += chunk
      if (stderr.length > 60000) stderr = stderr.slice(-60000)
    })

    proc.on('error', (err) => {
      done(new FfmpegError(err.message, err.message))
    })

    proc.on('close', (code) => {
      if (opts.isCanceled?.()) {
        done(new FfmpegError('Abgebrochen', ''))
        return
      }
      if (code === 0) {
        done()
        return
      }
      done(new FfmpegError(`FFmpeg beendet mit Code ${code}`, tail(stderr)))
    })
  })
}

/** Fragt Codec und Dauer einer Datei ab. */
export async function probeMedia (ffprobe: string, file: string): Promise<ProbeInfo | null> {
  const args = [
    '-v', 'error',
    '-print_format', 'json',
    '-show_format',
    '-show_streams',
    file
  ]

  return new Promise((resolve) => {
    const proc = spawnTool(ffprobe, args)
    let stdout = ''
    let stderr = ''
    let settled = false

    const finish = (value: ProbeInfo | null): void => {
      if (settled) return
      settled = true
      resolve(value)
    }

    proc.stdout?.setEncoding('utf8')
    proc.stdout?.on('data', (chunk: string) => { stdout += chunk })
    proc.stderr?.setEncoding('utf8')
    proc.stderr?.on('data', (chunk: string) => { stderr += chunk })

    proc.on('error', () => finish(null))
    proc.on('close', (code) => {
      if (code !== 0) {
        finish(null)
        return
      }
      try {
        const parsed = JSON.parse(stdout) as {
          format?: { duration?: string }
          streams?: Array<{ codec_type?: string; codec_name?: string }>
        }
        const streams = parsed.streams ?? []
        const video = streams.find((stream) => stream.codec_type === 'video')
        const audio = streams.find((stream) => stream.codec_type === 'audio')
        const duration = Number(parsed.format?.duration)
        finish({
          duration: Number.isFinite(duration) && duration > 0 ? duration : 0,
          videoCodec: video?.codec_name,
          audioCodec: audio?.codec_name,
          hasVideo: Boolean(video),
          hasAudio: Boolean(audio)
        })
      } catch {
        finish(null)
      }
    })
  })
}

/**
 * Passt den gewünschten Video-Container an den tatsächlich geladenen Codec an.
 *
 * Ein H.264-Stream gehört nicht nach WebM – statt neu zu kodieren (teuer und
 * qualitätsmindernd) wird dann Matroska verwendet, das praktisch jeden Codec
 * aufnimmt. `undefined` = Codec unbekannt → Wunsch-Container bleibt.
 */
export function videoContainerFor (codec: string | undefined, wanted: VideoContainer): VideoContainer | 'mkv' {
  if (!codec) return wanted
  if (wanted === 'mp4') return wanted
  const lower = codec.toLowerCase()
  const webmSafe = ['vp8', 'vp9', 'av1', 'vorbis', 'opus']
  if (webmSafe.some((safe) => lower.startsWith(safe))) return wanted
  return 'mkv'
}

export interface ExtractVideoOptions {
  ffmpeg: string
  ffprobe: string
  input: string
  /** Zielordner – die Datei heißt `<stamm> - Video.<ext>`. */
  outputDir: string
  stem: string
  /** Gewünschter Container; bei inkompatiblen Codecs wird MKV verwendet. */
  wanted: VideoContainer
  /** Untertitel/Attachments nur mitnehmen, wenn der Container sie verträgt. */
  keepSubtitles: boolean
  opts?: FfmpegRunOptions
}

/**
 * Leitet die Videospur per Stream-Copy ab – ohne Neukodierung.
 *
 * Liefert den tatsächlich geschriebenen Pfad zurück, weil der Container je
 * nach Codec vom Wunsch abweichen kann (z. B. H.264 → kein WebM).
 */
export async function extractVideo (options: ExtractVideoOptions): Promise<string> {
  const probe = await probeMedia(options.ffprobe, options.input)
  if (probe && !probe.hasVideo) {
    throw new FfmpegError('Keine Videospur gefunden', options.input)
  }
  const container = videoContainerFor(probe?.videoCodec, options.wanted)
  // Untertitel/Attachments nur kopieren, wenn Quelle und Ziel denselben
  // Container haben – sonst passt der Codec möglicherweise nicht hinein.
  const keepSubs = options.keepSubtitles && (probe === null || container === options.wanted)

  const output = path.join(options.outputDir, `${options.stem} - Video.${container}`)
  const args = ['-y', '-i', options.input, '-map', '0:v:0']
  if (keepSubs) {
    args.push('-map', '0:s?')
    if (container === 'mkv') args.push('-map', '0:t?')
  }
  args.push('-c', 'copy', '-map_metadata', '0', '-map_chapters', '0')
  if (container === 'mp4') args.push('-movflags', '+faststart')
  args.push(output)

  await runFfmpeg(options.ffmpeg, args, options.opts)
  return output
}

export interface ExtractAudioOptions {
  ffmpeg: string
  ffprobe: string
  input: string
  /** Zielordner – die Datei heißt `<stamm> - Audio.<ext>`. */
  outputDir: string
  stem: string
  format: AudioFormat
  /** kbit/s für mp3/m4a. */
  bitrate: number
  /** Cover-Datei, die eingebettet werden soll (optional). */
  cover?: string
  opts?: FfmpegRunOptions
}

/** Erzeugt die Audiodatei aus dem bereits geladenen Video. */
export async function extractAudio (options: ExtractAudioOptions): Promise<string> {
  const probe = await probeMedia(options.ffprobe, options.input)
  if (probe && !probe.hasAudio) {
    throw new FfmpegError('Keine Audiospur gefunden', options.input)
  }

  const output = path.join(options.outputDir, `${options.stem} - Audio.${options.format}`)
  const args = ['-y', '-i', options.input]
  if (options.cover) args.push('-i', options.cover)

  args.push('-map', '0:a:0')
  args.push('-map_metadata', '0', '-map_chapters', '-1')

  switch (options.format) {
    case 'mp3':
      args.push('-c:a', 'libmp3lame', '-b:a', `${options.bitrate}k`, '-id3v2_version', '3')
      break
    case 'm4a':
      args.push('-c:a', 'aac', '-b:a', `${options.bitrate}k`, '-movflags', '+faststart')
      break
    case 'wav':
      args.push('-c:a', 'pcm_s16le')
      break
    case 'flac':
      args.push('-c:a', 'flac')
      break
  }

  if (options.cover) {
    // Cover als eingebettetes Bild (APIC bzw. covr-Atom).
    // Bewusst kein `-frames:v 1`: damit beendet ffmpeg den **gesamten** Lauf
    // nach dem ersten Bild und die Audiospur wird auf einen Frame gekürzt.
    args.push(
      '-map', '1:v:0',
      '-c:v', 'png',
      '-disposition:v:0', 'attached_pic'
    )
  }

  args.push(output)

  await runFfmpeg(options.ffmpeg, args, {
    ...options.opts,
    duration: options.opts?.duration ?? probe?.duration
  })
  return output
}

export interface ExtractFramesOptions {
  ffmpeg: string
  ffprobe: string
  input: string
  /** Zielordner für die Frame-Serie (wird angelegt). */
  outputDir: string
  format: FrameFormat
  /** Dateinamen-Vorlage aus `frameSequencePattern` (z. B. `%08d.jpg`). */
  pattern: string
  opts?: FfmpegRunOptions
}

/**
 * Extrahiert **alle** Frames des Videos im Original-Framerate.
 *
 * Es wird nur die Videospur gelesen; Audio, Untertitel und Datenströme werden
 * verworfen. Da jedes Frame einzeln kodiert wird, kann das sehr lange dauern
 * und viel Speicherplatz belegen.
 */
export async function extractFrames (options: ExtractFramesOptions): Promise<string[]> {
  const probe = await probeMedia(options.ffprobe, options.input)
  if (probe && !probe.hasVideo) {
    throw new FfmpegError('Keine Videospur gefunden', options.input)
  }

  await fsp.mkdir(options.outputDir, { recursive: true })

  const ext = options.format === 'png' ? 'png' : 'jpg'
  const output = path.join(options.outputDir, options.pattern)
  const args = [
    '-y',
    '-i', options.input,
    '-map', '0:v:0',
    '-an', '-sn', '-dn',
    '-fps_mode', 'passthrough',
    '-start_number', '1'
  ]
  if (ext === 'jpg') args.push('-c:v', 'mjpeg', '-q:v', '2')
  else args.push('-c:v', 'png')
  args.push('-progress', 'pipe:1', '-nostats', output)

  await runFfmpeg(options.ffmpeg, args, {
    ...options.opts,
    duration: options.opts?.duration ?? probe?.duration
  })

  const files = (await fsp.readdir(options.outputDir))
    .filter((name) => name.toLowerCase().endsWith(`.${ext}`))
    .sort((a, b) => a.localeCompare(b))
  if (files.length === 0) {
    throw new FfmpegError('Keine Frames extrahiert', options.input)
  }
  return files.map((name) => path.join(options.outputDir, name))
}
