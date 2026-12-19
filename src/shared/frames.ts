import type { DownloadRequest, FrameFormat } from './types'

/**
 * Gemeinsame Benennung der Frames-ZIP.
 *
 * Alle Frames eines Videos werden im Original-Framerate extrahiert und im
 * Unterordner `frames/` der ZIP abgelegt (`frames/00000001.jpg`, …).
 */

/** true, wenn der Auftrag zusätzlich eine Frames-ZIP erhalten soll. */
export function wantsFrames (
  req: Pick<DownloadRequest, 'framesZip' | 'mode' | 'bundle' | 'profile'>
): boolean {
  return Boolean(
    req.framesZip &&
    req.mode !== 'audio' &&
    !req.bundle &&
    !req.profile?.splitChapters
  )
}

const FRAME_INDEX_WIDTH = 8

/** Dateiname der Frame-Serie für FFmpeg (`%08d.jpg` bzw. `%08d.png`). */
export function frameSequencePattern (format: FrameFormat): string {
  return `%0${FRAME_INDEX_WIDTH}d.${format}`
}

/** Eintragsname innerhalb der ZIP für das n-te Frame (1-basiert). */
export function frameEntryName (index: number, format: FrameFormat): string {
  return `frames/${String(index).padStart(FRAME_INDEX_WIDTH, '0')}.${format}`
}

/** Dateiname der Frames-ZIP neben der Hauptdatei. */
export function framesZipName (stem: string): string {
  return `${stem} - Frames.zip`
}

/** Kollisionsfreier Name: `… - Frames (2).zip`, `… - Frames (3).zip`, … */
export function framesZipNameWithCounter (stem: string, counter: number): string {
  return counter <= 1 ? framesZipName(stem) : `${stem} - Frames (${counter}).zip`
}
