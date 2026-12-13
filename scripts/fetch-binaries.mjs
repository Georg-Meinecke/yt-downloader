#!/usr/bin/env node
/**
 * Lädt yt-dlp.exe sowie ffmpeg.exe + ffprobe.exe nach ./bin.
 * Wird beim ersten Build einmalig ausgeführt (`npm run fetch:bin`).
 */
import { createWriteStream } from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { pipeline } from 'node:stream/promises'
import { Readable } from 'node:stream'
import { fileURLToPath } from 'node:url'

const execFileP = promisify(execFile)
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const binDir = path.join(root, 'bin')
const cacheDir = path.join(root, '.cache')
const force = process.argv.includes('--force')

const MB = 1024 * 1024

async function exists (p) {
  try { await fs.access(p); return true } catch { return false }
}

async function download (url, dest, label) {
  console.log(`↓ ${label}`)
  const res = await fetch(url, { redirect: 'follow' })
  if (!res.ok) throw new Error(`HTTP ${res.status} für ${url}`)
  const total = Number(res.headers.get('content-length') || 0)
  let done = 0
  let lastPrint = 0
  const body = Readable.fromWeb(res.body)
  body.on('data', (chunk) => {
    done += chunk.length
    const now = Date.now()
    if (total && now - lastPrint > 400) {
      lastPrint = now
      process.stdout.write(`\r   ${(done / MB).toFixed(1)} / ${(total / MB).toFixed(1)} MB`)
    }
  })
  await pipeline(body, createWriteStream(dest))
  process.stdout.write(`\r   ${(done / MB).toFixed(1)} MB – fertig\n`)
}

async function findFile (dir, name) {
  const entries = await fs.readdir(dir, { withFileTypes: true })
  for (const entry of entries) {
    const p = path.join(dir, entry.name)
    if (entry.isFile() && entry.name.toLowerCase() === name) return p
    if (entry.isDirectory()) {
      const found = await findFile(p, name)
      if (found) return found
    }
  }
  return null
}

async function main () {
  await fs.mkdir(binDir, { recursive: true })
  await fs.mkdir(cacheDir, { recursive: true })

  const ytDlp = path.join(binDir, 'yt-dlp.exe')
  if (force || !(await exists(ytDlp))) {
    await download(
      'https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp.exe',
      ytDlp,
      'yt-dlp.exe'
    )
  } else {
    console.log('✓ yt-dlp.exe vorhanden')
  }

  const ffmpeg = path.join(binDir, 'ffmpeg.exe')
  const ffprobe = path.join(binDir, 'ffprobe.exe')
  if (force || !(await exists(ffmpeg)) || !(await exists(ffprobe))) {
    const zip = path.join(cacheDir, 'ffmpeg.zip')
    const urls = [
      'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
      'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
    ]
    let ok = false
    for (const url of urls) {
      try {
        await download(url, zip, 'ffmpeg (Archiv)')
        ok = true
        break
      } catch (err) {
        console.warn(`   ! ${err.message}`)
      }
    }
    if (!ok) throw new Error('ffmpeg konnte nicht heruntergeladen werden')

    const extractDir = path.join(cacheDir, 'ffmpeg')
    await fs.rm(extractDir, { recursive: true, force: true })
    await fs.mkdir(extractDir, { recursive: true })
    console.log('… entpacke ffmpeg')
    await execFileP('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${extractDir}' -Force`
    ])
    for (const name of ['ffmpeg.exe', 'ffprobe.exe']) {
      const src = await findFile(extractDir, name)
      if (!src) throw new Error(`${name} wurde im Archiv nicht gefunden`)
      await fs.copyFile(src, path.join(binDir, name))
    }
    await fs.rm(cacheDir, { recursive: true, force: true })
  } else {
    console.log('✓ ffmpeg.exe / ffprobe.exe vorhanden')
  }

  const deno = path.join(binDir, 'deno.exe')
  if (force || !(await exists(deno))) {
    const zip = path.join(cacheDir, 'deno.zip')
    await download(
      'https://github.com/denoland/deno/releases/latest/download/deno-x86_64-pc-windows-msvc.zip',
      zip,
      'deno.exe'
    )
    const extractDir = path.join(cacheDir, 'deno')
    await fs.rm(extractDir, { recursive: true, force: true })
    await fs.mkdir(extractDir, { recursive: true })
    console.log('… entpacke deno')
    await execFileP('powershell.exe', [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      `Expand-Archive -LiteralPath '${zip}' -DestinationPath '${extractDir}' -Force`
    ])
    const src = await findFile(extractDir, 'deno.exe')
    if (!src) throw new Error('deno.exe wurde im Archiv nicht gefunden')
    await fs.copyFile(src, deno)
    await fs.rm(extractDir, { recursive: true, force: true })
    await fs.rm(zip, { force: true })
  } else {
    console.log('✓ deno.exe vorhanden')
  }

  try {
    const { stdout } = await execFileP(ytDlp, ['--version'], { windowsHide: true })
    console.log(`✓ yt-dlp Version ${stdout.trim()}`)
  } catch {
    console.warn('! yt-dlp Version konnte nicht ermittelt werden')
  }

  console.log(`\nBinaries liegen in: ${binDir}`)
}

main().catch((err) => {
  console.error('\n✖ Fehler:', err.message)
  process.exit(1)
})
