import { contextBridge, ipcRenderer, webUtils } from 'electron'
import type { Api, ConvertJob, Job, RepairProgress, UpdateState } from '../shared/types'

const api: Api = {
  getState: () => ipcRenderer.invoke('app:get-state'),
  fetchInfo: (url, playlistMode) => ipcRenderer.invoke('meta:fetch', url, playlistMode),
  addDownload: (req) => ipcRenderer.invoke('download:add', req),
  addDownloads: (reqs) => ipcRenderer.invoke('download:add-many', reqs),
  addBundles: (reqs) => ipcRenderer.invoke('download:add-bundles', reqs),
  cancel: (id) => ipcRenderer.invoke('download:cancel', id),
  pause: (id) => ipcRenderer.invoke('download:pause', id),
  resume: (id) => ipcRenderer.invoke('download:resume', id),
  pauseAll: () => ipcRenderer.invoke('download:pause-all'),
  resumeAll: () => ipcRenderer.invoke('download:resume-all'),
  retry: (id) => ipcRenderer.invoke('download:retry', id),
  remove: (id) => ipcRenderer.invoke('download:remove', id),
  getLog: (id) => ipcRenderer.invoke('download:log', id),
  checkArchive: (reqs) => ipcRenderer.invoke('archive:check', reqs),
  clearArchive: () => ipcRenderer.invoke('archive:clear'),
  clearHistory: () => ipcRenderer.invoke('history:clear'),
  removeHistory: (id) => ipcRenderer.invoke('history:remove', id),
  updateSettings: (patch) => ipcRenderer.invoke('settings:update', patch),
  resetSettings: () => ipcRenderer.invoke('settings:reset'),
  chooseFolder: () => ipcRenderer.invoke('dialog:folder'),
  openPath: (p) => ipcRenderer.invoke('shell:open', p),
  showItem: (p) => ipcRenderer.invoke('shell:show', p),
  openDataDir: () => ipcRenderer.invoke('app:open-data-dir'),
  updateYtDlp: () => ipcRenderer.invoke('ytdlp:update'),
  repairBinaries: () => ipcRenderer.invoke('binaries:repair'),
  readClipboard: () => ipcRenderer.invoke('clipboard:read'),
  chooseMediaFiles: () => ipcRenderer.invoke('convert:choose-files'),
  probeMedia: (paths) => ipcRenderer.invoke('convert:probe', paths),
  convertAdd: (req) => ipcRenderer.invoke('convert:add', req),
  convertCancel: (id) => ipcRenderer.invoke('convert:cancel', id),
  convertRetry: (id) => ipcRenderer.invoke('convert:retry', id),
  convertRemove: (id) => ipcRenderer.invoke('convert:remove', id),
  checkAppUpdate: () => ipcRenderer.invoke('update:check'),
  installAppUpdate: () => ipcRenderer.invoke('update:install'),
  openUpdateDir: () => ipcRenderer.invoke('update:open-dir'),
  getPathForFile: (file) => webUtils.getPathForFile(file as File),
  onQueue: (cb) => {
    const listener = (_event: unknown, jobs: Job[], queuePaused: boolean): void =>
      cb(jobs, Boolean(queuePaused))
    ipcRenderer.on('queue:update', listener)
    return () => ipcRenderer.removeListener('queue:update', listener)
  },
  onHistory: (cb: (jobs: Job[]) => void) => {
    const listener = (_event: unknown, jobs: Job[]): void => cb(jobs)
    ipcRenderer.on('history:update', listener)
    return () => ipcRenderer.removeListener('history:update', listener)
  },
  onConvertQueue: (cb: (jobs: ConvertJob[]) => void) => {
    const listener = (_event: unknown, jobs: ConvertJob[]): void => cb(jobs)
    ipcRenderer.on('convert:update', listener)
    return () => ipcRenderer.removeListener('convert:update', listener)
  },
  onToast: (cb: (message: string) => void) => {
    const listener = (_event: unknown, message: string): void => cb(message)
    ipcRenderer.on('toast', listener)
    return () => ipcRenderer.removeListener('toast', listener)
  },
  onUpdate: (cb: (state: UpdateState) => void) => {
    const listener = (_event: unknown, state: UpdateState): void => cb(state)
    ipcRenderer.on('update:state', listener)
    return () => ipcRenderer.removeListener('update:state', listener)
  },
  onBinariesProgress: (cb: (progress: RepairProgress) => void) => {
    const listener = (_event: unknown, progress: RepairProgress): void => cb(progress)
    ipcRenderer.on('binaries:progress', listener)
    return () => ipcRenderer.removeListener('binaries:progress', listener)
  }
}

contextBridge.exposeInMainWorld('api', api)
