import { buildOptionArgs, outputTemplate, splitArgs } from './args'
import type { DownloadRequest, Settings } from './types'

/**
 * Baut den yt-dlp-Aufruf, den die Web-Version anzeigt.
 *
 * Anders als `buildDownloadArgs` im Hauptprozess enthält dieser Befehl keine
 * Fortschritts-Templates oder Marker-Dateien – er ist für Menschen gedacht und
 * kann direkt in ein Terminal kopiert werden. Die eigentlichen Optionen kommen
 * aus `buildOptionArgs`, damit der Befehl exakt dem Download der Desktop-App
 * entspricht.
 */
export function buildYtDlpCommand (
  req: DownloadRequest,
  settings: Settings
): string {
  const parts: string[] = ['yt-dlp', '--no-playlist']

  parts.push(...buildOptionArgs(req, settings))
  parts.push('-o', outputTemplate(settings.filenameTemplate, settings.splitChapters))
  // Eigene Argumente zuletzt, damit sie alles Übrige überschreiben können.
  parts.push(...splitArgs(settings.extraArgs))
  parts.push(req.url)

  return parts.map(quoteArg).join(' ')
}

/**
 * Argumente mit Zeichen, die eine Shell interpretieren würde, in Anführungs-
 * Zeichen setzen – auch `*`, `[` (Platzhalter), `&`, `|` und `;`.
 */
function quoteArg (value: string): string {
  if (/[\s"'$`\\*?[\]{}()&;|<>~#!]/.test(value)) {
    return `"${value.replace(/(["\\])/g, '\\$1')}"`
  }
  return value
}
