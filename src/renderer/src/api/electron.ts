import type { Api } from '../../../shared/types'

/**
 * Bricht die bestehende Electron-Kommunikation (Preload → IPC) nur mit
 * einem Import um. Das Verhalten der Desktop-App bleibt unverändert.
 */
export const api: Api = window.api
