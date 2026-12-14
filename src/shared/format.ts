import type { DownloadRequest } from './types'

/**
 * yt-dlp-Format-Selektor für einen Download-Auftrag.
 *
 * Wird sowohl vom Hauptprozess (echter Download) als auch von der Web-Version
 * (Befehlsanzeige) genutzt, damit beide exakt dieselbe Auswahl erzeugen.
 */
export function formatSelector (req: DownloadRequest): string {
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
