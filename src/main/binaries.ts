import { app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import type { BinInfo } from '../shared/types'

const FFMPEG_FILES = ['ffmpeg.exe', 'ffprobe.exe']

function describe (ffmpegDir: string, ytDlpDir: string): BinInfo {
  const ytDlp = path.join(ytDlpDir, 'yt-dlp.exe')
  const missing: string[] = []

  if (!fs.existsSync(ytDlp)) missing.push('yt-dlp.exe')
  for (const file of FFMPEG_FILES) {
    if (!fs.existsSync(path.join(ffmpegDir, file))) missing.push(file)
  }

  let version: string | null = null
  if (fs.existsSync(ytDlp)) {
    try {
      version = execFileSync(ytDlp, ['--version'], {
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
    binDir: ffmpegDir,
    ytDlpPath: ytDlp,
    ytDlpVersion: version,
    ffmpeg: fs.existsSync(path.join(ffmpegDir, 'ffmpeg.exe')),
    ffprobePath: path.join(ffmpegDir, 'ffprobe.exe'),
    deno: fs.existsSync(path.join(ffmpegDir, 'deno.exe')),
    missing
  }
}

/**
 * Im Entwicklungsmodus liegen die Binaries im Repo.
 * In der fertigen App werden sie mitgeliefert; yt-dlp wird in den beschreibbaren
 * userData-Ordner kopiert (für `yt-dlp -U`), ffmpeg bleibt in den Ressourcen.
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

export function binaryPaths (info: BinInfo): { ytDlp: string; binDir: string } {
  return { ytDlp: info.ytDlpPath, binDir: info.binDir }
}
