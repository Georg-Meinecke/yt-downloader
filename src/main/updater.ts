import { app, shell } from 'electron'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { Settings, UpdateInstallMode, UpdateState } from '../shared/types'
import { describeFetchError, fetchRetry } from './http'
import { platformKey } from './platform'

/**
 * Plattformübergreifender App-Updater.
 *
 * Die installierte App liest `latest.json` aus einem Update-Ordner (oder einer
 * http(s)-URL), vergleicht die Version und installiert je nach Plattform:
 *
 *  - Windows (NSIS): stiller Installer `--updated /S --force-run`.
 *  - Linux (AppImage): neue Datei ersetzt die laufende, danach Neustart.
 *  - macOS: DMG herunterladen und öffnen – die App wird ins Programme-
 *    Verzeichnis gezogen (ohne Signatur kein stilles Ersetzen).
 *  - sonst (.deb): Release-Seite im Browser öffnen.
 *
 * Der Feed kann pro Plattform Einträge unter `platforms` führen; ältere Feeds
 * (nur Windows) werden über die Top-Level-Felder weiter verstanden.
 */

interface UpdateAsset {
  kind?: UpdateInstallMode
  file?: string
  url?: string
  path?: string
  size?: number
  sha512?: string
}

interface UpdateFeed {
  version: string
  file?: string
  path?: string
  url?: string
  size?: number
  sha512?: string
  releasedAt?: number
  notes?: string
  /** Seite des Releases (für manuelle Installationen). */
  page?: string
  platforms?: Record<string, UpdateAsset>
}

type Notice = { key: string; vars?: Record<string, string | number> }

const CHECK_INTERVAL = 60 * 1000
const FOCUS_MIN_INTERVAL = 15 * 1000
const AUTO_INSTALL_DELAY = 4000

/** Release-Seite als Fallback, wenn der Feed keine angibt. */
const DEFAULT_RELEASE_PAGE = 'https://github.com/Georg-Meinecke/yt-downloader/releases/latest'

function parseVersion (value: string): number[] {
  return value
    .trim()
    .replace(/^v/i, '')
    .split(/[.+-]/)
    .slice(0, 3)
    .map((part) => {
      const num = Number.parseInt(part, 10)
      return Number.isFinite(num) ? num : 0
    })
}

function isNewer (candidate: string, current: string): boolean {
  const a = parseVersion(candidate)
  const b = parseVersion(current)
  for (let i = 0; i < 3; i += 1) {
    const left = a[i] ?? 0
    const right = b[i] ?? 0
    if (left > right) return true
    if (left < right) return false
  }
  return false
}

function isRemote (source: string): boolean {
  return /^https?:\/\//i.test(source)
}

function joinUrl (base: string, file: string): string {
  return new URL(file, base.endsWith('/') ? base : `${base}/`).toString()
}

/** Einfaches Quoting für den Update-Shell-Helfer unter Linux/macOS. */
function shq (value: string): string {
  return `"${value.replace(/([\\"`$])/g, '\\$1')}"`
}

export class AppUpdater extends EventEmitter {
  private state: UpdateState
  private feed: UpdateFeed | null = null
  private asset: UpdateAsset | null = null
  private installerPath: string | null = null
  private polling: NodeJS.Timeout | null = null
  private installTimer: NodeJS.Timeout | null = null
  private checking = false
  private installing = false
  private waitingNotified = false
  /** Verhindert, dass das DMG nach dem Öffnen erneut geladen wird. */
  private dmgHandled = false
  private lastCheckAt = 0
  private lastProgressAt = 0

  constructor (
    private readonly getSettings: () => Settings,
    private readonly isBusy: () => boolean
  ) {
    super()
    this.state = this.baseState()
  }

  private resolveSource (): string {
    const custom = this.getSettings().updateSource.trim()
    return custom || path.join(app.getPath('userData'), 'updates')
  }

  /** Wie Updates auf dieser Plattform installiert werden. */
  private defaultMode (): UpdateInstallMode {
    if (process.platform === 'win32') return 'silent'
    if (process.platform === 'darwin') return 'dmg'
    return process.env['APPIMAGE'] ? 'appimage' : 'manual'
  }

