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
