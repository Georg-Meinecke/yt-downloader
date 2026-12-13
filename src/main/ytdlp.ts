import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import type {
  DownloadRequest,
  PlaylistEntry,
  PlaylistMode,
  Settings,
  VideoDetails,
  VideoInfo
} from '../shared/types'
import { fetchRydVotes, youtubeVideoId } from './ryd'

export interface RunResult {
  code: number
  stdout: string
  stderr: string
}

export interface MappedError {
  key: string
  vars?: Record<string, string | number>
}

/** Startet yt-dlp und sammelt die komplette Ausgabe. */
export function runYtDlp (
  ytDlp: string,
  args: string[],
  opts: { timeoutMs?: number } = {}
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    const proc = spawn(ytDlp, args, { windowsHide: true })
    let stdout = ''
    let stderr = ''
    let done = false

    const timeout = setTimeout(() => {
      if (done) return
      done = true
      proc.kill()
      reject(new Error('Zeitüberschreitung bei der Abfrage. Bitte erneut versuchen.'))
    }, opts.timeoutMs ?? 120000)

    proc.stdout.setEncoding('utf8')
    proc.stdout.on('data', (chunk: string) => { stdout += chunk })
    proc.stderr.setEncoding('utf8')
    proc.stderr.on('data', (chunk: string) => { stderr += chunk })

    proc.on('error', (err) => {
      if (done) return
      done = true
      clearTimeout(timeout)
      reject(err)
    })

    proc.on('close', (code) => {
      if (done) return
      done = true
      clearTimeout(timeout)
      resolve({ code: code ?? -1, stdout, stderr })
    })
  })
}

/** yt-dlp benötigt eine JS-Runtime für die vollständige YouTube-Extraktion. */
function jsRuntimeArgs (binDir: string): string[] {
  const deno = path.join(binDir, 'deno.exe')
  return fs.existsSync(deno) ? ['--js-runtimes', `deno:${deno}`] : []
}

function formatSelector (req: DownloadRequest): string {
  const q = req.quality > 0 ? `[height<=${req.quality}]` : ''
  switch (req.mode) {
    case 'video':
      return req.videoContainer === 'webm'
        ? `bv*${q}[vcodec^=vp9]/bv*${q}[vcodec^=av01]/bv*${q}/bv*`
        : `bv*${q}[vcodec^=avc1]/bv*${q}/bv*`
    case 'audio':
      return 'ba/b'
    case 'both':
      if (req.bothContainer === 'mp4') {
        // MP4: H.264 + AAC bevorzugen, damit es überall läuft
        return `bv*${q}[vcodec^=avc1]+ba[ext=m4a]/bv*${q}+ba[ext=m4a]/bv*${q}+ba/b`
      }
      return `bv*${q}+ba/b`
  }
}

