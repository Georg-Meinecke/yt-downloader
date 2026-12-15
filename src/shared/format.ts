import type { DownloadRequest, MaxFps, VideoCodec } from './types'

/** Zusätzliche Wünsche, die aus den Einstellungen kommen. */
export interface FormatPrefs {
  videoCodec?: VideoCodec
  maxFps?: MaxFps
}

/** yt-dlp-Filter für den bevorzugten Codec, `''` bei `auto`. */
function codecFilter (codec: VideoCodec | undefined): string {
  switch (codec) {
    case 'h264':
      return '[vcodec^=avc1]'
    case 'vp9':
      return '[vcodec^=vp9]'
    case 'av1':
      return '[vcodec^=av01]'
    default:
      return ''
  }
}

/**
 * yt-dlp-Format-Selektor für einen Download-Auftrag.
 *
 * Wird sowohl vom Hauptprozess (echter Download) als auch von der Web-Version
 * (Befehlsanzeige) genutzt, damit beide exakt dieselbe Auswahl erzeugen.
 *
 * Der Codec ist eine **Präferenz**: jeder Zweig endet in einem generischen
 * Rückfall, damit der Download nicht scheitert, wenn die gewünschte Variante
 * nicht existiert. Die Höhen- und Frameraten-Begrenzung gilt dagegen strikt –
 * mit demselben letzten Ausweg (`bv*`), den es schon vorher gab.
 */
export function formatSelector (req: DownloadRequest, prefs: FormatPrefs = {}): string {
  const q = req.quality > 0 ? `[height<=${req.quality}]` : ''
  const fps = prefs.maxFps && prefs.maxFps > 0 ? `[fps<=${prefs.maxFps}]` : ''
  const v = `${q}${fps}`
  const codec = codecFilter(prefs.videoCodec)

  switch (req.mode) {
    case 'video': {
      if (codec) return `bv*${v}${codec}/bv*${v}/bv*`
      // Container bestimmt die bevorzugte Variante.
      return req.videoContainer === 'webm'
        ? `bv*${v}[vcodec^=vp9]/bv*${v}[vcodec^=av01]/bv*${v}/bv*`
        : `bv*${v}[vcodec^=avc1]/bv*${v}/bv*`
    }
    case 'audio':
      return 'ba/b'
    case 'both': {
      if (req.bothContainer === 'mp4') {
        // MP4: H.264 + AAC bevorzugen, damit es überall läuft
        const vcodec = codec || '[vcodec^=avc1]'
        return `bv*${v}${vcodec}+ba[ext=m4a]/bv*${v}+ba[ext=m4a]/bv*${v}+ba/b`
      }
      const first = `bv*${v}${codec}+ba`
      const second = `bv*${v}+ba`
      return `${first === second ? first : `${first}/${second}`}/b`
    }
  }
}
