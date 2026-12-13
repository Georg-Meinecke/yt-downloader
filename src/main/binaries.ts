import { app } from 'electron'
import { createWriteStream } from 'node:fs'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { BinInfo, BinPaths, RepairProgress, RepairResult } from '../shared/types'
import { fetchWithTimeout } from './http'
import {
  ensureExecutable,
  MIN_SIZE_MB,
  toolBundles,
  toolFile,
  type ToolId
} from './platform'
import { extractZipMember } from './unzip'

const MB = 1024 * 1024

function isWritable (dir: string): boolean {
  try {
    fs.accessSync(dir, fs.constants.W_OK)
    return true
  } catch {
    return false
  }
}

function findIn (dirs: string[], name: string): string | null {
  for (const dir of dirs) {
    const candidate = path.join(dir, name)
    if (fs.existsSync(candidate)) return candidate
  }
  return null
}

function describe (resourceDir: string, userDir: string): BinInfo {
  const ytDlpPath = findIn([userDir, resourceDir], toolFile('yt-dlp'))
  const ffmpegPath = findIn([resourceDir, userDir], toolFile('ffmpeg'))
  const ffprobePath = findIn([resourceDir, userDir], toolFile('ffprobe'))
  const denoPath = findIn([resourceDir, userDir], toolFile('deno'))

  for (const file of [ytDlpPath, ffmpegPath, ffprobePath, denoPath]) {
    if (file) ensureExecutable(file)
  }

  const missing: string[] = []
  if (!ytDlpPath) missing.push(toolFile('yt-dlp'))
  if (!ffmpegPath) missing.push(toolFile('ffmpeg'))
  if (!ffprobePath) missing.push(toolFile('ffprobe'))

  let version: string | null = null
  if (ytDlpPath) {
    try {
      version = execFileSync(ytDlpPath, ['--version'], {
        windowsHide: true,
        timeout: 15000,
        encoding: 'utf8'
      }).trim()
    } catch {
      version = null
    }
  }

  return {
    ok: missing.length === 0,
    binDir: ffmpegPath ? path.dirname(ffmpegPath) : resourceDir,
    ytDlpPath: ytDlpPath ?? '',
    ytDlpVersion: version,
    ffmpeg: Boolean(ffmpegPath),
    deno: Boolean(denoPath),
    missing,
    ffmpegPath: ffmpegPath ?? undefined,
    ffprobePath: ffprobePath ?? undefined,
    denoPath: denoPath ?? undefined
  }
}

/**
 * Im Entwicklungsmodus liegen die Binaries im Repo.
 * In der fertigen App werden sie mitgeliefert; yt-dlp wird in den beschreibbaren
 * userData-Ordner kopiert (für `yt-dlp -U`), ffmpeg/ffprobe/deno bleiben in den
 * Ressourcen, solange sie dort beschreibbar sind.
 */
export function resolveBinaries (): BinInfo {
  if (!app.isPackaged) {
    const binDir = path.join(app.getAppPath(), 'bin')
    fs.mkdirSync(binDir, { recursive: true })
    return describe(binDir, binDir)
  }

  const resourceBin = path.join(process.resourcesPath, 'bin')
  const userBin = path.join(app.getPath('userData'), 'bin')
  fs.mkdirSync(userBin, { recursive: true })

  const ytDlpTarget = path.join(userBin, toolFile('yt-dlp'))
  if (!fs.existsSync(ytDlpTarget)) {
    const source = path.join(resourceBin, toolFile('yt-dlp'))
    if (fs.existsSync(source)) {
      try {
        fs.copyFileSync(source, ytDlpTarget)
        ensureExecutable(ytDlpTarget)
      } catch (err) {
        console.error('yt-dlp konnte nicht kopiert werden:', err)
      }
    }
  }

  return describe(resourceBin, userBin)
}

export function binaryPaths (info: BinInfo): BinPaths {
  return {
    ytDlp: info.ytDlpPath,
    binDir: info.binDir,
    ffmpeg: info.ffmpegPath ?? path.join(info.binDir, toolFile('ffmpeg')),
    ffprobe: info.ffprobePath ?? path.join(info.binDir, toolFile('ffprobe')),
    deno: info.denoPath ?? path.join(info.binDir, toolFile('deno'))
  }
}

async function downloadFile (
  url: string,
  dest: string,
  onPercent?: (percent: number) => void
): Promise<void> {
  let response: Response
  try {
    response = await fetchWithTimeout(url, { redirect: 'follow' }, 10 * 60 * 1000)
  } catch (err) {
    const cause = err instanceof Error && err.cause instanceof Error ? err.cause.message : ''
    const message = err instanceof Error ? err.message : String(err)
    throw new Error(`Verbindung fehlgeschlagen: ${message}${cause ? ` (${cause})` : ''}`)
  }
  if (!response.ok || !response.body) {
    throw new Error(`HTTP ${response.status} bei ${url}`)
  }

  const total = Number(response.headers.get('content-length') ?? 0)
  let received = 0
  let lastEmit = 0

  const body = Readable.fromWeb(response.body as never)
  body.on('data', (chunk: Buffer) => {
    received += chunk.length
    if (!total || !onPercent) return
    const now = Date.now()
    if (now - lastEmit < 200) return
    lastEmit = now
    onPercent(Math.min(99, Math.round((received / total) * 100)))
  })

  await pipeline(body, createWriteStream(dest))
}

