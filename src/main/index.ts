import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeTheme,
  shell
} from 'electron'
import path from 'node:path'
import fs from 'node:fs'
import os from 'node:os'
import { resolveBinaries, binaryPaths, repairBinaries } from './binaries'
import { toolFile } from './platform'
import { SettingsStore, themeBackground } from './settings'
import { HistoryStore } from './history'
import { ArchiveStore } from './archive'
import { DownloadManager } from './manager'
import { ConvertManager } from './converter'
import { AppUpdater } from './updater'
import { probeMedia } from './ffprobe'
import { fetchVideoInfo, runYtDlp } from './ytdlp'
import { translate } from '../shared/i18n'
import { profileFromSettings } from '../shared/profile'
import type {
  AppState,
  BinInfo,
  ConvertJob,
  ConvertRequest,
  DownloadRequest,
  Job,
  Language,
  PlaylistMode,
  ProbeResult,
  RepairProgress,
  RepairResult,
  Settings,
  UpdateResult,
  UpdateState,
  VideoInfo
} from '../shared/types'

let mainWindow: BrowserWindow | null = null
let settingsStore: SettingsStore
let historyStore: HistoryStore
let archiveStore: ArchiveStore
let manager: DownloadManager
let converter: ConvertManager
let updater: AppUpdater
let bins: BinInfo

const AUTO_UPDATE_INTERVAL = 24 * 60 * 60 * 1000

// Feste App-ID: Windows ordnet der laufenden Anwendung dadurch das korrekte
// Icon in Taskleiste/Alt-Tab zu und bildet eine eigene Gruppe (statt „Electron“).
// Dev- und Fertigversion brauchen unterschiedliche IDs, sonst gruppieren sie sich
// gegenseitig und die Taskleiste übernimmt Name und Icon des anderen Programms.
// Früh setzen (vor `ready`), damit Windows die Zuordnung von Anfang an kennt.
if (process.platform === 'win32') {
  app.setAppUserModelId(app.isPackaged ? 'com.ytdownloader.app' : 'com.ytdownloader.app.dev')
}

/**
 * Icon für Fenster und Taskleiste.
 * Installiert liegt die Datei unter `resources/` (außerhalb des asar-Archivs,
 * weil Windows sie sonst nicht lesen kann), im Dev-Modus im Repo unter `build/`.
 * macOS nutzt das Icon des App-Bundles und braucht keine Fensterangabe.
 */
function windowIcon (): string | undefined {
  const name = process.platform === 'win32' ? 'icon.ico' : 'icon.png'
  const candidates = [
    app.isPackaged ? path.join(process.resourcesPath, name) : '',
    path.join(app.getAppPath(), 'build', name)
  ].filter(Boolean)
  return candidates.find((file) => {
    try {
      return fs.existsSync(file)
    } catch {
      return false
    }
  })
}

function currentLanguage (): Language {
  return settingsStore?.get().language ?? 'en'
}

function windowBackground (): string {
  const theme = settingsStore?.get().theme ?? 'dark'
  return themeBackground(theme, !nativeTheme.shouldUseDarkColors)
}

function createWindow (): void {
  const iconPath = windowIcon()

  mainWindow = new BrowserWindow({
    width: 1120,
    height: 880,
    minWidth: 900,
    minHeight: 660,
    show: false,
    backgroundColor: windowBackground(),
    autoHideMenuBar: true,
    title: 'YT Downloader',
    icon: iconPath,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow?.show())

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    const devUrl = process.env['ELECTRON_RENDERER_URL']
    if (devUrl && url.startsWith(devUrl)) return
    event.preventDefault()
    shell.openExternal(url)
  })
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type === 'keyDown' && input.key === 'F12') {
      mainWindow?.webContents.toggleDevTools()
      event.preventDefault()
    }
  })

  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) {
    mainWindow.loadURL(devUrl)
  } else {
    mainWindow.loadFile(path.join(__dirname, '../renderer/index.html'))
  }

  mainWindow.on('closed', () => {
    mainWindow = null
  })
}

function normalizeUrl (input: string, lang: Language): string {
  let value = input.trim()
  if (!value) throw new Error(translate(lang, 'error.emptyUrl'))
  if (!/^https?:\/\//i.test(value)) value = `https://${value}`
  let parsed: URL
  try {
    parsed = new URL(value)
  } catch {
    throw new Error(translate(lang, 'error.invalidUrl'))
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error(translate(lang, 'error.invalidUrl'))
  }
  return parsed.toString()
}

function localizeThrown (err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err)
  try {
    const parsed = JSON.parse(raw) as { key?: string; vars?: Record<string, string | number> }
    if (parsed?.key) {
      return new Error(translate(currentLanguage(), parsed.key, parsed.vars))
    }
  } catch {
    /* kein JSON */
  }
  return new Error(raw)
}

