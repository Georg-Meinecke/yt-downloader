import type { Api } from '../../shared/types'

declare global {
  interface Window {
    api: Api
  }

  interface ImportMetaEnv {
    /** Wird beim Web-Build aus package.json injiziert. */
    readonly VITE_APP_VERSION?: string
  }
}

export {}
