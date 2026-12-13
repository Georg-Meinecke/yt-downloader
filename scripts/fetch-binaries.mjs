#!/usr/bin/env node
/**
 * Lädt die Werkzeuge für DIESE Plattform nach ./bin:
 *   yt-dlp, ffmpeg, ffprobe, deno  (Windows zusätzlich mit `.exe`)
 *
 * Unterstützt Windows/macOS/Linux auf x64 und arm64. Wird beim ersten Build
 * einmalig ausgeführt (`npm run fetch:bin`) und von der CI automatisch.
 *
 * Die Download-Quellen sind in src/main/platform.ts dokumentiert – bitte dort
 * und hier synchron halten.
 */
import { createWriteStream } from 'node:fs'
import fsSync from 'node:fs'
import fs from 'node:fs/promises'
import path from 'node:path'
import zlib from 'node:zlib'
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
const IS_WINDOWS = process.platform === 'win32'
const ARCH = process.arch === 'arm64' ? 'arm64' : 'x64'

const YTDLP = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download'
const DENO = 'https://github.com/denoland/deno/releases/latest/download'
const FFMPEG_STATIC = 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1'

/** Zielname eines Werkzeugs auf dieser Plattform. */
function toolFile (name) {
  return IS_WINDOWS ? `${name}.exe` : name
}

function denoArchive () {
  if (IS_WINDOWS) {
    return ARCH === 'arm64'
      ? 'deno-aarch64-pc-windows-msvc.zip'
      : 'deno-x86_64-pc-windows-msvc.zip'
  }
  if (process.platform === 'darwin') {
    return ARCH === 'arm64'
      ? 'deno-aarch64-apple-darwin.zip'
      : 'deno-x86_64-apple-darwin.zip'
  }
  return ARCH === 'arm64'
    ? 'deno-aarch64-unknown-linux-gnu.zip'
    : 'deno-x86_64-unknown-linux-gnu.zip'
}

function staticBinary (name) {
  return process.platform === 'darwin'
    ? `${name}-darwin-${ARCH}`
    : `${name}-linux-${ARCH}`
}

function ytDlpAsset () {
  if (IS_WINDOWS) return ARCH === 'arm64' ? 'yt-dlp_arm64.exe' : 'yt-dlp.exe'
  if (process.platform === 'darwin') return 'yt-dlp_macos'
  return ARCH === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux'
}

/** Was auf dieser Plattform fehlt und geladen werden muss. */
function plan () {
  const items = [
    { name: 'yt-dlp', urls: [`${YTDLP}/${ytDlpAsset()}`] }
  ]
  if (IS_WINDOWS) {
    const ffmpegUrls =
      ARCH === 'arm64'
        ? [
            'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-winarm64-gpl.zip'
          ]
        : [
            'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
            'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
          ]
    items.push({ name: 'ffmpeg+ffprobe', members: ['ffmpeg.exe', 'ffprobe.exe'], urls: ffmpegUrls })
  } else {
    items.push({ name: 'ffmpeg', urls: [`${FFMPEG_STATIC}/${staticBinary('ffmpeg')}`] })
    items.push({ name: 'ffprobe', urls: [`${FFMPEG_STATIC}/${staticBinary('ffprobe')}`] })
  }
  items.push({
    name: 'deno',
    members: [toolFile('deno')],
    urls: [`${DENO}/${denoArchive()}`]
  })
  return items
}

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

/* --------------------------------------------------------------- ZIP-Leser */

const SIG_LOCAL = 0x04034b50
const SIG_CENTRAL = 0x02014b50
const SIG_EOCD = 0x06054b50
const SIG_EOCD64_LOCATOR = 0x07064b50
const SIG_EOCD64 = 0x06064b50

function readAt (fd, position, length) {
  const buffer = Buffer.alloc(length)
  let offset = 0
  while (offset < length) {
    const read = fsSync.readSync(fd, buffer, offset, length - offset, position + offset)
    if (read <= 0) throw new Error('ZIP-Archiv ist unvollständig.')
    offset += read
  }
  return buffer
}

function centralDirectory (fd, fileSize) {
  const tailLength = Math.min(fileSize, 0xffff + 22)
  const tail = readAt(fd, fileSize - tailLength, tailLength)
  let eocdRel = -1
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (tail.readUInt32LE(i) === SIG_EOCD) { eocdRel = i; break }
  }
  if (eocdRel < 0) throw new Error('Kein gültiges ZIP-Archiv.')
  let size = tail.readUInt32LE(eocdRel + 12)
  let offset = tail.readUInt32LE(eocdRel + 16)
  if (size === 0xffffffff || offset === 0xffffffff) {
    if (eocdRel < 20 || tail.readUInt32LE(eocdRel - 20) !== SIG_EOCD64_LOCATOR) {
      throw new Error('ZIP64-Endverzeichnis nicht gefunden.')
    }
    const record = readAt(fd, Number(tail.readBigUInt64LE(eocdRel - 20 + 8)), 56)
    if (record.readUInt32LE(0) !== SIG_EOCD64) throw new Error('ZIP64-Endverzeichnis beschädigt.')
    size = Number(record.readBigUInt64LE(40))
    offset = Number(record.readBigUInt64LE(48))
  }
  return { size, offset }
}