function broadcastQueue (jobs: Job[]): void {
  const paused = manager.isQueuePaused()
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('queue:update', jobs, paused)
  }
}

function broadcastHistory (): void {
  const history = historyStore.list()
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('history:update', history)
  }
}

function broadcastConvert (jobs: ConvertJob[]): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('convert:update', jobs)
  }
}

function broadcastUpdate (): void {
  const state = updater.getState()
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('update:state', state)
  }
}

function getState (): AppState {
  return {
    settings: settingsStore.get(),
    jobs: manager.list(),
    history: historyStore.list(),
    convertJobs: converter.list(),
    bins,
    version: app.getVersion(),
    update: updater.getState(),
    queuePaused: manager.isQueuePaused()
  }
}

function converterBin (): { ffmpeg: string; ffprobe: string } {
  return {
    ffmpeg: bins.ffmpegPath ?? path.join(bins.binDir, toolFile('ffmpeg')),
    ffprobe: bins.ffprobePath ?? path.join(bins.binDir, toolFile('ffprobe'))
  }
}

function isBusy (): boolean {
  const active = new Set(['queued', 'downloading', 'processing'])
  return (
    manager.list().some((job) => active.has(job.status)) ||
    converter.list().some((job) => active.has(job.status))
  )
}

function registerIpc (): void {
  ipcMain.handle('app:get-state', (): AppState => getState())

  ipcMain.handle(
    'meta:fetch',
    async (_event, rawUrl: string, playlistMode: PlaylistMode): Promise<VideoInfo> => {
      try {
        const url = normalizeUrl(rawUrl, currentLanguage())
        const binPaths = binaryPaths(bins)
        return await fetchVideoInfo(
          binPaths.ytDlp,
          binPaths,
          url,
          settingsStore.get().cookiesBrowser,
          playlistMode
        )
      } catch (err) {
        throw localizeThrown(err)
      }
    }
  )

  ipcMain.handle('download:add', (_event, req: DownloadRequest): Job => {
    return manager.add({ ...req, url: normalizeUrl(req.url, currentLanguage()) })
  })

  ipcMain.handle('download:add-many', (_event, reqs: DownloadRequest[]): Job[] => {
    const lang = currentLanguage()
    return manager.addMany(reqs.map((req) => ({ ...req, url: normalizeUrl(req.url, lang) })))
  })

  ipcMain.handle('download:add-bundles', (_event, reqs: DownloadRequest[]): Job[] => {
    const lang = currentLanguage()
    return manager.addMany(reqs.map((req) => ({ ...req, url: normalizeUrl(req.url, lang) })))
  })

  ipcMain.handle('download:cancel', (_event, id: string): void => manager.cancel(id))
  ipcMain.handle('download:pause', (_event, id: string): void => manager.pause(id))
  ipcMain.handle('download:resume', (_event, id: string): void => manager.resume(id))
  ipcMain.handle('download:pause-all', (): void => manager.pauseAll())
  ipcMain.handle('download:resume-all', (): void => manager.resumeAll())
  ipcMain.handle('download:retry', (_event, id: string): void => manager.retry(id))
  ipcMain.handle('download:remove', (_event, id: string): void => manager.remove(id))
  ipcMain.handle('download:log', (_event, id: string): string => manager.getLog(id))

  ipcMain.handle('archive:check', (_event, reqs: DownloadRequest[]): string[] => {
    // Ohne Profil-Schnappschuss wuerde die Audio-Art (Bitrate) nicht zum
    // spaeteren Archiveintrag passen - deshalb hier denselben Schnappschuss
    // wie beim Einreihen verwenden.
    const current = settingsStore.get()
    const snapshot = profileFromSettings(current)
    return archiveStore.check(
      Array.isArray(reqs)
        ? reqs.map((req) => (req.profile ? req : { ...req, profile: snapshot }))
        : []
    )
  })
  ipcMain.handle('archive:clear', (): void => archiveStore.clear())

  ipcMain.handle('history:clear', (): void => {
    historyStore.clear()
    broadcastHistory()
  })

  ipcMain.handle('history:remove', (_event, id: string): void => {
    historyStore.remove(id)
    broadcastHistory()
  })

  ipcMain.handle('settings:update', (_event, patch: Partial<Settings>): Settings => {
    const settings = settingsStore.update(patch)
    if (patch.theme !== undefined) {
      mainWindow?.setBackgroundColor(windowBackground())
    }
    if (patch.saveHistory === false) {
      historyStore.clear()
      broadcastHistory()
    }
    if (patch.maxParallel !== undefined) manager.pump()
    if (patch.updateSource !== undefined || patch.autoInstallUpdates !== undefined) {
      updater.configure()
    }
    return settings
  })

  ipcMain.handle('settings:reset', (): Settings => {
    const settings = settingsStore.reset()
    settingsStore.ensureOutDir()
    mainWindow?.setBackgroundColor(windowBackground())
    manager.pump()
    updater.configure()
    return settings
  })

  ipcMain.handle('dialog:folder', async (): Promise<string | null> => {
    if (!mainWindow) return null
    const result = await dialog.showOpenDialog(mainWindow, {
      title: translate(currentLanguage(), 'dialog.chooseFolder'),
      properties: ['openDirectory', 'createDirectory'],
      defaultPath: settingsStore.get().outDir
    })
    return result.canceled ? null : result.filePaths[0] ?? null
  })

  ipcMain.handle('shell:open', async (_event, target: string): Promise<void> => {
    await shell.openPath(target)
  })

  ipcMain.handle('shell:show', (_event, target: string): void => {
    shell.showItemInFolder(target)
  })

  ipcMain.handle('app:open-data-dir', async (): Promise<void> => {
    await shell.openPath(app.getPath('userData'))
  })

  ipcMain.handle('clipboard:read', async (): Promise<string> => clipboard.readText())

  ipcMain.handle('ytdlp:update', async (): Promise<UpdateResult> => {
    const { ytDlp } = binaryPaths(bins)
    try {
      const result = await runYtDlp(ytDlp, ['-U'], { timeoutMs: 240000 })
      bins = resolveBinaries()
      settingsStore.update({ lastUpdateCheck: Date.now() })
      const output = (result.stdout + '\n' + result.stderr).trim()
      return {
        ok: bins.ok,
        version: bins.ytDlpVersion,
        message: output || translate(currentLanguage(), 'settings.updateUpToDate')
      }
    } catch (err) {
      bins = resolveBinaries()
      return {
        ok: false,
        version: bins.ytDlpVersion,
        message: err instanceof Error ? err.message : 'Update fehlgeschlagen.'
      }
    }
  })

  ipcMain.handle('binaries:repair', async (): Promise<RepairResult> => {
    const send = (progress: RepairProgress): void => {
      mainWindow?.webContents.send('binaries:progress', progress)
    }
    try {
      const result = await repairBinaries(send)
      bins = result.bins
      return result
    } catch (err) {
      bins = resolveBinaries()
      const message = err instanceof Error ? err.message : String(err)
      return { ok: false, repaired: [], failed: [{ file: 'unbekannt', error: message }], bins }
    }
  })

  ipcMain.handle('convert:choose-files', async (): Promise<string[]> => {
    if (!mainWindow) return []
    const result = await dialog.showOpenDialog(mainWindow, {
      title: translate(currentLanguage(), 'conv.chooseFiles'),
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Medien',
          extensions: [
            'mp4', 'mkv', 'mov', 'webm', 'avi', 'm4v', 'wmv', 'flv', 'ts',
            'mp3', 'm4a', 'wav', 'flac', 'ogg', 'opus', 'aac', 'wma',
            'jpg', 'jpeg', 'png', 'webp', 'bmp', 'gif', 'tif', 'tiff'
          ]
        },
        { name: 'Alle Dateien', extensions: ['*'] }
      ]
    })
    return result.canceled ? [] : result.filePaths
  })

  ipcMain.handle('convert:probe', async (_event, paths: string[]): Promise<ProbeResult[]> => {
    const { ffprobe } = converterBin()
    return Promise.all(
      paths.map(async (file): Promise<ProbeResult> => {
        try {
          const info = await probeMedia(ffprobe, file)
          return { path: file, name: path.basename(file), info }
        } catch (err) {
          return {
            path: file,
            name: path.basename(file),
            error: err instanceof Error ? err.message : String(err)
          }
        }
      })
    )
  })

  ipcMain.handle('convert:add', async (_event, req: ConvertRequest): Promise<ConvertJob> => {
    return converter.add(req)
  })

  ipcMain.handle('convert:cancel', (_event, id: string): void => converter.cancel(id))
  ipcMain.handle('convert:retry', (_event, id: string): void => converter.retry(id))
  ipcMain.handle('convert:remove', (_event, id: string): void => converter.remove(id))

  ipcMain.handle('update:state', (): UpdateState => updater.getState())
  ipcMain.handle('update:check', async (): Promise<UpdateState> => updater.check(true))
  ipcMain.handle('update:install', async (): Promise<UpdateState> => updater.install())
  ipcMain.handle('update:open-dir', async (): Promise<void> => {
    const dir = updater.getSourceDir()
    if (!dir) return
    try {
      fs.mkdirSync(dir, { recursive: true })
      await shell.openPath(dir)
    } catch {
      /* Quelle ist nicht erreichbar */
    }
  })
}

