import { chmodSync } from 'node:fs'
import os from 'node:os'

/**
 * Plattform-Abhängigkeiten gebündelt.
 *
 * Windows, macOS und Linux unterscheiden sich bei Dateinamen (`.exe`),
 * Architekturen und den offiziellen Download-Quellen der mitgelieferten
 * Werkzeuge. Alles davon steht hier, damit `binaries.ts`, der Updater und die
 * Build-Skripte dieselben Entscheidungen treffen.
 */

export type ToolId = 'yt-dlp' | 'ffmpeg' | 'ffprobe' | 'deno'

export const IS_WINDOWS = process.platform === 'win32'
export const IS_MAC = process.platform === 'darwin'
export const IS_LINUX = process.platform === 'linux'

export type Arch = 'x64' | 'arm64'

/** Architektur der laufenden App. Andere Architekturen fallen auf x64 zurück. */
export const ARCH: Arch = os.arch() === 'arm64' ? 'arm64' : 'x64'

/** Dateiname eines Werkzeugs auf der aktuellen Plattform. */
export function toolFile (id: ToolId): string {
  return IS_WINDOWS ? `${id}.exe` : id
}

/** Mindestgröße in MB – schützt vor unvollständigen Downloads. */
export const MIN_SIZE_MB: Record<ToolId, number> = {
  'yt-dlp': 5,
  ffmpeg: 20,
  ffprobe: 10,
  deno: 10
}

/**
 * Eine Quelle, aus der Werkzeuge bereitgestellt werden.
 *
 * `direct` lädt pro Datei eine eigene Binärdatei, `archive` lädt ein Archiv
 * und entpackt die Dateien daraus (dieselbe Datei kann auf mehreren Systemen
 * aus verschiedenen Archiven kommen, z. B. ffmpeg unter Windows).
 */
export interface ToolBundle {
  files: ToolId[]
  mode: 'direct' | 'archive'
  urls: string[]
}

const YTDLP = 'https://github.com/yt-dlp/yt-dlp/releases/latest/download'
const DENO = 'https://github.com/denoland/deno/releases/latest/download'
/** Statische GPL-Builds mit x264/vp9/webp/opus – für macOS und Linux. */
const FFMPEG_STATIC = 'https://github.com/eugeneware/ffmpeg-static/releases/download/b6.1.1'

function denoArchive (): string {
  if (IS_WINDOWS) {
    return ARCH === 'arm64'
      ? 'deno-aarch64-pc-windows-msvc.zip'
      : 'deno-x86_64-pc-windows-msvc.zip'
  }
  if (IS_MAC) {
    return ARCH === 'arm64'
      ? 'deno-aarch64-apple-darwin.zip'
      : 'deno-x86_64-apple-darwin.zip'
  }
  return ARCH === 'arm64'
    ? 'deno-aarch64-unknown-linux-gnu.zip'
    : 'deno-x86_64-unknown-linux-gnu.zip'
}

function staticBinary (name: 'ffmpeg' | 'ffprobe'): string {
  return IS_MAC ? `${name}-darwin-${ARCH}` : `${name}-linux-${ARCH}`
}

function ytDlpAsset (): string {
  if (IS_WINDOWS) return ARCH === 'arm64' ? 'yt-dlp_arm64.exe' : 'yt-dlp.exe'
  if (IS_MAC) return 'yt-dlp_macos'
  return ARCH === 'arm64' ? 'yt-dlp_linux_aarch64' : 'yt-dlp_linux'
}

function windowsFfmpegUrls (): string[] {
  if (ARCH === 'arm64') {
    return [
      'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-winarm64-gpl.zip'
    ]
  }
  return [
    'https://github.com/BtbN/FFmpeg-Builds/releases/download/latest/ffmpeg-master-latest-win64-gpl.zip',
    'https://www.gyan.dev/ffmpeg/builds/ffmpeg-release-essentials.zip'
  ]
}

/** Offizielle Quellen (HTTPS) für die Selbstreparatur auf dieser Plattform. */
export function toolBundles (): ToolBundle[] {
  const deno: ToolBundle = {
    files: ['deno'],
    mode: 'archive',
    urls: [`${DENO}/${denoArchive()}`]
  }

  if (IS_WINDOWS) {
    return [
      { files: ['yt-dlp'], mode: 'direct', urls: [`${YTDLP}/${ytDlpAsset()}`] },
      { files: ['ffmpeg', 'ffprobe'], mode: 'archive', urls: windowsFfmpegUrls() },
      deno
    ]
  }

  return [
    { files: ['yt-dlp'], mode: 'direct', urls: [`${YTDLP}/${ytDlpAsset()}`] },
    { files: ['ffmpeg'], mode: 'direct', urls: [`${FFMPEG_STATIC}/${staticBinary('ffmpeg')}`] },
    { files: ['ffprobe'], mode: 'direct', urls: [`${FFMPEG_STATIC}/${staticBinary('ffprobe')}`] },
    deno
  ]
}

/**
 * Macht eine frisch heruntergeladene oder entpackte Binärdatei ausführbar.
 * Unter Windows hat dieser Schritt keine Bedeutung.
 */
export function ensureExecutable (file: string): void {
  if (IS_WINDOWS) return
  try {
    chmodSync(file, 0o755)
  } catch {
    /* egal – der Aufrufer meldet einen späteren Startfehler */
  }
}

/** Schlüssel im Update-Feed, z. B. `win32-x64`, `darwin-arm64`, `linux-x64`. */
export function platformKey (): string {
  return `${process.platform}-${ARCH}`
}
