/**
 * `fetch` mit Timeout.
 *
 * Electron's `fetch` nutzt den Chromium-Netzwerkstack; `AbortSignal.timeout`
 * (Node/undici) wird dort nicht zuverlässig unterstützt – deshalb ein eigener
 * AbortController, dessen Signal der Chromium-Stack kennt.
 */
export async function fetchWithTimeout (
  url: string,
  init: RequestInit = {},
  timeoutMs = 30000
): Promise<Response> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  try {
    return await fetch(url, { ...init, signal: controller.signal })
  } finally {
    clearTimeout(timer)
  }
}

/**
 * Wie `fetchWithTimeout`, aber mit einigen Versuchen.
 *
 * Einzelne Verbindungen brechen gelegentlich ab („fetch failed“); für
 * Update-Prüfungen und Downloads ist ein kurzer Wiederholungsversuch besser
 * als eine sofortige Fehlermeldung.
 */
export async function fetchRetry (
  url: string,
  init: RequestInit = {},
  timeoutMs = 30000,
  attempts = 3
): Promise<Response> {
  let lastError: unknown = null
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await fetchWithTimeout(url, init, timeoutMs)
      // 4xx lohnt kein Wiederholen, 5xx und Abbrüche schon.
      if (response.ok || response.status < 500) return response
      lastError = new Error(`HTTP ${response.status} bei ${url}`)
    } catch (err) {
      lastError = err
    }
    if (attempt < attempts - 1) {
      await new Promise((resolve) => setTimeout(resolve, 750 * (attempt + 1)))
    }
  }
  throw lastError
}

/** Meldet auch die Ursache eines fetch-Fehlers (z. B. „connect ETIMEDOUT“). */
export function describeFetchError (err: unknown): string {
  const message = err instanceof Error ? err.message : String(err)
  const cause = err instanceof Error && err.cause instanceof Error ? err.cause.message : ''
  return cause ? `${message} (${cause})` : message
}