/** Räumt liegen gebliebene Bundle-/Frames-Temp-Ordner und Marker älterer Läufe auf. */
function cleanupBundleTempDirs (): void {
  const base = path.join(os.tmpdir(), 'yt-downloader')
  try {
    const now = Date.now()
    for (const name of fs.readdirSync(base)) {
      if (
        !name.startsWith('bundle-') &&
        !name.startsWith('marker-') &&
        !name.startsWith('frames-')
      ) {
        continue
      }
      const full = path.join(base, name)
      try {
        const stat = fs.statSync(full)
        if (now - stat.mtimeMs > 24 * 60 * 60 * 1000) {
          fs.rmSync(full, { recursive: true, force: true })
        }
      } catch {
        /* Ordner wird gerade benutzt */
      }
    }
  } catch {
    /* no temp folder yet */
  }
}

async function autoUpdateYtDlp (): Promise<void> {
  const settings = settingsStore.get()
  if (!settings.autoUpdateYtDlp) return
  if (Date.now() - settings.lastUpdateCheck < AUTO_UPDATE_INTERVAL) return

  settingsStore.update({ lastUpdateCheck: Date.now() })
  const before = bins.ytDlpVersion
  try {
    const { ytDlp } = binaryPaths(bins)
    await runYtDlp(ytDlp, ['-U'], { timeoutMs: 240000 })
    bins = resolveBinaries()
    if (bins.ytDlpVersion && bins.ytDlpVersion !== before) {
      mainWindow?.webContents.send(
        'toast',
        translate(settingsStore.get().language, 'app.toastAutoUpdated', {
          version: bins.ytDlpVersion
        })
      )
    }
  } catch {
    /* offline oder Update blockiert – im Hintergrund still ignorieren */
  }
}

