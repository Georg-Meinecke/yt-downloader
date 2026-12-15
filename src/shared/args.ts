import { formatSelector } from './format'
import type { DownloadRequest, Settings, SubtitleSetting } from './types'

/**
 * Gemeinsamer yt-dlp-Argument-Baukasten für Desktop-App und Web-Version.
 *
 * Der Hauptprozess (`src/main/ytdlp.ts`) hängt nur noch seine eigenen Flags an
 * (Fortschritts-Templates, Marker-Datei, FFmpeg-Pfad, Zielordner), die
 * Web-Version (`api/web.ts` bzw. `buildYtDlpCommand`) hängt `-o` und die URL
 * an. **Neue Download-Optionen gehören daher ausschließlich hierher** – nur so
 * bleiben beide Versionen identisch.
 */

/** Untertitel-Sprachen exakt wie in den Einstellungen. */
export function subtitleLanguages (subtitles: SubtitleSetting): string {
  if (subtitles === 'both') return 'de,de-DE,en,en-US'
  if (subtitles === 'de') return 'de,de-DE'
  return 'en,en-US'
}

/**
 * Ausgabevorlage für yt-dlp.
 *
 * `--split-chapters` braucht Platzhalter für Nummer und Titel des Kapitels,
 * sonst überschreiben sich die Kapiteldateien. Sie werden vor der Dateiendung
 * eingefügt, so dass `%(title)s [%(id)s].%(ext)s` zu
 * `%(title)s [%(id)s] - %(section_number)02d - %(section_title)s.%(ext)s` wird.
 */
export function outputTemplate (template: string, splitChapters: boolean): string {
  if (!splitChapters) return template
  const suffix = ' - %(section_number)02d - %(section_title)s'
  const ext = '.%(ext)s'
  const at = template.lastIndexOf(ext)
  return at >= 0 ? template.slice(0, at) + suffix + template.slice(at) : template + suffix
}

/** Akzeptiert `10`, `1:30`, `01:02:03` und `01:02:03.5`. */
const TIME_RE = /^\d{1,4}(?::\d{1,2}){0,2}(?:\.\d+)?$/

/** Prüft eine Zeitangabe für den Ausschnitt (für die Eingabeprüfung in der UI). */
export function isValidTime (value: string): boolean {
  return TIME_RE.test(value.trim())
}

/**
 * `--download-sections`-Bereich, z. B. `*01:30-04:15`.
 * Gibt `null` zurück, wenn kein Zeitfenster gesetzt ist.
 */
export function sectionArg (start?: string, end?: string): string | null {
  const from = start?.trim() ?? ''
  const to = end?.trim() ?? ''
  const validFrom = TIME_RE.test(from) ? from : ''
  const validTo = TIME_RE.test(to) ? to : ''
  if (!validFrom && !validTo) return null
  if (validFrom && validTo) return `*${validFrom}-${validTo}`
  if (validFrom) return `*${validFrom}-`
  return `*-${validTo}`
}

/**
 * Zerlegt eigene Argumente in einzelne Tokens (Anführungszeichen werden
 * berücksichtigt). Ohne Shell ausgeführt – es entsteht keine Injection.
 */
export function splitArgs (input: string): string[] {
  const out: string[] = []
  let current = ''
  let quote: string | null = null
  let open = false

  for (const char of input) {
    if (quote) {
      if (char === quote) quote = null
      else current += char
      open = true
    } else if (char === '"' || char === "'") {
      quote = char
      open = true
    } else if (/\s/.test(char)) {
      if (open || current) out.push(current)
      current = ''
      open = false
    } else {
      current += char
      open = true
    }
  }
  if (open || current) out.push(current)
  return out
}

type OptionSettings = Pick<
  Settings,
  | 'cookiesBrowser'
  | 'subtitles'
  | 'audioBitrate'
  | 'videoCodec'
  | 'maxFps'
  | 'embedSubs'
  | 'sponsorBlock'
  | 'sponsorBlockCategories'
  | 'splitChapters'
  | 'writeInfoJson'
  | 'writeDescription'
  | 'rateLimit'
  | 'concurrentFragments'
  | 'proxy'
>

/**
 * Alle yt-dlp-Argumente, die nicht zum Fortschritt, zur FFmpeg-Suche oder zum
 * Dateinamen gehören – für Desktop-Download und Web-Befehl identisch.
 */
export function buildOptionArgs (
  req: DownloadRequest,
  settings: OptionSettings
): string[] {
  const args: string[] = []

  if (settings.cookiesBrowser !== 'none') {
    args.push('--cookies-from-browser', settings.cookiesBrowser)
  }

  args.push('-f', formatSelector(req, settings))

  if (req.mode === 'video') {
    args.push('--remux-video', req.videoContainer)
  } else if (req.mode === 'audio') {
    args.push('-x', '--audio-format', req.audioFormat)
    if (req.audioFormat === 'mp3' || req.audioFormat === 'm4a') {
      args.push('--audio-quality', `${settings.audioBitrate}K`)
    }
  } else {
    args.push('--merge-output-format', req.bothContainer)
  }

  // Untertitel als .srt neben dem Video (auch automatisch generierte),
  // optional zusätzlich ins Video eingebettet.
  if (settings.subtitles !== 'none' && req.mode !== 'audio') {
    args.push(
      '--write-subs',
      '--write-auto-subs',
      '--sub-langs', subtitleLanguages(settings.subtitles),
      '--convert-subs', 'srt'
    )
    if (settings.embedSubs) args.push('--embed-subs')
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

  // SponsorBlock: Segmente als Kapitel markieren oder herausschneiden.
  // Nur bei Video-Downloads – yt-dlp arbeitet hier an der Videodatei, die es
  // im Audio-Modus gar nicht gibt (die UI blendet die Option entsprechend aus).
  if (
    req.mode !== 'audio' &&
    settings.sponsorBlock !== 'off' &&
    settings.sponsorBlockCategories.length > 0
  ) {
    args.push(
      settings.sponsorBlock === 'remove' ? '--sponsorblock-remove' : '--sponsorblock-mark',
      settings.sponsorBlockCategories.join(',')
    )
  }

  // Nur ein Ausschnitt des Videos.
  const section = sectionArg(req.sectionStart, req.sectionEnd)
  if (section) {
    args.push('--download-sections', section)
    if (req.mode !== 'audio') args.push('--force-keyframes-at-cuts')
  }

  if (settings.splitChapters && req.mode !== 'audio') {
    args.push('--split-chapters')
  }

  if (settings.writeInfoJson) args.push('--write-info-json')
  if (settings.writeDescription) args.push('--write-description')

  if (settings.rateLimit) args.push('--limit-rate', settings.rateLimit)
  if (settings.concurrentFragments > 1) {
    args.push('--concurrent-fragments', String(settings.concurrentFragments))
  }
  if (settings.proxy) args.push('--proxy', settings.proxy)

  return args
}
