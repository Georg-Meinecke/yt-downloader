/**
 * Shared URL helpers for the desktop app and the web version.
 *
 * `parseUrlList` turns text from the clipboard, a text file or a drag-and-drop
 * into a list of unique links (batch downloads). `canonicalUrlKey` returns a
 * stable key for a video so duplicate downloads can be detected (archive).
 */

/** Parameters that do not change the identity of a video. */
const TRACKING_PARAMS = new Set([
  'si',
  'feature',
  'pp',
  't',
  'index',
  'start',
  'ab_channel',
  'utm_source',
  'utm_medium',
  'utm_campaign',
  'utm_term',
  'utm_content',
  'fbclid',
  'gclid',
  'igshid',
  'mc_cid',
  'mc_eid',
  'ref',
  'spm'
])

/** Extracts a YouTube video id from a URL, or `null`. */
function youtubeVideoId (url: URL): string | null {
  const host = url.hostname.replace(/^www\./i, '')
  if (host === 'youtu.be') {
    const id = url.pathname.split('/').filter(Boolean)[0]
    return id || null
  }
  if (!/(^|\.)youtube\.com$/i.test(host)) return null
  const fromQuery = url.searchParams.get('v')
  if (fromQuery) return fromQuery
  const match = url.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{6,})/)
  return match ? match[1] : null
}

/**
 * Stable key for a video.
 *
 * YouTube URLs are compared by their video id (even when they come from a
 * playlist or carry tracking parameters); other links use host, path and the
 * cleaned query string.
 */
export function canonicalUrlKey (raw: string): string {
  let value = raw.trim()
  if (!value) return ''
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`
  let url: URL
  try {
    url = new URL(value)
  } catch {
    return value.toLowerCase()
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return ''

  const id = youtubeVideoId(url)
  if (id) return `yt:${id}`

  // Drop tracking parameters and sort the rest for a stable comparison.
  const params = [...url.searchParams.entries()]
    .filter(([key]) => !TRACKING_PARAMS.has(key.toLowerCase()) && !key.toLowerCase().startsWith('utm_'))
    .sort(([a], [b]) => a.localeCompare(b))
  const query = params
    .map(([key, val]) => `${encodeURIComponent(key)}=${encodeURIComponent(val)}`)
    .join('&')
  const host = url.hostname.toLowerCase().replace(/^www\./, '')
  return `url:${host}${url.pathname.replace(/\/+$/, '')}${query ? `?${query}` : ''}`
}

/** Removes punctuation and brackets that come along when copying. */
function cleanToken (token: string): string {
  return token.replace(/^[("'`<\[]+/, '').replace(/[)'"`>\],.;:!?]+$/, '')
}

/**
 * Splits a text into a list of unique HTTP(S) links.
 *
 * Accepts line, comma and space separation, links without `https://` and the
 * well-known YouTube hosts without a protocol. Duplicate videos (same id)
 * appear only once.
 */
export function parseUrlList (text: string): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of text.split(/[\s,;]+/)) {
    const token = cleanToken(raw)
    if (!token) continue
    let value = token
    if (/^(?:www\.|youtube\.com|youtu\.be|m\.youtube\.com|music\.youtube\.com)/i.test(value)) {
      value = `https://${value}`
    }
    if (!/^https?:\/\//i.test(value)) continue
    let url: URL
    try {
      url = new URL(value)
    } catch {
      continue
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') continue
    const key = canonicalUrlKey(url.toString())
    if (!key || seen.has(key)) continue
    seen.add(key)
    result.push(url.toString())
  }
  return result
}