export function buildDownloadArgs (
  req: DownloadRequest,
  outDir: string,
  binDir: string,
  settings: Settings,
  markerFile?: string
): string[] {
  const args = [
    '--no-playlist',
    '--playlist-items', '1',
    '--newline',
    '--progress',
    '--no-mtime',
    '--force-overwrites',
    '--windows-filenames',
    '--trim-filenames', '180',
    '--ffmpeg-location', binDir,
    '--progress-template',
    'download:DLPROG|%(progress.downloaded_bytes)s|%(progress.total_bytes)s|%(progress.total_bytes_estimate)s|%(progress.speed)s|%(progress.eta)s',
    '--progress-template', 'postprocess:PPPROG|%(progress.status)s',
    '-o', path.join(outDir, settings.filenameTemplate),
    ...jsRuntimeArgs(binDir)
  ]

  // Den fertigen Pfad in eine UTF-8-Datei schreiben: auf der Konsole stript
  // yt-dlp Nicht-ASCII-Zeichen (z. B. koreanische Titel), Dateien nicht.
  if (markerFile) {
    args.push('--print-to-file', 'after_move:DLDONE|%(filepath)s', markerFile)
  }
  // Als Fallback zusätzlich auf stdout (kann bei Nicht-ASCII unbrauchbar sein).
  args.push('--print', 'after_move:DLDONE|%(filepath)s')

  if (settings.cookiesBrowser !== 'none') {
    args.push('--cookies-from-browser', settings.cookiesBrowser)
  }

  args.push('-f', formatSelector(req))

  if (req.mode === 'video') {
    args.push('--remux-video', req.videoContainer)
  } else if (req.mode === 'audio') {
    args.push('-x', '--audio-format', req.audioFormat)
    if (req.audioFormat === 'mp3') {
      args.push('--audio-quality', '320K')
    }
  } else {
    args.push('--merge-output-format', req.bothContainer)
  }

  // Untertitel als .srt neben dem Video (auch automatisch generierte).
  if (settings.subtitles !== 'none' && req.mode !== 'audio') {
    const langs =
      settings.subtitles === 'both'
        ? 'de,de-DE,en,en-US'
        : settings.subtitles === 'de'
          ? 'de,de-DE'
          : 'en,en-US'
    args.push(
      '--write-subs',
      '--write-auto-subs',
      '--sub-langs', langs,
      '--convert-subs', 'srt'
    )
  }

  if (req.embedMeta) {
    args.push('--embed-metadata')
    if (req.mode === 'both') args.push('--embed-chapters')
  }
  if (
    req.embedThumbnail &&
    req.mode === 'audio' &&
    (req.audioFormat === 'mp3' || req.audioFormat === 'm4a')
  ) {
    args.push('--embed-thumbnail')
  }
  // Thumbnail zusätzlich als eigene Bilddatei ablegen.
  if (req.saveThumbnail) {
    args.push('--write-thumbnail', '--convert-thumbnails', req.thumbnailFormat ?? 'jpg')
  }

  args.push(req.url)
  return args
}

/** Anzeigename des Browsers für Fehlermeldungen (in DE und EN gleich). */
function browserLabel (browser: Settings['cookiesBrowser'] | undefined): string {
  switch (browser) {
    case 'brave':
      return 'Brave'
    case 'chrome':
      return 'Chrome'
    case 'chromium':
      return 'Chromium'
    case 'edge':
      return 'Edge'
    case 'firefox':
      return 'Firefox'
    case 'opera':
      return 'Opera'
    case 'vivaldi':
      return 'Vivaldi'
    case 'whale':
      return 'Whale'
    default:
      return ''
  }
}

/** Ordnet yt-dlp-Ausgaben einer übersetzbaren Fehlerkennung zu. */
export function mapError (
  output: string,
  code: number,
  cookiesBrowser?: Settings['cookiesBrowser']
): MappedError {
  const text = output || ''
  const browser = browserLabel(cookiesBrowser)

  // Cookie-Fehler immer zuerst: sie sind die häufigste und verständlichste Ursache.
  if (browser && /could not copy .*cookie database|unable to load cookies/i.test(text)) {
    return { key: 'error.cookiesLocked', vars: { browser } }
  }
  if (browser && /could not find .*cookies? database/i.test(text)) {
    return { key: 'error.cookiesMissing', vars: { browser } }
  }

  if (/sign in to confirm|not a bot|confirm you.re not a bot/i.test(text)) {
    return { key: 'error.botCheck' }
  }
  if (/age.?restricted|confirm your age/i.test(text)) {
    return { key: 'error.ageRestricted' }
  }
  if (/private video/i.test(text)) {
    return { key: 'error.private' }
  }
  if (/members.?only|join this channel/i.test(text)) {
    return { key: 'error.membersOnly' }
  }
  if (/video unavailable|is not available/i.test(text)) {
    return { key: 'error.unavailable' }
  }
  if (/http error 403/i.test(text)) {
    return { key: 'error.forbidden' }
  }
  if (/unsupported url/i.test(text)) {
    return { key: 'error.unsupportedUrl' }
  }
  if (/is not a valid URL/i.test(text)) {
    return { key: 'error.invalidUrl' }
  }
  if (/ffmpeg|ffprobe/i.test(text) && /not found|missing|unable/i.test(text)) {
    return { key: 'error.ffmpegMissing' }
  }
  if (/disk|no space/i.test(text)) {
    return { key: 'error.diskFull' }
  }

  const lastLine = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .pop()

  return {
    key: 'error.downloadFailed',
    vars: { code, detail: lastLine ? `: ${lastLine}` : '' }
  }
}

