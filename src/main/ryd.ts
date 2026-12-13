/**
 * Return-YouTube-Dislike-API.
 *
 * YouTube liefert seit Ende 2021 keine öffentlichen Dislikes mehr. Die
 * Gemeinschaftsdatenbank `returnyoutubedislikeapi.com` schätzt sie über
 * den alten Stand plus Rückmelde-Daten und braucht nur die Video-ID.
 * Alle Anfragen sind fehlertolerant: bei Timeout oder Fehler gibt es
 * einfach keine Dislikes.
 */

export interface RydVotes {
  /** Geschätzte Dislikes. */
  dislikes: number
  /** Like-Ratio 0–5 (1 = nur Dislikes, 5 = nur Likes). */
  rating: number
}

const TIMEOUT_MS = 2500
const CACHE_TTL_MS = 30 * 60 * 1000
const CACHE_MAX = 64

const cache = new Map<string, { votes: RydVotes; at: number }>()

/** Zieht die 11-stellige YouTube-Video-ID aus einer URL, sonst null. */
export function youtubeVideoId (url: string): string | null {
  try {
    const parsed = new URL(url.trim())
    const host = parsed.hostname.replace(/^(www|m|music)\./, '')
    let id = ''
    if (host === 'youtu.be') {
      id = parsed.pathname.slice(1)
    } else if (host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com') {
      if (parsed.pathname === '/watch') {
        id = parsed.searchParams.get('v') ?? ''
      } else {
        const match = parsed.pathname.match(/^\/(?:shorts|embed|live|v)\/([\w-]{11})/)
        if (match) id = match[1]
      }
    }
    return /^[\w-]{11}$/.test(id) ? id : null
  } catch {
    return null
  }
}

/** Holt geschätzte Dislikes; null, wenn nicht verfügbar oder kein YouTube-Video. */
export async function fetchRydVotes (videoId: string): Promise<RydVotes | null> {
  if (!/^[\w-]{11}$/.test(videoId)) return null

  const cached = cache.get(videoId)
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.votes

  try {
    const controller = new AbortController()
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
    const response = await fetch(
      `https://returnyoutubedislikeapi.com/votes?videoId=${encodeURIComponent(videoId)}`,
      { signal: controller.signal }
    )
    clearTimeout(timer)
    if (!response.ok) return null

    const json = (await response.json()) as Record<string, unknown>
    if (json['deleted'] === true) return null
    const dislikes = Number(json['dislikes'])
    const rating = Number(json['rating'])
    if (!Number.isFinite(dislikes)) return null

    const votes: RydVotes = {
      dislikes,
      rating: Number.isFinite(rating) ? rating : 0
    }
    if (cache.size >= CACHE_MAX) cache.clear()
    cache.set(videoId, { votes, at: Date.now() })
    return votes
  } catch {
    return null
  }
}