/** Lädt die erste erreichbare Quelle und prüft die Mindestgröße. */
async function downloadFirst (
  urls: string[],
  target: string,
  minSize: number,
  onPercent: (percent: number) => void
): Promise<void> {
  let lastError = ''
  for (const url of urls) {
    try {
      onPercent(0)
      await downloadFile(url, target, onPercent)
      const size = fs.statSync(target).size
      if (size < minSize * MB) {
        throw new Error(`Datei zu klein (${size} Bytes)`)
      }
      return
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err)
      fs.rmSync(target, { force: true })
    }
  }
  throw new Error(lastError || 'Download fehlgeschlagen')
}

/**
 * Stellt fehlende Werkzeuge wieder her.
 *
 * 1. Kopie aus `resources/bin` (falls die Datei dort noch existiert).
 * 2. Download von den offiziellen Quellen (HTTPS).
 *
 * ffmpeg und ffprobe werden immer zusammen in denselben Ordner gelegt, damit
 * yt-dlp beide über `--ffmpeg-location` findet. yt-dlp selbst wandert nach
 * `userData/bin` (dort kann `yt-dlp -U` schreiben).
 */
export async function repairBinaries (
  onProgress?: (progress: RepairProgress) => void
): Promise<RepairResult> {
  const resourceBin = app.isPackaged
    ? path.join(process.resourcesPath, 'bin')
    : path.join(app.getAppPath(), 'bin')
  const userBin = path.join(app.getPath('userData'), 'bin')
  fs.mkdirSync(userBin, { recursive: true })

  const before = resolveBinaries()
  const wanted: ToolId[] = []
  if (!before.ytDlpPath) wanted.push('yt-dlp')
  if (!before.ffmpegPath) wanted.push('ffmpeg')
  if (!before.ffprobePath) wanted.push('ffprobe')
  if (!before.denoPath) wanted.push('deno')

  const repaired: string[] = []
  const failed: { file: string; error: string }[] = []

  // Zielordner: Ressourcen, wenn beschreibbar, sonst der userData-Ordner.
  const targetRoot = isWritable(resourceBin) ? resourceBin : userBin

  const total = wanted.length
  let index = 0
  /** Jede Datei zählt genau einmal im Fortschritt – auch bei Fehlern. */
  const counted = new Set<string>()
  const advance = (file: string): void => {
    if (counted.has(file)) return
    counted.add(file)
    index += 1
  }

  const emit = (file: string, phase: RepairProgress['phase'], percent?: number): void => {
    onProgress?.({ file, index, total, phase, percent })
  }

  // 1) Kopie aus den Ressourcen – billiger als ein Download.
  const pending: ToolId[] = []
  for (const tool of wanted) {
    const file = toolFile(tool)
    const source = path.join(resourceBin, file)
    const target = path.join(targetRoot, file)
    if (fs.existsSync(source) && path.resolve(source) !== path.resolve(target)) {
      advance(file)
      emit(file, 'copy')
      try {
        fs.copyFileSync(source, target)
        ensureExecutable(target)
        repaired.push(file)
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        failed.push({ file, error: message })
        console.error(`Kopie von ${file} fehlgeschlagen:`, message)
      }
      continue
    }
    pending.push(tool)
  }

  // 2) Download von den offiziellen Quellen.
  for (const bundle of toolBundles()) {
    const missing = bundle.files.filter((tool) => pending.includes(tool))
    if (missing.length === 0) continue

    const names = missing.map(toolFile)

    try {
      if (bundle.mode === 'direct') {
        for (const tool of missing) {
          const file = toolFile(tool)
          advance(file)
          const target = path.join(targetRoot, file)
          const tmp = `${target}.download`
          emit(file, 'download', 0)
          await downloadFirst(
            bundle.urls,
            tmp,
            MIN_SIZE_MB[tool] ?? 1,
            (percent) => emit(file, 'download', percent)
          )
          emit(file, 'extract')
          fs.renameSync(tmp, target)
          ensureExecutable(target)
          repaired.push(file)
        }
        continue
      }

      // Archiv einmal laden, dann alle fehlenden Dateien daraus entpacken.
      const zip = path.join(userBin, `repair-${missing.join('-')}.zip`)
      const label = names.join(', ')
      emit(label, 'download', 0)
      await downloadFirst(bundle.urls, zip, 1, (percent) => emit(label, 'download', percent))

      for (const tool of missing) {
        const file = toolFile(tool)
        advance(file)
        const target = path.join(targetRoot, file)
        emit(file, 'extract')
        extractZipMember(zip, file, targetRoot)
        ensureExecutable(target)
        repaired.push(file)
      }
      fs.rmSync(zip, { force: true })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      for (const file of names) {
        if (repaired.includes(file)) continue
        advance(file)
        failed.push({ file, error: message })
      }
      if (bundle.mode === 'archive') {
        fs.rmSync(path.join(userBin, `repair-${missing.join('-')}.zip`), { force: true })
      }
      console.error(`Reparatur von ${names.join(', ')} fehlgeschlagen:`, message)
    }
  }

  // ffmpeg und ffprobe dürfen nicht getrennt liegen: yt-dlp sucht ffprobe im
  // ffmpeg-Ordner. Falls nötig, beide im selben Ordner vereinheitlichen.
  if (targetRoot === userBin) {
    for (const tool of ['ffmpeg', 'ffprobe'] as const) {
      const file = toolFile(tool)
      const inResource = path.join(resourceBin, file)
      const inUser = path.join(userBin, file)
      if (fs.existsSync(inResource) && !fs.existsSync(inUser)) {
        try {
          fs.copyFileSync(inResource, inUser)
          ensureExecutable(inUser)
          if (!repaired.includes(file)) repaired.push(file)
        } catch {
          /* bleibt in den Ressourcen */
        }
      }
    }
  }

  emit('done', 'done')
  const after = resolveBinaries()
  return { ok: after.ok, repaired, failed, bins: after }
}