function entryUrl (entry: Record<string, unknown>, fallbackId: string): string {
  const direct = entry.webpage_url ?? entry.url
  if (typeof direct === 'string' && /^https?:\/\//i.test(direct)) return direct
  if (fallbackId) return `https://www.youtube.com/watch?v=${fallbackId}`
  return typeof direct === 'string' ? direct : ''
}

function entryThumbnail (entry: Record<string, unknown>, id: string): string {
  const direct = entry.thumbnail
  if (typeof direct === 'string' && direct) return direct
  const thumbnails = entry.thumbnails as Array<{ url?: string }> | undefined
  const last = thumbnails?.[thumbnails.length - 1]?.url
  if (last) return last
  return id ? `https://i.ytimg.com/vi/${id}/hqdefault.jpg` : ''
}

function toPlaylistEntry (entry: Record<string, unknown>): PlaylistEntry {
  const id = String(entry.id ?? '')
  return {
    id,
    title: String(entry.title ?? 'Unbekannter Titel'),
    url: entryUrl(entry, id),
    duration: Number(entry.duration ?? 0) || 0,
    thumbnail: entryThumbnail(entry, id)
  }
}

const PLAYLIST_URL = /\/playlist\b|[?&]list=|\/@|\/channel\/|\/c\/|\/user\//i

function num (value: unknown): number | undefined {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : undefined
}

/**
 * Baut die Zusatzinfos für die Detailansicht. Es wird immer nur das
 * eingetragen, was yt-dlp wirklich geliefert hat – fehlende Werte
 * werden später in der UI gar nicht erst angezeigt.
 */
function toVideoDetails (
  entry: Record<string, unknown>,
  votes: { dislikes: number; rating: number } | null
): VideoDetails | undefined {
  const details: VideoDetails = {}

  const uploadDate =
    typeof entry['upload_date'] === 'string' && /^\d{8}$/.test(entry['upload_date'] as string)
      ? (entry['upload_date'] as string)
      : undefined
  if (uploadDate) details.uploadDateText = uploadDate
  const timestamp = num(entry['timestamp'])
  if (timestamp) details.uploadDate = timestamp * 1000

  const likeCount = num(entry['like_count'])
  if (likeCount) details.likeCount = likeCount

  if (votes) {
    details.dislikeCount = votes.dislikes
    details.dislikeEstimated = true
    details.rating = votes.rating
  }

  const commentCount = num(entry['comment_count'])
  if (commentCount) details.commentCount = commentCount
  const followerCount = num(entry['channel_follower_count'])
  if (followerCount) details.followerCount = followerCount

  const channelUrl =
    typeof entry['channel_url'] === 'string'
      ? (entry['channel_url'] as string)
      : typeof entry['uploader_url'] === 'string'
        ? (entry['uploader_url'] as string)
        : undefined
  if (channelUrl) details.channelUrl = channelUrl
  if (entry['channel_is_verified'] === true) details.verified = true

  const categories = Array.isArray(entry['categories']) ? entry['categories'] : []
  const category = typeof categories[0] === 'string' ? categories[0] : undefined
  if (category) details.category = category

  const tags = Array.isArray(entry['tags'])
    ? entry['tags'].filter((tag): tag is string => typeof tag === 'string')
    : []
  if (tags.length > 0) details.tags = tags

  const language = typeof entry['language'] === 'string' ? entry['language'] : undefined
  if (language) details.language = language

  let width = num(entry['width'])
  let height = num(entry['height'])
  if ((!width || !height) && typeof entry['resolution'] === 'string') {
    const match = (entry['resolution'] as string).match(/^(\d{2,5})x(\d{2,5})/)
    if (match) {
      width = width ?? Number(match[1])
      height = height ?? Number(match[2])
    }
  }
  if (width) details.width = width
  if (height) details.height = height
  const fps = num(entry['fps'])
  if (fps) details.fps = fps
  const tbr = num(entry['tbr'])
  if (tbr) details.tbr = tbr

  const availability =
    typeof entry['availability'] === 'string' ? entry['availability'] : undefined
  if (availability) details.availability = availability

  if ('age_limit' in entry) {
    const ageLimit = Number(entry['age_limit'])
    if (Number.isFinite(ageLimit) && ageLimit >= 0) details.ageLimit = ageLimit
  }

  const liveStatus =
    typeof entry['live_status'] === 'string'
      ? entry['live_status']
      : entry['was_live'] === true
        ? 'was_live'
        : entry['is_live'] === true
          ? 'is_live'
          : undefined
  if (liveStatus && liveStatus !== 'not_live') details.liveStatus = liveStatus

  const description =
    typeof entry['description'] === 'string' ? (entry['description'] as string).trim() : ''
  if (description) details.description = description

  return Object.keys(details).length > 0 ? details : undefined
}

export async function fetchVideoInfo (
  ytDlp: string,
  binDir: string,
  url: string,
  cookiesBrowser: Settings['cookiesBrowser'],
  playlistMode: PlaylistMode = 'single'
): Promise<VideoInfo> {
  const looksLikePlaylist = PLAYLIST_URL.test(url)
  const loadAll = playlistMode === 'all' && looksLikePlaylist

  // Dislikes parallel zur yt-dlp-Abfrage holen – bringt keine Verzögerung.
  const rydId = youtubeVideoId(url)
  const rydVotes = rydId ? fetchRydVotes(rydId) : Promise.resolve(null)

  const args = ['-J', '--no-warnings', '--ffmpeg-location', binDir, ...jsRuntimeArgs(binDir)]
  if (!loadAll) args.push('--no-playlist')
  if (loadAll) args.push('--flat-playlist')
  if (cookiesBrowser !== 'none') args.push('--cookies-from-browser', cookiesBrowser)
  args.push(url)

  const result = await runYtDlp(ytDlp, args, { timeoutMs: 120000 })
  if (result.code !== 0) {
    throw new Error(
      JSON.stringify(
        mapError(result.stderr + '\n' + result.stdout, result.code, cookiesBrowser)
      )
    )
  }

  let raw: Record<string, unknown>
  try {
    raw = JSON.parse(result.stdout)
  } catch {
    throw new Error(JSON.stringify({ key: 'error.responseUnreadable' }))
  }

  const isPlaylist = raw._type === 'playlist'
  const entriesRaw = (raw.entries as Array<Record<string, unknown>> | undefined) ?? []
  const entries = entriesRaw.map(toPlaylistEntry).filter((entry) => Boolean(entry.url))
  const entry = isPlaylist ? entriesRaw[0] : raw
  if (!entry) {
    throw new Error(JSON.stringify({ key: 'error.playlistEmpty' }))
  }

  const id = String(entry.id ?? '')
  const thumbnail = entryThumbnail(entry, id)
  const playlistCount =
    Number(raw.playlist_count ?? 0) || entries.length || Number(raw.n_entries ?? 0) || undefined
  const extractor = String(entry.extractor_key ?? entry.extractor ?? '')

  // Nur bei exakt passender YouTube-ID die geschätzten Dislikes übernehmen.
  const votes = /^youtube$/i.test(extractor) && id && id === rydId ? await rydVotes : null
  const details = toVideoDetails(entry, votes)

  return {
    id,
    title: String(entry.title ?? 'Unbekannter Titel'),
    channel: String(
      entry.uploader ?? entry.channel ?? entry.uploader_id ?? raw.uploader ?? raw.channel ?? ''
    ),
    duration: Number(entry.duration ?? 0) || 0,
    thumbnail,
    viewCount: Number(entry.view_count ?? 0) || undefined,
    webpageUrl: String(entry.webpage_url ?? entry.url ?? url),
    extractor,
    isPlaylist: isPlaylist || loadAll || looksLikePlaylist,
    playlistTitle: isPlaylist ? String(raw.title ?? '') : undefined,
    playlistCount,
    entries: loadAll && entries.length > 0 ? entries : undefined,
    details
  }
}