/** Entpackt einen Eintrag (Dateiname, Ordner egal) nach dest. */
async function extractMember (zipFile, member, dest) {
  const fd = fsSync.openSync(zipFile, 'r')
  try {
    const { size: fileSize } = fsSync.fstatSync(fd)
    const dir = centralDirectory(fd, fileSize)
    const central = readAt(fd, dir.offset, dir.size)
    const wanted = path.basename(member).toLowerCase()

    let position = 0
    let entry = null
    while (position + 46 <= central.length) {
      if (central.readUInt32LE(position) !== SIG_CENTRAL) break
      const nameLength = central.readUInt16LE(position + 28)
      const extraLength = central.readUInt16LE(position + 30)
      const commentLength = central.readUInt16LE(position + 32)
      const name = central.subarray(position + 46, position + 46 + nameLength).toString('utf8')
      if (path.basename(name).toLowerCase() === wanted) {
        entry = {
          method: central.readUInt16LE(position + 10),
          compSize: central.readUInt32LE(position + 20),
          localOffset: central.readUInt32LE(position + 42)
        }
        break
      }
      position += 46 + nameLength + extraLength + commentLength
    }
    if (!entry) throw new Error(`${member} wurde im Archiv nicht gefunden`)

    const header = readAt(fd, entry.localOffset, 30)
    if (header.readUInt32LE(0) !== SIG_LOCAL) throw new Error('ZIP-Eintrag beschädigt.')
    const localNameLength = header.readUInt16LE(26)
    const localExtraLength = header.readUInt16LE(28)
    const raw = readAt(
      fd,
      entry.localOffset + 30 + localNameLength + localExtraLength,
      entry.compSize
    )
    const data =
      entry.method === 0 ? raw : entry.method === 8 ? zlib.inflateRawSync(raw) : null
    if (!data) throw new Error(`ZIP-Verfahren ${entry.method} wird nicht unterstützt.`)

    fsSync.writeFileSync(dest, data)
    if (!IS_WINDOWS) fsSync.chmodSync(dest, 0o755)
  } finally {
    fsSync.closeSync(fd)
  }
}

/* ------------------------------------------------------------ Ablauf */

async function fetchUrls (urls, label) {
  let lastError = ''
  for (const url of urls) {
    try {
      await download(url, path.join(cacheDir, `${label}.download`), label)
      return path.join(cacheDir, `${label}.download`)
    } catch (err) {
      lastError = err.message
      console.warn(`   ! ${err.message}`)
    }
  }
  throw new Error(lastError || `${label} konnte nicht heruntergeladen werden`)
}

async function main () {
  await fs.mkdir(binDir, { recursive: true })
  await fs.mkdir(cacheDir, { recursive: true })

  for (const item of plan()) {
    const targets = item.members ?? [toolFile(item.name)]
    const missing = []
    for (const target of targets) {
      if (force || !(await exists(path.join(binDir, target)))) missing.push(target)
    }
    if (missing.length === 0) {
      console.log(`✓ ${targets.join(' / ')} vorhanden`)
      continue
    }

    const archive = item.members ? await fetchUrls(item.urls, item.name) : null
    if (archive) {
      console.log(`… entpacke ${missing.join(', ')}`)
      for (const target of missing) {
        await extractMember(archive, target, path.join(binDir, target))
      }
      await fs.rm(archive, { force: true })
    } else {
      const target = targets[0]
      const file = await fetchUrls(item.urls, target)
      await fs.rename(file, path.join(binDir, target))
      if (!IS_WINDOWS) await fs.chmod(path.join(binDir, target), 0o755)
    }
    console.log(`✓ ${missing.join(' / ')}`)
  }

  try {
    const { stdout } = await execFileP(path.join(binDir, toolFile('yt-dlp')), ['--version'])
    console.log(`✓ yt-dlp Version ${stdout.trim()}`)
  } catch {
    console.warn('! yt-dlp Version konnte nicht ermittelt werden')
  }

  await fs.rm(cacheDir, { recursive: true, force: true })
  console.log(`\nBinaries liegen in: ${binDir}`)
}

main().catch((err) => {
  console.error('\n✖ Fehler:', err.message)
  process.exit(1)
})