  private baseState (): UpdateState {
    const source = this.resolveSource()
    const autoInstall = this.getSettings().autoInstallUpdates
    const base: UpdateState = {
      phase: 'idle',
      currentVersion: app.getVersion(),
      latestVersion: null,
      source,
      autoInstall,
      canInstall: false,
      installMode: this.defaultMode()
    }

    if (!app.isPackaged) {
      return { ...base, phase: 'disabled', disabledReason: 'dev' }
    }
    if (process.env['PORTABLE_EXECUTABLE_DIR']) {
      return { ...base, phase: 'disabled', disabledReason: 'portable' }
    }
    if (process.platform === 'win32') {
      // Nur echte Installationen aktualisieren (nicht dist/win-unpacked).
      const uninstaller = path.join(path.dirname(app.getPath('exe')), 'Uninstall YT Downloader.exe')
      if (!fs.existsSync(uninstaller)) {
        return { ...base, phase: 'disabled', disabledReason: 'dev' }
      }
    }
    return base
  }

  private setState (patch: Partial<UpdateState>): void {
    this.state = {
      ...this.state,
      ...patch,
      currentVersion: app.getVersion(),
      source: this.resolveSource(),
      autoInstall: this.getSettings().autoInstallUpdates
    }
    this.emit('update', this.getState())
  }

  private notice (key: string, vars?: Record<string, string | number>): void {
    this.emit('notice', { key, vars } satisfies Notice)
  }

  getState (): UpdateState {
    return { ...this.state }
  }

  getSourceDir (): string | null {
    const source = this.resolveSource()
    return isRemote(source) ? null : source
  }

  /** Startet die zyklische Prüfung. */
  init (): void {
    this.state = this.baseState()
    if (this.state.phase === 'disabled') return
    if (this.polling) clearInterval(this.polling)
    this.polling = setInterval(() => {
      void this.check(false)
    }, CHECK_INTERVAL)
  }

  /** Nach Einstellungsänderungen (Quelle / Auto-Installation). */
  configure (): void {
    const wasDisabled = this.state.phase === 'disabled'
    const sourceChanged = this.state.source !== this.resolveSource()
    if (sourceChanged || !this.getSettings().autoInstallUpdates) {
      if (this.installTimer) {
        clearTimeout(this.installTimer)
        this.installTimer = null
      }
      this.waitingNotified = false
    }
    this.setState({
      ...(wasDisabled ? this.baseState() : {}),
      ...(sourceChanged
        ? { phase: 'idle', latestVersion: null, canInstall: false, error: undefined }
        : {})
    })
    if (sourceChanged) {
      this.feed = null
      this.asset = null
      this.installerPath = null
      this.dmgHandled = false
      this.lastCheckAt = 0
      if (!wasDisabled) void this.check(true)
    } else if (this.state.phase === 'available' || this.state.phase === 'ready') {
      this.maybeAutoInstall()
    }
  }

  /** Liefert den Feed-Eintrag für diese Plattform (inkl. Alt-Feeds ohne Mappe). */
  private resolveAsset (feed: UpdateFeed): UpdateAsset | null {
    const platform = feed.platforms?.[platformKey()]
    if (platform) return platform
    // Abwärtskompatibilität: Feeds bis 1.5.0 führen nur Windows (Top-Level).
    if (process.platform === 'win32' && feed.file) {
      return {
        kind: 'silent',
        file: feed.file,
        url: feed.url,
        path: feed.path,
        size: typeof feed.size === 'number' ? feed.size : undefined,
        sha512: typeof feed.sha512 === 'string' ? feed.sha512 : undefined
      }
    }
    return null
  }

