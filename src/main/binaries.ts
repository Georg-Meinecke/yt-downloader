import { app } from 'electron'
import { createWriteStream } from 'node:fs'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { BinInfo, BinPaths, RepairProgress, RepairResult } from '../shared/types'
import { fetchWithTimeout } from './http'

const FFMPEG_FILES = ['ffmpeg.exe', 'ffprobe.exe'] as const
const MB = 1024 * 1024

/** Mindestgröße in MB, damit ein unvollständiger Download nicht übernommen wird. */
const MIN_SIZE: Record<string, number> = {
  'yt-dlp.exe': 5,
  'ffmpeg.exe': 20,
  'ffprobe.exe': 10,
  'deno.exe': 10
}

/** Offizielle Quellen für die Selbstreparatur (HTTPS, ohne Hash-Prüfung). */
const ZIP_GROUPS: Array<{
  files: string[]
  urls: string[]
}> = [
  {
    files: [...FFMPEG_FILES],
    urls: [
      'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
      'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
    ]
  },
  {
    files: ['deno.exe'],
    urls: ['https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip']
  }
]

const EXE_SOURCES: Record<string, string[]> = {
  'yt-dlp.exe': ['https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe']
}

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
  const ytDlpPath = findIn([userDir, resourceDir], 'yt-dlp.exe')
  const ffmpegPath = findIn([resourceDir, userDir], 'ffmpeg.exe')
  const ffprobePath = findIn([resourceDir, userDir], 'ffprobe.exe')
  const denoPath = findIn([resourceDir, userDir], 'deno.exe')

  const missing: string[] = []
  if (!ytDlpPath) missing.push('yt-dlp.exe')
  if (!ffmpegPath) missing.push('ffmpeg.exe')
  if (!ffprobePath) missing.push('ffprobe.exe')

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

  const ytDlpTarget = path.join(userBin, 'yt-dlp.exe')
  if (!fs.existsSync(ytDlpTarget)) {
    const source = path.join(resourceBin, 'yt-dlp.exe')
    if (fs.existsSync(source)) {
      try {
        fs.copyFileSync(source, ytDlpTarget)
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
    ffmpeg: info.ffmpegPath ?? path.join(info.binDir, 'ffmpeg.exe'),
    ffprobe: info.ffprobePath ?? path.join(info.binDir, 'ffprobe.exe'),
    deno: info.denoPath ?? path.join(info.binDir, 'deno.exe')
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

function extractMember (zipFile: string, member: string, destDir: string): void {
  const staging = `${zipFile}.extract`
  fs.rmSync(staging, { recursive: true, force: true })
  fs.mkdirSync(staging, { recursive: true })
  execFileSync('powershell.exe', [
    '-NoProfile',
    '-NonInteractive',
    '-Command',
    `Expand-Archive -LiteralPath '${zipFile}' -DestinationPath '${staging}' -Force`
  ], { windowsHide: true, timeout: 5 * 60 * 1000 })

  const found = findDeep(staging, member)
  if (!found) {
    fs.rmSync(staging, { recursive: true, force: true })
    throw new Error(`${member} wurde im Archiv nicht gefunden`)
  }
  fs.copyFileSync(found, path.join(destDir, member))
  fs.rmSync(staging, { recursive: true, force: true })
}

function findDeep (dir: string, name: string): string | null {
  const entries = fs.readdirSync(dir, { withFileTypes: true })
  for (const entry of entries) {
    const full = path.join(dir, entry.name)
    if (entry.isFile() && entry.name.toLowerCase() === name) return full
    if (entry.isDirectory()) {
      const found = findDeep(full, name)
      if (found) return found
    }
  }
  return null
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
  const missing = [...before.missing]
  if (!before.deno) missing.push('deno.exe')
  const repaired: string[] = []
  const failed: { file: string; error: string }[] = []

  // Zielordner: Ressourcen, wenn beschreibbar, sonst der userData-Ordner.
  const targetRoot = isWritable(resourceBin) ? resourceBin : userBin

  const total = missing.length
  let index = 0

  const emit = (file: string, phase: RepairProgress['phase'], percent?: number): void => {
    onProgress?.({ file, index, total, phase, percent })
  }

  for (const file of missing) {
    index += 1
    const targetDir = targetRoot
    const target = path.join(targetDir, file)

    try {
      // 1) Kopie aus den Ressourcen
      const source = path.join(resourceBin, file)
      if (fs.existsSync(source) && path.resolve(source) !== path.resolve(target)) {
        emit(file, 'copy')
        fs.copyFileSync(source, target)
        repaired.push(file)
        continue
      }

      // 2) Download
      const urls = EXE_SOURCES[file] ?? ZIP_GROUPS.find((group) => group.files.includes(file))?.urls ?? []
      if (urls.length === 0) throw new Error('Keine Download-Quelle bekannt')

      if (EXE_SOURCES[file]) {
        const tmp = `${target}.download`
        let ok = false
        let lastError = ''
        for (const url of urls) {
          try {
            emit(file, 'download', 0)
            await downloadFile(url, tmp, (percent) => emit(file, 'download', percent))
            const size = fs.statSync(tmp).size
            if (size < (MIN_SIZE[file] ?? 1) * MB) {
              throw new Error(`Datei zu klein (${size} Bytes)`)
            }
            ok = true
            break
          } catch (err) {
            lastError = err instanceof Error ? err.message : String(err)
            fs.rmSync(tmp, { force: true })
          }
        }
        if (!ok) throw new Error(lastError || 'Download fehlgeschlagen')
        emit(file, 'extract')
        fs.renameSync(tmp, target)
        repaired.push(file)
        continue
      }

      // Zip-Gruppe: Archiv einmal laden, alle Dateien der Gruppe entpacken.
      const group = ZIP_GROUPS.find((entry) => entry.files.includes(file))
      if (!group) throw new Error('Keine Download-Quelle bekannt')
      const zip = path.join(userBin, 'repair-download.zip')
      let ok = false
      let lastError = ''
      for (const url of group.urls) {
        try {
          emit(file, 'download', 0)
          await downloadFile(url, zip, (percent) => emit(file, 'download', percent))
          ok = true
          break
        } catch (err) {
          lastError = err instanceof Error ? err.message : String(err)
          fs.rmSync(zip, { force: true })
        }
      }
      if (!ok) throw new Error(lastError || 'Download fehlgeschlagen')

      emit(file, 'extract')
      for (const member of group.files) {
        const memberTarget = path.join(targetDir, member)
        if (fs.existsSync(memberTarget)) continue
        extractMember(zip, member, targetDir)
        repaired.push(member)
      }
      fs.rmSync(zip, { force: true })
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      failed.push({ file, error: message })
      console.error(`Reparatur von ${file} fehlgeschlagen:`, message)
    }
  }

  // ffmpeg und ffprobe dürfen nicht getrennt liegen: yt-dlp sucht ffprobe im
  // ffmpeg-Ordner. Falls nötig, beide im selben Ordner vereinheitlichen.
  if (targetRoot === userBin) {
    for (const file of FFMPEG_FILES) {
      const inResource = path.join(resourceBin, file)
      const inUser = path.join(userBin, file)
      if (fs.existsSync(inResource) && !fs.existsSync(inUser)) {
        try {
          fs.copyFileSync(inResource, inUser)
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
