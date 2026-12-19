import type { DownloadRequest } from './types'
import { wantsFrames } from './frames'
import { canonicalUrlKey } from './url'

/**
 * Download archive: prevents duplicate downloads without depending on the
 * visible history.
 *
 * An entry consists of the video key **and** the output kind. An earlier
 * audio download therefore does not block a later video download of the same
 * source - only the same output kind counts as "already downloaded".
 */

export interface ArchiveEntry {
  /** `yt:<id>` or `url:<host><path>` - see `canonicalUrlKey`. */
  key: string
  /** Output kind, e.g. `video:mp4:1080`, `audio:mp3:320`, `bundle:zip`. */
  kind: string
  title?: string
  at: number
}

/** Video key of a request; `''` when it cannot be assigned uniquely. */
export function archiveKey (req: DownloadRequest): string {
  const key = canonicalUrlKey(req.url)
  if (key) return key
  return req.videoId ? `id:${req.videoId}` : ''
}

/** Output kind of a request - decides what counts as "already downloaded". */
export function archiveKind (req: DownloadRequest): string {
  if (req.bundle) return `bundle:${req.bundle.zip ? 'zip' : 'files'}`
  const quality = req.quality > 0 ? String(req.quality) : 'best'
  switch (req.mode) {
    case 'video':
      return `video:${req.videoContainer}:${quality}`
    case 'audio': {
      const bitrate =
        req.audioFormat === 'mp3' || req.audioFormat === 'm4a'
          ? `:${req.profile?.audioBitrate ?? ''}`
          : ''
      return `audio:${req.audioFormat}${bitrate}`
    }
    case 'both':
      return `both:${req.bothContainer}:${quality}`
  }
}

/**
 * Vergleichsart eines Auftrags.
 *
 * Ein Frames-Auftrag gilt erst als erledigt, wenn auch die Frames-ZIP
 * existiert (`…:frames`) – ein bereits geladene Video ohne Frames blockiert
 * ihn also nicht. Umgekehrt wird bei einem Frames-Auftrag zusätzlich die
 * normale Art gespeichert, damit spätere Downloads ohne Frames das Video
 * weiterhin überspringen.
 */
export function archiveMatchKind (req: DownloadRequest): string {
  const kind = archiveKind(req)
  return wantsFrames(req) ? `${kind}:frames` : kind
}

/** Unique comparison token (`key|kind`) of a request. */
export function archiveToken (req: DownloadRequest): string {
  const key = archiveKey(req)
  return key ? `${key}|${archiveMatchKind(req)}` : ''
}

/** Checks whether the same output kind of this video already exists. */
export function isArchived (entries: ArchiveEntry[], req: DownloadRequest): boolean {
  const token = archiveToken(req)
  if (!token) return false
  return entries.some((entry) => `${entry.key}|${entry.kind}` === token)
}

/** Baut den Archiveintrag (Hauptart) eines erfolgreichen Downloads. */
export function archiveEntry (req: DownloadRequest): ArchiveEntry | null {
  return archiveEntries(req)[0] ?? null
}

/** Alle Archiveinträge eines erfolgreichen Auftrags (inkl. Frames-Art). */
export function archiveEntries (req: DownloadRequest): ArchiveEntry[] {
  const key = archiveKey(req)
  if (!key) return []
  const kind = archiveKind(req)
  const base: ArchiveEntry = {
    key,
    kind,
    title: req.title || undefined,
    at: Date.now()
  }
  if (!wantsFrames(req)) return [base]
  return [base, { ...base, kind: `${kind}:frames` }]
}

/** Checks many requests at once and returns the matching tokens. */
export function archivedTokens (entries: ArchiveEntry[], reqs: DownloadRequest[]): string[] {
  const wanted = new Set(
    reqs.map((req) => archiveToken(req)).filter((token): token is string => Boolean(token))
  )
  return [...wanted].filter((token) =>
    entries.some((entry) => `${entry.key}|${entry.kind}` === token)
  )
}