  async check (manual: boolean): Promise<UpdateState> {
    const disabled = this.state.phase === 'disabled'
    if (disabled || this.installing) return this.getState()
    if (this.checking) return this.getState()
    if (!manual && Date.now() - this.lastCheckAt < FOCUS_MIN_INTERVAL) return this.getState()

    this.checking = true
    this.lastCheckAt = Date.now()
    this.setState({ phase: 'checking', error: undefined })

    try {
      const feed = await this.readFeed()
      this.feed = feed
      this.asset = null
      this.installerPath = null

      if (!feed || !feed.version) {
        this.setState(
          manual
            ? {
                phase: 'error',
                error: 'Keine Update-Datei (latest.json) in der Update-Quelle gefunden.',
                latestVersion: null,
                canInstall: false
              }
            : { phase: 'idle', latestVersion: null, canInstall: false }
        )
        return this.getState()
      }

      const asset = this.resolveAsset(feed)
      if (!asset) {
        this.setState(
          manual
            ? {
                phase: 'error',
                error: 'Für dieses Betriebssystem ist im Update noch keine Datei hinterlegt.',
                latestVersion: feed.version,
                canInstall: false
              }
            : { phase: 'idle', latestVersion: null, canInstall: false }
        )
        return this.getState()
      }

      const mode = asset.kind ?? this.defaultMode()
      this.asset = asset

      if (isNewer(feed.version, app.getVersion())) {
        this.dmgHandled = false
        this.setState({
          phase: 'available',
          latestVersion: feed.version,
          canInstall: true,
          installMode: mode,
          progress: undefined,
          checkedAt: Date.now()
        })
        if (this.getSettings().autoInstallUpdates) this.maybeAutoInstall()
      } else {
        this.setState({
          phase: 'up-to-date',
          latestVersion: feed.version,
          canInstall: false,
          progress: undefined,
          checkedAt: Date.now()
        })
      }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.setState({
        phase: 'error',
        error: message,
        canInstall: false,
        checkedAt: Date.now()
      })
    } finally {
      this.checking = false
    }

    return this.getState()
  }

  /** Wird aufgerufen, wenn ein Download/Konvertierung fertig wurde. */
  notifyIdle (): void {
    if (this.state.phase === 'available' || this.state.phase === 'ready') {
      this.maybeAutoInstall()
    }
  }

  private maybeAutoInstall (): void {
    if (!this.getSettings().autoInstallUpdates) return
    if (this.installing || this.installTimer) return
    if (this.state.phase !== 'available' && this.state.phase !== 'ready') return
    // Manuelle Installationen (z. B. .deb) starten nie von selbst.
    if ((this.state.installMode ?? this.defaultMode()) === 'manual') return
    // Das DMG wurde schon geöffnet – nicht sofort erneut laden.
    if (this.dmgHandled) return

    if (this.isBusy()) {
      if (!this.waitingNotified) {
        this.waitingNotified = true
        this.notice('update.noticeWaiting')
      }
      return
    }

    this.waitingNotified = false
    this.notice('update.noticeInstalling', {
      version: this.feed?.version ?? this.state.latestVersion ?? ''
    })
    this.installTimer = setTimeout(() => {
      this.installTimer = null
      if (this.isBusy()) {
        this.waitingNotified = true
        this.notice('update.noticeWaiting')
        return
      }
      void this.install(false)
    }, AUTO_INSTALL_DELAY)
  }

