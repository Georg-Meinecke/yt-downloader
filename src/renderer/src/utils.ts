import type { TFn } from '../../shared/i18n'
import type { Language } from '../../shared/types'

export function formatDuration (seconds: number): string {
  if (!seconds || seconds <= 0) return ''
  const total = Math.round(seconds)
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const pad = (n: number): string => String(n).padStart(2, '0')
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`
}

export function formatBytes (bytes: number, lang: Language): string {
  if (!bytes || bytes <= 0) return ''
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let value = bytes
  let unit = 0
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024
    unit += 1
  }
  const formatted = new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', {
    maximumFractionDigits: value >= 10 || unit === 0 ? 0 : 1
  }).format(value)
  return `${formatted} ${units[unit]}`
}

export function formatViews (views: number | undefined, lang: Language, t: TFn): string {
  if (!views) return ''
  const formatted = new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', {
    notation: 'compact',
    maximumFractionDigits: 1
  }).format(views)
  return `${formatted} ${t('info.views')}`
}

/** Zahlen kompakt: 20182062 → „20,2 Mio.“ (de) bzw. „20.2M“ (en). */
export function formatCount (value: number | undefined, lang: Language): string {
  if (!value) return ''
  return new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', {
    notation: 'compact',
    maximumFractionDigits: 1
  }).format(value)
}

/** Zahlen ausgeschrieben: 20182062 → „20.182.062“. */
export function formatNumber (value: number | undefined, lang: Language): string {
  if (!value) return ''
  return new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US').format(value)
}

/** `YYYYMMDD` → z. B. „24. April 2005“ (ohne Zeitzonen-Verschiebung). */
export function formatUploadDate (text: string | undefined, lang: Language): string {
  if (!text || !/^\d{8}$/.test(text)) return ''
  const year = Number(text.slice(0, 4))
  const month = Number(text.slice(4, 6))
  const day = Number(text.slice(6, 8))
  if (!year || !month || !day) return ''
  return new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric'
  }).format(new Date(year, month - 1, day))
}

/** Upload-Zeit mit Uhrzeit, falls yt-dlp einen Timestamp geliefert hat. */
export function formatDateTime (timestamp: number | undefined, lang: Language): string {
  if (!timestamp) return ''
  return new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-US', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(timestamp))
}

/** Kurzes Datum für die kompakte Stats-Zeile, z. B. „24.04.2005“. */
export function formatShortDate (timestamp: number | undefined, lang: Language): string {
  if (!timestamp) return ''
  return new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-US', {
    dateStyle: 'medium'
  }).format(new Date(timestamp))
}

/** Bitrate in kbit/s, z. B. „201 kbit/s“. */
export function formatBitrate (tbr: number | undefined): string {
  if (!tbr) return ''
  const value = Math.round(tbr)
  return `${value} kbit/s`
}

/** Like-Ratio (0–5) als Prozentwert des positiven Anteils. */
export function formatRating (rating: number | undefined, lang: Language): string {
  if (!rating) return ''
  return `${new Intl.NumberFormat(lang === 'de' ? 'de-DE' : 'en-US', {
    maximumFractionDigits: 1
  }).format(rating)} / 5`
}

export function formatDate (timestamp: number, lang: Language): string {
  if (!timestamp) return ''
  return new Intl.DateTimeFormat(lang === 'de' ? 'de-DE' : 'en-US', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(timestamp))
}

/** Entfernt die Electron-IPC-Präfixe aus Fehlermeldungen. */
export function errorMessage (error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error)
  return raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '')
}