/**
 * Menüsteuerung.
 *
 * Unter Windows und Linux gibt es bewusst keine Menüleiste (F12 öffnet die
 * Entwicklertools). macOS dagegen braucht ein echtes Anwendungsmenü, sonst
 * funktionieren dort Cmd+C/V/X/A und Cmd+Q nicht.
 */
function installApplicationMenu (): void {
  if (process.platform !== 'darwin') {
    Menu.setApplicationMenu(null)
    return
  }
  Menu.setApplicationMenu(
    Menu.buildFromTemplate([
      { role: 'appMenu' },
      { role: 'fileMenu' },
      { role: 'editMenu' },
      { role: 'viewMenu' },
      { role: 'windowMenu' }
    ])
  )
}

app.whenReady().then(() => {
  installApplicationMenu()

  bins = resolveBinaries()
  settingsStore = new SettingsStore()
  settingsStore.ensureOutDir()
  historyStore = new HistoryStore()
  archiveStore = new ArchiveStore()
  cleanupBundleTempDirs()

  manager = new DownloadManager(
    () => settingsStore.get(),
    () => binaryPaths(bins),
    (job) => {
      // Archiv immer pflegen - auch wenn der sichtbare Verlauf aus ist.
      archiveStore.add(job.request)
      if (!settingsStore.get().saveHistory) return
      historyStore.add(job)
      broadcastHistory()
    },
    path.join(app.getPath('userData'), 'logs')
  )
  manager.on('update', (jobs: Job[]) => {
    broadcastQueue(jobs)
    updater.notifyIdle()
  })

  converter = new ConvertManager(
    () => settingsStore.get(),
    () => converterBin()
  )
  converter.on('update', (jobs: ConvertJob[]) => {
    broadcastConvert(jobs)
    updater.notifyIdle()
  })

  updater = new AppUpdater(
    () => settingsStore.get(),
    () => isBusy()
  )
  updater.on('update', broadcastUpdate)
  updater.on('notice', (notice: { key: string; vars?: Record<string, string | number> }) => {
    mainWindow?.webContents.send(
      'toast',
      translate(settingsStore.get().language, notice.key, notice.vars)
    )
  })
  updater.init()

  registerIpc()
  createWindow()

  mainWindow?.on('focus', () => {
    void updater.check(false)
  })

  nativeTheme.on('updated', () => {
    if (settingsStore.get().theme === 'system') {
      mainWindow?.setBackgroundColor(windowBackground())
    }
  })

  setTimeout(() => {
    void autoUpdateYtDlp()
  }, 3000)

  setTimeout(() => {
    void updater.check(false)
  }, 7000)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow()
  })
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  for (const job of manager?.list() ?? []) {
    if (job.status === 'downloading' || job.status === 'processing' || job.status === 'queued') {
      manager.cancel(job.id)
    }
  }
  for (const job of converter?.list() ?? []) {
    if (job.status === 'downloading' || job.status === 'queued') {
      converter.cancel(job.id)
    }
  }
})