  async install (manual = true): Promise<UpdateState> {
    if (!manual && !this.getSettings().autoInstallUpdates) return this.getState()
    if (this.installing) return this.getState()
    if (this.state.phase === 'disabled') return this.getState()
    if (!this.feed) {
      const state = await this.check(true)
      if (!this.feed) return state
    }
    if (this.isBusy()) {
      if (!this.waitingNotified) {
        this.waitingNotified = true
        this.notice('update.noticeWaiting')
      }
      return this.getState()
    }
    this.waitingNotified = false
    if (this.installTimer) {
      clearTimeout(this.installTimer)
      this.installTimer = null
    }

    this.installing = true
    this.setState({ phase: 'installing', progress: undefined, error: undefined })

    try {
      let mode = this.state.installMode ?? this.defaultMode()

      // AppImage: Ersetzen nur, wenn der Ordner beschreibbar ist.
      if (mode === 'appimage' && !this.appImageWritable()) mode = 'manual'

      if (mode === 'manual') {
        const page = this.releasePage()
        if (isRemote(page)) await shell.openExternal(page)
        else await shell.openPath(page)
        this.installing = false
        this.notice('update.noticeOpened')
        this.setState({ phase: 'available', canInstall: true })
        return this.getState()
      }

      const installer = await this.prepareInstaller()
      this.installerPath = installer

      if (mode === 'silent') {
        // `--updated` übernimmt den vorhandenen Installationsordner aus der Registry.
        // `/D=` wird bewusst nicht gesetzt, weil NSIS es ohne Anführungszeichen erwartet.
        const args = ['--updated', '/S', '--force-run']
        const child = spawn(installer, args, {
          detached: true,
          stdio: 'ignore',
          windowsHide: true
        })
        child.unref()
        await new Promise<void>((resolve, reject) => {
          child.once('spawn', () => resolve())
          child.once('error', reject)
        })
        this.notice('update.noticeStarted', {
          version: this.feed?.version ?? this.state.latestVersion ?? ''
        })
        setTimeout(() => app.quit(), 800)
        return this.getState()
      }

      if (mode === 'appimage') {
        this.startAppImageUpdate(installer)
        this.notice('update.noticeReplaced', {
          version: this.feed?.version ?? this.state.latestVersion ?? ''
        })
        setTimeout(() => app.quit(), 800)
        return this.getState()
      }

      // macOS: DMG öffnen, die App wird von Hand ins Programme-Verzeichnis gezogen.
      const openError = await shell.openPath(installer)
      if (openError) throw new Error(openError)
      this.dmgHandled = true
      this.notice('update.noticeDmg', {
        version: this.feed?.version ?? this.state.latestVersion ?? ''
      })
      this.setState({ phase: 'ready', progress: 100, canInstall: false })
      return this.getState()
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      this.setState({ phase: 'error', error: message, canInstall: true })
      this.installerPath = null
    } finally {
      if (this.installing) this.installing = false
    }

    return this.getState()
  }

  private releasePage (): string {
    const page = this.feed?.page
    if (page) return page
    const source = this.resolveSource()
    if (/github\.com\/[^/]+\/[^/]+\/releases\//i.test(source)) {
      return source.replace(/\/releases\/.*$/i, '/releases/latest')
    }
    return DEFAULT_RELEASE_PAGE
  }

  private appImageWritable (): boolean {
    const appImage = process.env['APPIMAGE']
    if (!appImage) return false
    try {
      fs.accessSync(path.dirname(appImage), fs.constants.W_OK)
      return true
    } catch {
      return false
    }
  }

  /**
   * Startet einen Helfer, der auf das Ende der App wartet, die neue AppImage
   * über die alte legt, die Datei ausführberechtigt macht und die App neu
   * startet.
   */
  private startAppImageUpdate (downloaded: string): void {
    const appImage = process.env['APPIMAGE']
    if (!appImage) throw new Error('APPIMAGE-Umgebungsvariable fehlt.')

    const script = [
      '#!/bin/sh',
      `while kill -0 ${process.pid} 2>/dev/null; do sleep 0.5; done`,
      'sleep 0.5',
      `APP=${shq(appImage)}`,
      `NEW=${shq(downloaded)}`,
      'TMP="$APP.new"',
      'cp -f "$NEW" "$TMP" || exit 1',
      'chmod +x "$TMP" || exit 1',
      'mv -f "$TMP" "$APP" || exit 1',
      'rm -f "$NEW"',
      '"$APP" >/dev/null 2>&1 &',
      'exit 0',
      ''
    ].join('\n')

    const helper = path.join(app.getPath('temp'), 'yt-downloader-update.sh')
    fs.writeFileSync(helper, script, { encoding: 'utf8', mode: 0o755 })
    const child = spawn('sh', [helper], { detached: true, stdio: 'ignore' })
    child.unref()
  }

