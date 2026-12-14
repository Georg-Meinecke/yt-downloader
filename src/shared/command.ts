import { formatSelector } from './format'
import type { DownloadRequest, Settings, SubtitleSetting } from './types'

/** Untertitel-Sprachen exakt wie im Hauptprozess. */
function subtitleLanguages (subtitles: SubtitleSetting): string {
  if (subtitles === 'both') return 'de,de-DE,en,en-US'
  if (subtitles === 'de') return 'de,de-DE'
  return 'en,en-US'
}

/**
 * Baut den yt-dlp-Aufruf, den die Web-Version anzeigt.
 *
 * Anders als `buildDownloadArgs` im Hauptprozess enthält dieser Befehl keine
 * Fortschritts-Templates oder Marker-Dateien – er ist für Menschen gedacht und
 * kann direkt in ein Terminal kopiert werden.
 */
export function buildYtDlpCommand (
  req: DownloadRequest,
  settings: Pick<
    Settings,
    'filenameTemplate' | 'subtitles' | 'cookiesBrowser'
  >
): string {
  const parts: string[] = ['yt-dlp']

  if (settings.cookiesBrowser !== 'none') {
    parts.push('--cookies-from-browser', settings.cookiesBrowser)
  }

  parts.push('-f', formatSelector(req))

  if (req.mode === 'video') {
    parts.push('--remux-video', req.videoContainer)
  } else if (req.mode === 'audio') {
    parts.push('-x', '--audio-format', req.audioFormat)
    if (req.audioFormat === 'mp3') parts.push('--audio-quality', '320K')
  } else {
    parts.push('--merge-output-format', req.bothContainer)
  }

  if (settings.subtitles !== 'none' && req.mode !== 'audio') {
    parts.push(
      '--write-subs',
      '--write-auto-subs',
      '--sub-langs', subtitleLanguages(settings.subtitles),
      '--convert-subs', 'srt'
    )
  }

  if (req.embedMeta) {
    parts.push('--embed-metadata')
    if (req.mode === 'both') parts.push('--embed-chapters')
  }
  if (
    req.embedThumbnail &&
    req.mode === 'audio' &&
    (req.audioFormat === 'mp3' || req.audioFormat === 'm4a')
  ) {
    parts.push('--embed-thumbnail')
  }
  if (req.saveThumbnail) {
    parts.push('--write-thumbnail', '--convert-thumbnails', req.thumbnailFormat ?? 'jpg')
  }

  parts.push('-o', settings.filenameTemplate)
  parts.push(req.url)
  return parts.map(quoteArg).join(' ')
}

/** Argumente mit Leerzeichen oder Anführungszeichen in Anführungszeichen setzen. */
function quoteArg (value: string): string {
  if (/[\s"'$`\\]/.test(value)) {
    return `"${value.replace(/(["\\])/g, '\\$1')}"`
  }
  return value
}
