import type { Api } from '../../../shared/types'
import { api as electronApi } from './electron'
import { webApi } from './web'

/**
 * Die Renderer-Oberfläche spricht immer dieselbe `Api`-Schnittstelle.
 *
 * In der Desktop-App liefert der Preload-Bridge (`window.api`) die IPC-
 * Implementierung; im Browser (GitHub Pages) greift die reine Web-Version,
 * die Metadaten per oEmbed lädt und Einstellungen in `localStorage` hält.
 */
const isWeb = typeof window === 'undefined' || typeof window.api === 'undefined'

export const api: Api = isWeb ? webApi : electronApi
export { isWeb }