  private async readFeed (): Promise<UpdateFeed | null> {
    const source = this.resolveSource()

    if (isRemote(source)) {
      const url = joinUrl(source, 'latest.json')
      try {
        const response = await fetchRetry(url, { cache: 'no-store' }, 15000)
        if (!response.ok) throw new Error(`HTTP ${response.status} bei ${url}`)
        return (await response.json()) as UpdateFeed
      } catch (err) {
        throw new Error(`Update-Quelle nicht erreichbar: ${describeFetchError(err)}`)
      }
    }

    const file = path.join(source, 'latest.json')
    if (!fs.existsSync(file)) return null
    const raw = fs.readFileSync(file, 'utf8')
    return JSON.parse(raw) as UpdateFeed
  }

  private resolveInstaller (): { remote: boolean; target: string } {
    const source = this.resolveSource()
    const asset = this.asset
    const feed = this.feed
    if (!asset && !feed) throw new Error('Keine Update-Informationen vorhanden.')

    const localPath = asset?.path ?? feed?.path
    if (localPath && path.isAbsolute(localPath) && fs.existsSync(localPath)) {
      return { remote: false, target: localPath }
    }

    const url = asset?.url ?? feed?.url
    if (url) {
      return {
        remote: isRemote(url),
        target: isRemote(url) ? url : path.resolve(source, url)
      }
    }

    const file = asset?.file ?? feed?.file
    if (file) {
      if (isRemote(source)) return { remote: true, target: joinUrl(source, file) }
      return { remote: false, target: path.resolve(source, file) }
    }

    throw new Error('latest.json enthält keine Update-Datei.')
  }

  private async prepareInstaller (): Promise<string> {
    if (!this.feed) throw new Error('Keine Update-Informationen vorhanden.')
    if (this.installerPath && fs.existsSync(this.installerPath)) return this.installerPath

    const resolved = this.resolveInstaller()
    const target = resolved.remote
      ? await this.downloadUpdate(resolved.target)
      : resolved.target

    if (!fs.existsSync(target)) {
      throw new Error(`Update-Datei nicht gefunden: ${target}`)
    }

    await this.verify(target)
    this.installerPath = target
    return target
  }

  private async downloadUpdate (url: string): Promise<string> {
    const dir = path.join(app.getPath('temp'), 'yt-downloader-updates')
    fs.mkdirSync(dir, { recursive: true })
    const name =
      this.asset?.file ?? this.feed?.file ?? `YT-Downloader-${this.state.latestVersion ?? ''}`
    const target = path.join(dir, path.basename(name))

    this.setState({ phase: 'downloading', progress: 0, canInstall: false })
    const response = await fetchRetry(url, {}, 15 * 60 * 1000, 3)
    if (!response.ok || !response.body) {
      throw new Error(`HTTP ${response.status} beim Herunterladen des Updates`)
    }

    const total = Number(response.headers.get('content-length') ?? 0)
    let received = 0

    const body = Readable.fromWeb(response.body as never)
    body.on('data', (chunk: Buffer) => {
      received += chunk.length
      if (!total) return
      const now = Date.now()
      if (now - this.lastProgressAt < 250) return
      this.lastProgressAt = now
      this.setState({ progress: Math.min(99, Math.round((received / total) * 100)) })
    })

    await pipeline(body, fs.createWriteStream(target))
    this.setState({ phase: 'ready', progress: 100, canInstall: true })
    return target
  }

  private async verify (file: string): Promise<void> {
    const size = this.asset?.size ?? this.feed?.size
    const sha512 = this.asset?.sha512 ?? this.feed?.sha512

    if (typeof size === 'number' && size > 0) {
      const stat = fs.statSync(file)
      if (stat.size !== size) {
        throw new Error(`Update-Datei unvollständig (${stat.size} statt ${size} Bytes).`)
      }
    }

    if (typeof sha512 === 'string' && sha512) {
      const hash = createHash('sha512')
      await new Promise<void>((resolve, reject) => {
        const stream = fs.createReadStream(file)
        stream.on('data', (chunk) => hash.update(chunk))
        stream.on('error', reject)
        stream.on('end', () => resolve())
      })
      const digest = hash.digest('hex').toLowerCase()
      if (digest !== sha512.toLowerCase()) {
        throw new Error('Prüfsumme des Updates stimmt nicht.')
      }
    }
  }
}
