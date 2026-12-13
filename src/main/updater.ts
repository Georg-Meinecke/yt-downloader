import { app } from 'electron'
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { EventEmitter } from 'node:events'
import fs from 'node:fs'
import path from 'node:path'
import { Readable } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import type { Settings, UpdateState } from '../shared/types'

/**
 * Schlanker App-Updater für die NSIS-Installation.
 *
 * Die installierte App liest `latest.json` aus einem Update-Ordner (oder einer
 * http(s)-URL), vergleicht die Version und startet den neuen Installer still mit
 * `--updated /S --force-run`. Dadurch bleiben Einstellungen und Verlauf erhalten.
 */

interface UpdateFeed {
  version: string
  file?: string
  path?: string
  url?: string
  size?: number
  sha512?: string
  releasedAt?: number
}

type Notice = { key: string; vars?: Record<string, string | number> }

const CHECK_INTERVAL = 60 * 1000
const FOCUS_MIN_INTERVAL = 15 * 1000
const AUTO_INSTALL_DELAY = 4000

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

export class AppUpdater extends EventEmitter {
  private state: UpdateState
  private feed: UpdateFeed | null = null
  private installerPath: string | null = null
  private polling: NodeJS.Timeout | null = null
  private installTimer: NodeJS.Timeout | null = null
  private checking = false
  private installing = false
  private waitingNotified = false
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

  private baseState (): UpdateState {
    const source = this.resolveSource()
    const autoInstall = this.getSettings().autoInstallUpdates
    const base: UpdateState = {
      phase: 'idle',
      currentVersion: app.getVersion(),
      latestVersion: null,
      source,
      autoInstall,
      canInstall: false
    }

    if (!app.isPackaged) {
      return { ...base, phase: 'disabled', disabledReason: 'dev' }
    }
    if (process.env['PORTABLE_EXECUTABLE_DIR']) {
      return { ...base, phase: 'disabled', disabledReason: 'portable' }
    }
    if (process.platform !== 'win32') {
      return { ...base, phase: 'disabled', disabledReason: 'platform' }
    }
    // Nur echte Installationen aktualisieren (nicht dist/win-unpacked).
    if (!fs.existsSync(path.join(path.dirname(app.getPath('exe')), 'Uninstall YT Downloader.exe'))) {
      return { ...base, phase: 'disabled', disabledReason: 'dev' }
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
      this.installerPath = null
      this.lastCheckAt = 0
      if (!wasDisabled) void this.check(true)
    } else if (this.state.phase === 'available' || this.state.phase === 'ready') {
      this.maybeAutoInstall()
    }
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

      if (isNewer(feed.version, app.getVersion())) {
        this.setState({
          phase: 'available',
          latestVersion: feed.version,
          canInstall: true,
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
      const installer = await this.prepareInstaller()
      this.installerPath = installer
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
    } catch (err) {
      this.installing = false
      const message = err instanceof Error ? err.message : String(err)
      this.setState({ phase: 'error', error: message, canInstall: true })
      this.installerPath = null
    }

    return this.getState()
  }

  private async readFeed (): Promise<UpdateFeed | null> {
    const source = this.resolveSource()

    if (isRemote(source)) {
      const url = joinUrl(source, 'latest.json')
      const response = await fetch(url, {
        cache: 'no-store',
        signal: AbortSignal.timeout(15000)
      })
      if (!response.ok) throw new Error(`HTTP ${response.status} bei ${url}`)
      return (await response.json()) as UpdateFeed
    }

    const file = path.join(source, 'latest.json')
    if (!fs.existsSync(file)) return null
    const raw = fs.readFileSync(file, 'utf8')
    return JSON.parse(raw) as UpdateFeed
  }

  private resolveInstaller (feed: UpdateFeed): { remote: boolean; target: string } {
    const source = this.resolveSource()

    if (feed.path && path.isAbsolute(feed.path) && fs.existsSync(feed.path)) {
      return { remote: false, target: feed.path }
    }

    if (feed.url) {
      return {
        remote: isRemote(feed.url),
        target: isRemote(feed.url) ? feed.url : path.resolve(source, feed.url)
      }
    }

    if (feed.file) {
      if (isRemote(source)) {
        return { remote: true, target: joinUrl(source, feed.file) }
      }
      return { remote: false, target: path.resolve(source, feed.file) }
    }

    throw new Error('latest.json enthält keine Installer-Datei.')
  }

  private async prepareInstaller (): Promise<string> {
    if (!this.feed) throw new Error('Keine Update-Informationen vorhanden.')
    if (this.installerPath && fs.existsSync(this.installerPath)) return this.installerPath

    const resolved = this.resolveInstaller(this.feed)
    const target = resolved.remote
      ? await this.downloadInstaller(resolved.target, this.feed)
      : resolved.target

    if (!fs.existsSync(target)) {
      throw new Error(`Update-Datei nicht gefunden: ${target}`)
    }

    await this.verify(target, this.feed)
    this.installerPath = target
    return target
  }

  private async downloadInstaller (url: string, feed: UpdateFeed): Promise<string> {
    const dir = path.join(app.getPath('temp'), 'yt-downloader-updates')
    fs.mkdirSync(dir, { recursive: true })
    const name = feed.file ? path.basename(feed.file) : `YT-Downloader-${feed.version}-setup.exe`
    const target = path.join(dir, name)

    this.setState({ phase: 'downloading', progress: 0, canInstall: false })
    const response = await fetch(url, { signal: AbortSignal.timeout(15 * 60 * 1000) })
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

  private async verify (file: string, feed: UpdateFeed): Promise<void> {
    if (typeof feed.size === 'number' && feed.size > 0) {
      const stat = fs.statSync(file)
      if (stat.size !== feed.size) {
        throw new Error(`Update-Datei unvollständig (${stat.size} statt ${feed.size} Bytes).`)
      }
    }

    if (feed.sha512) {
      const hash = createHash('sha512')
      await new Promise<void>((resolve, reject) => {
        const stream = fs.createReadStream(file)
        stream.on('data', (chunk) => hash.update(chunk))
        stream.on('error', reject)
        stream.on('end', () => resolve())
      })
      const digest = hash.digest('hex').toLowerCase()
      if (digest !== feed.sha512.toLowerCase()) {
        throw new Error('Prüfsumme des Updates stimmt nicht.')
      }
    }
  }
}
