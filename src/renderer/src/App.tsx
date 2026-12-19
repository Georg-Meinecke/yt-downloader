import { useEffect, useMemo, useState, type ReactNode } from 'react'
import type {
  AppState,
  AudioFormat,
  BinInfo,
  BothContainer,
  ConvertJob,
  DownloadRequest,
  Job,
  Language,
  Mode,
  PlaylistEntry,
  PlaylistMode,
  Preset,
  RepairProgress,
  Settings,
  ThumbnailFormat,
  UpdateState,
  VideoContainer,
  VideoDetails,
  VideoInfo
} from '../../shared/types'
import { buildYtDlpCommand } from '../../shared/command'
import { DOWNLOAD_OPTION_DEFAULTS } from '../../shared/download-options'
import { archiveToken } from '../../shared/archive'
import { profileFromSettings } from '../../shared/profile'
import { api, isWeb } from './api'
import { createT, localeFor } from '../../shared/i18n'
import { I18nContext } from './i18n'
import { applyTheme } from './theme'
import { errorMessage, formatBitrate, formatCount, formatDateTime, formatDuration, formatNumber, formatRating, formatShortDate, formatUploadDate } from './utils'
import {
  IconCalendar,
  IconCheck,
  IconChevron,
  IconComment,
  IconDownload,
  IconEye,
  IconExternal,
  IconFile,
  IconFolder,
  IconGear,
  IconLayers,
  IconList,
  IconMusic,
  IconPaste,
  IconPause,
  IconPlay,
  IconRefresh,
  IconTag,
  IconThumbDown,
  IconThumbUp,
  IconVideo,
  IconX
} from './components/Icons'
import { HistoryRow, JobRow } from './components/Queue'
import { AdvancedOptions, type SectionRange } from './components/AdvancedOptions'
import { SettingsModal, type SettingsTab } from './components/SettingsModal'
import { ConverterPage } from './components/ConverterPage'
import { WebCta, WebGuide } from './components/WebGuide'
import { PresetBar } from './components/PresetBar'
import { BatchDialog } from './components/BatchDialog'
import { PlaylistPicker } from './components/PlaylistPicker'
import { LogModal } from './components/LogModal'

type View = 'download' | 'convert'
type QueueTab = 'active' | 'history'

const QUALITY_VALUES = [0, 2160, 1440, 1080, 720, 480, 360]
const AUDIO_FORMATS: AudioFormat[] = ['mp3', 'm4a', 'wav', 'flac']
const VIDEO_CONTAINERS: VideoContainer[] = ['mp4', 'webm']
const BOTH_CONTAINERS: BothContainer[] = ['mkv', 'mp4']
const MODES: Mode[] = ['video', 'audio', 'both']
const THUMBNAIL_FORMATS: ThumbnailFormat[] = ['jpg', 'png', 'webp']

function qualityKey (value: number): string {
  if (value === 0) return 'quality.best'
  if (value >= 2160) return 'quality.4k'
  if (value >= 1440) return 'quality.2k'
  if (value >= 1080) return 'quality.1080'
  if (value >= 720) return 'quality.720'
  if (value >= 480) return 'quality.480'
  return 'quality.360'
}

function modeIcon (mode: Mode): ReactNode {
  if (mode === 'video') return <IconVideo size={22} />
  if (mode === 'audio') return <IconMusic size={22} />
  return <IconLayers size={22} />
}

/** Maximale Anzahl Tags, die ohne „mehr anzeigen“ gezeigt werden. */
const TAG_LIMIT = 12

const AVAILABILITY_KEYS: Record<string, string> = {
  public: 'details.availability.public',
  unlisted: 'details.availability.unlisted',
  private: 'details.availability.private',
  premium_only: 'details.availability.premium_only',
  subscriber_only: 'details.availability.subscriber_only',
  needs_subscription: 'details.availability.subscriber_only',
  needs_auth: 'details.availability.needs_auth',
  authenticated: 'details.availability.needs_auth'
}

const LIVE_STATUS_KEYS: Record<string, string> = {
  is_live: 'details.liveNow',
  was_live: 'details.wasLive',
  is_upcoming: 'details.upcoming',
  post_live: 'details.postLive'
}

/** Sprachcode → lesbarer Name, z. B. „en“ → „Englisch“ bzw. „English“. */
function languageName (code: string, lang: Language): string {
  try {
    const name = new Intl.DisplayNames([localeFor(lang)], {
      type: 'language'
    }).of(code)
    if (name) return name
  } catch {
    /* unbekannter Sprachcode */
  }
  return code.toUpperCase()
}

export default function App (): ReactNode {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [bins, setBins] = useState<BinInfo | null>(null)
  const [jobs, setJobs] = useState<Job[]>([])
  const [history, setHistory] = useState<Job[]>([])
  const [convertJobs, setConvertJobs] = useState<ConvertJob[]>([])
  const [update, setUpdate] = useState<UpdateState | null>(null)
  const [repairing, setRepairing] = useState(false)
  const [repairProgress, setRepairProgress] = useState<RepairProgress | null>(null)
  const [queuePaused, setQueuePaused] = useState(false)

  const [view, setView] = useState<View>('download')
  const [queueTab, setQueueTab] = useState<QueueTab>('active')

  const [url, setUrl] = useState('')
  const [info, setInfo] = useState<VideoInfo | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [loadAll, setLoadAll] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)

  const [mode, setMode] = useState<Mode>('both')
  const [quality, setQuality] = useState(1080)
  const [videoContainer, setVideoContainer] = useState<VideoContainer>('mp4')
  const [audioFormat, setAudioFormat] = useState<AudioFormat>('mp3')
  const [bothContainer, setBothContainer] = useState<BothContainer>('mkv')
  const [embedThumbnail, setEmbedThumbnail] = useState(false)
  /** Ausschnitt (Start/Ende) – gilt nur für den gerade analysierten Link. */
  const [section, setSection] = useState<SectionRange>({ start: '', end: '' })

  const [detailsOpen, setDetailsOpen] = useState(false)
  const [descOpen, setDescOpen] = useState(false)
  const [tagsOpen, setTagsOpen] = useState(false)

  const [settingsOpen, setSettingsOpen] = useState(false)
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('appearance')
  const [everythingOpen, setEverythingOpen] = useState(false)
  const [everythingFormat, setEverythingFormat] = useState<ThumbnailFormat>('jpg')
  const [batchOpen, setBatchOpen] = useState(false)
  const [picker, setPicker] = useState<{ intent: 'download' | 'everything'; zip?: boolean } | null>(null)
  const [pickerBusy, setPickerBusy] = useState(false)
  const [logJob, setLogJob] = useState<Job | null>(null)
  const [logText, setLogText] = useState('')
  const [webCtaOpen, setWebCtaOpen] = useState(false)
  const [toast, setToast] = useState<string | null>(null)

  const lang = settings?.language ?? 'en'
  const t = useMemo(() => createT(lang), [lang])

  const applyState = (state: AppState): void => {
    setSettings(state.settings)
    setBins(state.bins)
    setJobs(state.jobs)
    setHistory(state.history)
    setConvertJobs(state.convertJobs)
    setUpdate(state.update)
    setQueuePaused(state.queuePaused)
    setMode(state.settings.defaultMode)
    setQuality(state.settings.defaultQuality)
    setEmbedThumbnail(state.settings.embedThumbnail)
    setEverythingFormat(state.settings.thumbnailFormat)
  }

  const refreshState = async (): Promise<void> => {
    const state = await api.getState()
    setSettings(state.settings)
    setBins(state.bins)
    setJobs(state.jobs)
    setHistory(state.history)
    setConvertJobs(state.convertJobs)
    setUpdate(state.update)
    setQueuePaused(state.queuePaused)
  }

  useEffect(() => {
    let alive = true
    api.getState().then((state) => {
      if (alive) applyState(state)
    })
    const offQueue = api.onQueue((nextJobs, paused) => {
      setJobs(nextJobs)
      setQueuePaused(paused)
    })
    const offHistory = api.onHistory(setHistory)
    const offConvert = api.onConvertQueue(setConvertJobs)
    const offToast = api.onToast(setToast)
    const offUpdate = api.onUpdate(setUpdate)
    const offRepair = api.onBinariesProgress(setRepairProgress)
    return () => {
      alive = false
      offQueue()
      offHistory()
      offConvert()
      offToast()
      offUpdate()
      offRepair()
    }
  }, [])

  useEffect(() => {
    if (!settings) return
    applyTheme(settings.theme, settings.accent)
    const media = window.matchMedia('(prefers-color-scheme: light)')
    const onChange = (): void => {
      if (settings.theme === 'system') applyTheme(settings.theme, settings.accent)
    }
    media.addEventListener('change', onChange)
    return () => media.removeEventListener('change', onChange)
  }, [settings?.theme, settings?.accent])

  useEffect(() => {
    if (!settings) return
    document.documentElement.lang = settings.language
  }, [settings?.language])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 4200)
    return () => clearTimeout(timer)
  }, [toast])

  const analyze = async (input?: string, modeOverride?: PlaylistMode): Promise<void> => {
    const target = (input ?? url).trim()
    if (!target || analyzing) return
    const playlistMode: PlaylistMode =
      modeOverride ?? (loadAll ? 'all' : settings?.playlistMode ?? 'single')
    setAnalyzing(true)
    setError(null)
    setInfo(null)
    setDetailsOpen(false)
    setDescOpen(false)
    setTagsOpen(false)
    const previousId = info?.id ?? null
    try {
      const result = await api.fetchInfo(target, playlistMode)
      setInfo(result)
      setUrl(target)
      // Beim Wechsel zu einem anderen Video den Ausschnitt zurücksetzen.
      if (previousId !== result.id) setSection({ start: '', end: '' })
      setLoadAll(Boolean(result.entries && result.entries.length > 0))
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setAnalyzing(false)
    }
  }

  const repairTools = async (): Promise<void> => {
    if (repairing) return
    setRepairing(true)
    setRepairProgress(null)
    try {
      const result = await api.repairBinaries()
      setBins(result.bins)
      if (result.ok) {
        setToast(t('app.repairDone'))
      } else {
        const files = result.failed.map((item) => item.file).join(', ')
        setToast(t('app.repairFailed', { files }))
      }
    } catch (err) {
      setToast(errorMessage(err))
    } finally {
      setRepairing(false)
      setRepairProgress(null)
    }
  }

  const pasteFromClipboard = async (): Promise<void> => {
    const text = (await api.readClipboard()).trim()
    if (!text) {
      setError(t('error.clipboardEmpty'))
      return
    }
    setUrl(text)
    await analyze(text)
  }

  const changeFolder = async (): Promise<void> => {
    const selected = await api.chooseFolder()
    if (!selected) return
    const updated = await api.updateSettings({ outDir: selected })
    setSettings(updated)
  }

  const updateSettings = async (patch: Partial<Settings>): Promise<void> => {
    const updated = await api.updateSettings(patch)
    setSettings(updated)
  }

  /* ---------------- Anfragen, Archiv und Presets ---------------- */

  const filterArchived = async (
    requests: DownloadRequest[]
  ): Promise<{ kept: DownloadRequest[]; skipped: number }> => {
    if (!settings?.skipDownloaded || requests.length === 0) {
      return { kept: requests, skipped: 0 }
    }
    try {
      const tokens = await api.checkArchive(requests)
      if (tokens.length === 0) return { kept: requests, skipped: 0 }
      const archived = new Set(tokens)
      const kept = requests.filter((request) => !archived.has(archiveToken(request)))
      return { kept, skipped: requests.length - kept.length }
    } catch {
      return { kept: requests, skipped: 0 }
    }
  }

  const queueRequests = async (
    requests: DownloadRequest[],
    add: (reqs: DownloadRequest[]) => Promise<unknown>
  ): Promise<void> => {
    if (requests.length === 0) return
    const { kept, skipped } = await filterArchived(requests)
    if (kept.length === 0) {
      setToast(t('archive.skippedAll', { count: skipped }))
      return
    }
    await add(kept)
    setToast(
      skipped > 0
        ? t('app.toastAddedSkipped', { count: kept.length, skipped })
        : kept.length > 1
          ? t('app.toastAddedMany', { count: kept.length })
          : t('app.toastAdded')
    )
    setQueueTab('active')
  }

  /** Gemeinsame Basisfelder eines Auftrags inkl. Options-Schnappschuss. */
  const requestBase = (): Omit<DownloadRequest, 'url' | 'title'> => {
    if (!settings) throw new Error('settings missing')
    return {
      mode,
      quality,
      videoContainer,
      audioFormat,
      bothContainer,
      embedMeta: settings.embedMeta,
      embedThumbnail: mode === 'audio' ? embedThumbnail : false,
      saveThumbnail: settings.saveThumbnail,
      thumbnailFormat: settings.thumbnailFormat,
      zip: settings.zipDownloads,
      framesZip:
        settings.framesZip &&
        !settings.splitChapters &&
        mode !== 'audio' &&
        !isWeb,
      framesFormat: settings.framesFormat,
      profile: profileFromSettings(settings),
      sectionStart: section.start.trim() || undefined,
      sectionEnd: section.end.trim() || undefined
    }
  }

  const buildRequests = (
    source: VideoInfo,
    entries: PlaylistEntry[] | null
  ): DownloadRequest[] => {
    const base = requestBase()
    if (entries && entries.length > 0) {
      return entries.map((entry) => ({
        ...base,
        url: entry.url,
        title: entry.title,
        videoId: entry.id,
        thumbnail: entry.thumbnail,
        playlistTitle: source.playlistTitle
      }))
    }
    return [{
      ...base,
      url: source.webpageUrl || url,
      title: source.title,
      videoId: source.id,
      thumbnail: source.thumbnail
    }]
  }

  const buildEverythingRequests = (
    source: VideoInfo,
    entries: PlaylistEntry[] | null,
    zip: boolean
  ): DownloadRequest[] => {
    const base = {
      ...requestBase(),
      saveThumbnail: true,
      thumbnailFormat: everythingFormat,
      // „Alles herunterladen“ erzeugt keine Frames-ZIP.
      framesZip: false,
      bundle: { zip, thumbnailFormat: everythingFormat }
    }
    if (entries && entries.length > 0) {
      return entries.map((entry) => ({
        ...base,
        url: entry.url,
        title: entry.title,
        videoId: entry.id,
        thumbnail: entry.thumbnail,
        playlistTitle: source.playlistTitle
      }))
    }
    return [{
      ...base,
      url: source.webpageUrl || url,
      title: source.title,
      videoId: source.id,
      thumbnail: source.thumbnail
    }]
  }

  const startDownload = async (): Promise<void> => {
    if (!info || !settings) return
    // Die Web-Version kann nicht herunterladen – sie zeigt den fertigen Befehl.
    if (isWeb) {
      setWebCtaOpen(true)
      return
    }
    if (info.entries && info.entries.length > 1) {
      setPicker({ intent: 'download' })
      return
    }
    try {
      await queueRequests(buildRequests(info, null), (reqs) => api.addDownloads(reqs))
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const confirmPicker = async (ids: string[]): Promise<void> => {
    if (!info || !picker) return
    const list = (info.entries ?? []).filter((entry) => ids.includes(entry.id))
    if (list.length === 0) return
    setPickerBusy(true)
    try {
      if (picker.intent === 'everything') {
        const zip = Boolean(picker.zip)
        await queueRequests(
          buildEverythingRequests(info, list, zip),
          (reqs) => api.addBundles(reqs)
        )
        if (settings && everythingFormat !== settings.thumbnailFormat) {
          void updateSettings({ thumbnailFormat: everythingFormat })
        }
      } else {
        await queueRequests(buildRequests(info, list), (reqs) => api.addDownloads(reqs))
      }
      setPicker(null)
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setPickerBusy(false)
    }
  }

  const startEverything = async (zip: boolean): Promise<void> => {
    if (!info || !settings) return
    if (info.entries && info.entries.length > 1) {
      setEverythingOpen(false)
      setPicker({ intent: 'everything', zip })
      return
    }
    try {
      await queueRequests(
        buildEverythingRequests(info, null, zip),
        (reqs) => api.addBundles(reqs)
      )
      setEverythingOpen(false)
      void updateSettings({ thumbnailFormat: everythingFormat })
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const runBatch = async (urls: string[]): Promise<void> => {
    setBatchOpen(false)
    if (!settings || urls.length === 0) return
    const infos: Array<VideoInfo | null> = new Array(urls.length).fill(null)
    let failed = 0
    let cursor = 0
    const worker = async (): Promise<void> => {
      while (cursor < urls.length) {
        const index = cursor
        cursor += 1
        try {
          infos[index] = await api.fetchInfo(urls[index], 'single')
        } catch {
          failed += 1
        }
      }
    }
    setToast(t('batch.working', { count: urls.length }))
    await Promise.all(Array.from({ length: Math.min(3, urls.length) }, () => worker()))
    const requests: DownloadRequest[] = []
    for (const item of infos) {
      if (item) requests.push(...buildRequests(item, null))
    }
    try {
      const { kept, skipped } = await filterArchived(requests)
      if (kept.length > 0) await api.addDownloads(kept)
      setQueueTab('active')
      setToast(t('batch.done', { added: kept.length, skipped, failed }))
    } catch (err) {
      setError(errorMessage(err))
    }
  }

  const applyPreset = async (preset: Preset): Promise<void> => {
    setMode(preset.mode)
    setQuality(preset.quality)
    setVideoContainer(preset.videoContainer)
    setAudioFormat(preset.audioFormat)
    setBothContainer(preset.bothContainer)
    setEmbedThumbnail(preset.embedThumbnail)
    await updateSettings({ ...preset.profile, zipDownloads: preset.zip })
  }

  const savePreset = async (): Promise<void> => {
    if (!settings) return
    const raw = window.prompt(
      t('preset.promptName'),
      t('preset.defaultName', { n: settings.presets.length + 1 })
    )
    const name = raw?.trim()
    if (!name) return
    const preset: Preset = {
      id: `custom-${Date.now().toString(36)}`,
      name: name.slice(0, 40),
      mode,
      quality,
      videoContainer,
      audioFormat,
      bothContainer,
      zip: settings.zipDownloads,
      embedThumbnail,
      profile: { ...profileFromSettings(settings), embedThumbnail }
    }
    await updateSettings({ presets: [...settings.presets, preset] })
    setToast(t('preset.saved', { name: preset.name }))
  }

  const deletePreset = async (id: string): Promise<void> => {
    if (!settings) return
    await updateSettings({ presets: settings.presets.filter((preset) => preset.id !== id) })
  }

  const openLog = async (job: Job): Promise<void> => {
    setLogJob(job)
    setLogText(await api.getLog(job.id))
  }

  const refreshLog = async (): Promise<void> => {
    if (logJob) setLogText(await api.getLog(logJob.id))
  }

  const outputHint = (): string => {
    if (mode === 'video') {
      return t('output.video', {
        container: videoContainer.toUpperCase(),
        quality: quality === 0 ? t('quality.best') : `${quality}p`
      })
    }
    if (mode === 'audio') {
      const lossy = audioFormat === 'mp3' || audioFormat === 'm4a'
      return lossy
        ? t('output.audio', {
            format: audioFormat.toUpperCase(),
            bitrate: settings?.audioBitrate ?? DOWNLOAD_OPTION_DEFAULTS.audioBitrate
          })
        : t('output.audioGeneric', { format: audioFormat.toUpperCase() })
    }
    return bothContainer === 'mkv' ? t('output.bothMkv') : t('output.bothMp4')
  }

  /* ---------------- Zusatzinfos zum Video ---------------- */

  const details: VideoDetails | undefined = info?.details
  const detailItems: Array<{ key: string; label: string; value: ReactNode }> = []
  const addDetail = (key: string, label: string, value: ReactNode): void => {
    if (value === null || value === undefined || value === false || value === '') return
    detailItems.push({ key, label, value })
  }

  const published = details
    ? details.uploadDate
      ? formatDateTime(details.uploadDate, lang)
      : formatUploadDate(details.uploadDateText, lang)
    : ''
  const publishedShort = details
    ? details.uploadDate
      ? formatShortDate(details.uploadDate, lang)
      : formatUploadDate(details.uploadDateText, lang)
    : ''

  if (info) {
    const duration = formatDuration(info.duration)
    if (duration) addDetail('duration', t('details.duration'), duration)
    if (info.viewCount) {
      addDetail('views', t('details.views'), formatNumber(info.viewCount, lang))
    }
  }

  if (info && details) {
    if (published) addDetail('published', t('details.published'), published)
    if (details.likeCount) {
      addDetail('likes', t('details.likes'), formatNumber(details.likeCount, lang))
    }
    if (details.dislikeCount) {
      addDetail(
        'dislikes',
        t('details.dislikes'),
        <>
          {formatNumber(details.dislikeCount, lang)}
          {details.dislikeEstimated && (
            <em className="estimate-badge">{t('details.estimated')}</em>
          )}
        </>
      )
    }
    if (details.rating) {
      addDetail('rating', t('details.rating'), formatRating(details.rating, lang))
    }
    if (details.commentCount) {
      addDetail('comments', t('details.comments'), formatNumber(details.commentCount, lang))
    }
    if (info.channel) {
      addDetail(
        'channel',
        t('details.channel'),
        details.channelUrl ? (
          <a href={details.channelUrl} target="_blank" rel="noreferrer">
            {info.channel}
          </a>
        ) : (
          info.channel
        )
      )
    }
    if (details.followerCount) {
      addDetail(
        'subscribers',
        t('details.subscribers'),
        formatNumber(details.followerCount, lang)
      )
    }
    if (details.category) addDetail('category', t('details.category'), details.category)
    if (details.language) {
      addDetail('language', t('details.language'), languageName(details.language, lang))
    }

    const resolution =
      details.width && details.height ? `${details.width} × ${details.height}` : ''
    const tech = [
      resolution,
      details.fps ? `${details.fps} ${t('details.fps')}` : '',
      formatBitrate(details.tbr)
    ].filter(Boolean)
    if (tech.length > 0) addDetail('resolution', t('details.resolution'), tech.join(' · '))

    const availabilityKey = details.availability
      ? AVAILABILITY_KEYS[details.availability]
      : undefined
    if (availabilityKey) {
      addDetail('availability', t('details.availability'), t(availabilityKey))
    }
    if (details.ageLimit !== undefined) {
      addDetail(
        'ageLimit',
        t('details.ageLimit'),
        details.ageLimit > 0 ? t('details.age', { age: details.ageLimit }) : t('details.ageNone')
      )
    }
    const liveKey = details.liveStatus ? LIVE_STATUS_KEYS[details.liveStatus] : undefined
    if (liveKey) addDetail('liveStatus', t('details.liveStatus'), t(liveKey))
  }

  const hasDetails = detailItems.length > 0
  const tagList = details?.tags ?? []
  const shownTags = tagsOpen ? tagList : tagList.slice(0, TAG_LIMIT)
  const likeCount = details?.likeCount ?? 0
  const dislikeCount = details?.dislikeCount ?? 0
  const likeTotal = likeCount + dislikeCount
  const likePercent = likeTotal > 0 ? Math.round((likeCount / likeTotal) * 100) : 0
  const showLikeBar = likeCount > 0 && dislikeCount > 0
  const desc = details?.description ?? ''

  if (!settings || !bins) {
    return (
      <div className="boot">
        <span className="brand-logo"><IconVideo size={22} /></span>
      </div>
    )
  }

  /* Fertiger yt-dlp-Befehl für die Web-Version (gleiche Optionen wie der Download). */
  const webCommand =
    isWeb && info
      ? buildYtDlpCommand(
          {
            url: info.webpageUrl || url,
            title: info.title,
            videoId: info.id,
            thumbnail: info.thumbnail,
            mode,
            quality,
            videoContainer,
            audioFormat,
            bothContainer,
            embedMeta: settings.embedMeta,
            embedThumbnail: mode === 'audio' ? embedThumbnail : false,
            saveThumbnail: settings.saveThumbnail,
            thumbnailFormat: settings.thumbnailFormat,
            zip: settings.zipDownloads,
            sectionStart: section.start.trim() || undefined,
            sectionEnd: section.end.trim() || undefined
          },
          settings
        )
      : null

  const runningCount = jobs.filter(
    (job) =>
      job.status === 'queued' || job.status === 'downloading' || job.status === 'processing'
  ).length
  const pausedCount = jobs.filter((job) => job.status === 'paused').length

  return (
    <I18nContext.Provider value={{ lang, t }}>
      <div
        className={`app${dragOver ? ' drag-over' : ''}`}
        onDragOver={(event) => {
          if (view !== 'download') return
          event.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(event) => {
          if (view !== 'download') return
          event.preventDefault()
          setDragOver(false)
          const text =
            event.dataTransfer.getData('text/plain') || event.dataTransfer.getData('text/uri-list')
          if (text) {
            setUrl(text.trim())
            void analyze(text.trim())
          }
        }}
      >
        <header className="topbar">
          <div className="brand">
            <span className="brand-logo"><IconVideo size={19} /></span>
            <span className="brand-name">YT Downloader</span>
            {isWeb && <span className="web-badge">{t('web.badge')}</span>}
          </div>

          <nav className="nav">
            <button
              className={`nav-btn${view === 'download' ? ' is-active' : ''}`}
              onClick={() => setView('download')}
            >
              <IconDownload size={16} /> {t('nav.download')}
            </button>
            {!isWeb && (
              <button
                className={`nav-btn${view === 'convert' ? ' is-active' : ''}`}
                onClick={() => setView('convert')}
              >
                <IconFile size={16} /> {t('nav.convert')}
              </button>
            )}
          </nav>

          <div className="topbar-actions">
            {update && update.phase !== 'disabled' &&
              (update.canInstall ||
                update.phase === 'available' ||
                update.phase === 'downloading' ||
                update.phase === 'ready' ||
                update.phase === 'installing') && (
                <button
                  className="update-badge"
                  title={t('tooltip.update')}
                  onClick={() => {
                    setSettingsTab('tools')
                    setSettingsOpen(true)
                  }}
                >
                  <IconRefresh
                    size={14}
                    className={
                      update.phase === 'downloading' || update.phase === 'installing'
                        ? 'spin'
                        : undefined
                    }
                  />
                  <span>
                    {t('tooltip.update')}
                    {update.latestVersion ? ` ${update.latestVersion}` : ''}
                  </span>
                </button>
              )}
            {!isWeb && (
              <span className="bin-status" title={bins.binDir}>
                {bins.ok ? `yt-dlp ${bins.ytDlpVersion ?? ''}` : t('app.toolsMissingBadge')}
              </span>
            )}
            <button
              className="icon-btn"
              title={t('tooltip.settings')}
              onClick={() => {
                setSettingsTab('appearance')
                setSettingsOpen(true)
              }}
            >
              <IconGear size={19} />
            </button>
          </div>
        </header>

        {isWeb && (
          <div className="banner banner--info web-banner">
            <span className="banner-text">{t('web.banner')}</span>
          </div>
        )}

        {!bins.ok && !isWeb && (
          <div className="banner banner--warn">
            <span className="banner-text">
              {t('app.toolsMissing', { files: bins.missing.join(', ') })}
            </span>
            <button
              className="banner-action"
              disabled={repairing}
              onClick={() => void repairTools()}
            >
              {repairing
                ? repairProgress
                  ? t('app.repairing', { file: repairProgress.file })
                  : t('app.repairingShort')
                : t('app.repair')}
            </button>
            <button className="banner-close" onClick={() => setView('download')}>×</button>
          </div>
        )}

        <main className="content">
          {view === 'download'
            ? (
              <>
                <section className="hero">
                  <h1>
                    {t('hero.title1')} <span className="accent">{t('hero.title2')}</span>
                  </h1>
                  <p className="hero-sub">{t('hero.sub')}</p>

                  <div className="url-row">
                    <input
                      className="url-input"
                      type="text"
                      value={url}
                      placeholder={t('hero.urlPlaceholder')}
                      spellCheck={false}
                      onChange={(event) => setUrl(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void analyze()
                      }}
                    />
                    <button
                      className="ghost-btn"
                      onClick={() => void pasteFromClipboard()}
                      title={t('tooltip.paste')}
                    >
                      <IconPaste size={17} />
                      {t('hero.paste')}
                    </button>
                    {!isWeb && (
                      <button
                        className="ghost-btn"
                        onClick={() => setBatchOpen(true)}
                        title={t('tooltip.batch')}
                      >
                        <IconList size={17} />
                        {t('hero.batch')}
                      </button>
                    )}
                    <button
                      className="primary-btn"
                      onClick={() => void analyze()}
                      disabled={analyzing || !url.trim()}
                    >
                      {analyzing ? t('hero.analyzing') : t('hero.analyze')}
                    </button>
                  </div>

                  {error && (
                    <div className="banner banner--error">
                      <span className="banner-text">{error}</span>
                      <button className="banner-close" onClick={() => setError(null)}>×</button>
                    </div>
                  )}

                  {!info && !analyzing && (
                    <div className="feature-hints">
                      {MODES.map((id) => (
                        <div className="hint-card" key={id}>
                          {modeIcon(id)}
                          <div>
                            <strong>{t(`hint.${id}.title`)}</strong>
                            <span>{t(`hint.${id}.sub`)}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {info && (
                  <section className="card video-card">
                    <div className="video-head">
                      <div className="video-thumb">
                        {info.thumbnail
                          ? <img src={info.thumbnail} alt="" draggable={false} />
                          : <div className="job-thumb-fallback" />}
                        {formatDuration(info.duration) && (
                          <span className="video-duration">{formatDuration(info.duration)}</span>
                        )}
                      </div>
                      <div className="video-meta">
                        <h2 className="video-title">{info.title}</h2>
                        <div className="video-sub">
                          {info.channel && (
                            <span className="video-channel">
                              {info.channel}
                              {details?.verified && (
                                <IconCheck size={13} className="video-verified" />
                              )}
                            </span>
                          )}
                        </div>

                        {(info.viewCount || details || hasDetails) && (
                          <div className="video-stats">
                            {info.viewCount ? (
                              <span
                                className="video-stat"
                                title={formatNumber(info.viewCount, lang)}
                              >
                                <IconEye size={14} />
                                {formatCount(info.viewCount, lang)} {t('info.views')}
                              </span>
                            ) : null}
                            {details?.likeCount ? (
                              <span
                                className="video-stat"
                                title={formatNumber(details.likeCount, lang)}
                              >
                                <IconThumbUp size={14} />
                                {formatCount(details.likeCount, lang)}
                              </span>
                            ) : null}
                            {details?.dislikeCount ? (
                              <span
                                className="video-stat"
                                title={formatNumber(details.dislikeCount, lang)}
                              >
                                <IconThumbDown size={14} />
                                {formatCount(details.dislikeCount, lang)}
                                {details.dislikeEstimated && (
                                  <em className="estimate-badge">{t('details.estimated')}</em>
                                )}
                              </span>
                            ) : null}
                            {details?.commentCount ? (
                              <span
                                className="video-stat"
                                title={formatNumber(details.commentCount, lang)}
                              >
                                <IconComment size={14} />
                                {formatCount(details.commentCount, lang)}
                              </span>
                            ) : null}
                            {publishedShort ? (
                              <span className="video-stat">
                                <IconCalendar size={14} />
                                {publishedShort}
                              </span>
                            ) : null}
                            {hasDetails && (
                              <button
                                className="link-btn video-details-btn"
                                onClick={() => setDetailsOpen((open) => !open)}
                              >
                                <IconChevron
                                  size={14}
                                  className={detailsOpen ? 'is-open' : undefined}
                                />
                                {detailsOpen ? t('details.hide') : t('details.show')}
                              </button>
                            )}
                          </div>
                        )}
                        {info.isPlaylist && (
                          <div className="video-note">
                            <span>
                              {info.entries && info.entries.length > 1
                                ? t('info.playlistShown', { count: info.entries.length })
                                : t('info.playlistFirst')}
                            </span>
                            {info.entries && info.entries.length > 0
                              ? (
                                <button
                                  className="link-btn"
                                  onClick={() => {
                                    setLoadAll(false)
                                    void analyze(url, 'single')
                                  }}
                                >
                                  {t('info.playlistSingle')}
                                </button>
                              )
                              : (
                                <button
                                  className="link-btn"
                                  onClick={() => {
                                    setLoadAll(true)
                                    void analyze(url, 'all')
                                  }}
                                >
                                  {t('info.playlistLoadAll')}
                                </button>
                              )}
                            {!isWeb && info.entries && info.entries.length > 1 && (
                              <button
                                className="link-btn"
                                onClick={() => setPicker({ intent: 'download' })}
                              >
                                {t('info.playlistPick')}
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>

                    {detailsOpen && info && hasDetails && (
                      <div className="video-details">
                        <div className="details-grid">
                          {detailItems.map((item) => (
                            <div className="details-item" key={item.key}>
                              <span className="details-label">{item.label}</span>
                              <span className="details-value">{item.value}</span>
                            </div>
                          ))}
                        </div>

                        {showLikeBar && (
                          <div className="like-bar-block">
                            <div className="like-bar-legend">
                              <span className="like-legend like-legend--up">
                                <IconThumbUp size={14} />
                                {t('details.likeBarLikes')} {formatNumber(likeCount, lang)}
                              </span>
                              <span className="like-legend like-legend--down">
                                <IconThumbDown size={14} />
                                {t('details.likeBarDislikes')} {formatNumber(dislikeCount, lang)}
                                {details?.dislikeEstimated && (
                                  <em className="estimate-badge">{t('details.estimated')}</em>
                                )}
                              </span>
                            </div>
                            <div className="like-bar" title={`${likePercent} %`}>
                              <span
                                className="like-bar-fill"
                                style={{ width: `${likePercent}%` }}
                              />
                            </div>
                          </div>
                        )}

                        {tagList.length > 0 && (
                          <div className="details-block">
                            <span className="details-label details-label--icon">
                              <IconTag size={13} /> {t('details.tags')}
                            </span>
                            <div className="tag-list">
                              {shownTags.map((tag) => (
                                <span className="tag-chip" key={tag}>{tag}</span>
                              ))}
                              {tagList.length > TAG_LIMIT && (
                                <button
                                  className="tag-chip tag-chip--more"
                                  onClick={() => setTagsOpen((open) => !open)}
                                >
                                  {tagsOpen
                                    ? t('details.showLess')
                                    : t('details.tagsMore', {
                                        count: tagList.length - TAG_LIMIT
                                      })}
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {desc && (
                          <div className="details-block">
                            <span className="details-label">{t('details.description')}</span>
                            <p className={`desc-text${descOpen ? '' : ' is-clamped'}`}>{desc}</p>
                            {desc.length > 220 && (
                              <button
                                className="link-btn"
                                onClick={() => setDescOpen((open) => !open)}
                              >
                                {descOpen ? t('details.showLess') : t('details.showMore')}
                              </button>
                            )}
                          </div>
                        )}

                        <div className="details-actions">
                          <a
                            className="ghost-btn"
                            href={info.webpageUrl}
                            target="_blank"
                            rel="noreferrer"
                          >
                            <IconExternal size={15} />
                            {t('details.openInBrowser')}
                          </a>
                        </div>
                      </div>
                    )}

                    <PresetBar
                      settings={settings}
                      ui={{
                        mode,
                        quality,
                        videoContainer,
                        audioFormat,
                        bothContainer,
                        embedThumbnail,
                        zip: settings.zipDownloads
                      }}
                      onApply={(preset) => void applyPreset(preset)}
                      onSave={() => void savePreset()}
                      onDelete={(id) => void deletePreset(id)}
                    />

                    <div className="mode-grid">
                      {MODES.map((id) => (
                        <button
                          key={id}
                          className={`mode-card${mode === id ? ' is-active' : ''}`}
                          onClick={() => setMode(id)}
                        >
                          <span className="mode-icon">{modeIcon(id)}</span>
                          <span className="mode-text">
                            <strong>{t(`mode.${id}`)}</strong>
                            <small>{t(`mode.${id}.sub`)}</small>
                          </span>
                        </button>
                      ))}
                    </div>

                    <div className="options">
                      {mode !== 'audio' && (
                        <label className="field">
                          <span className="field-label">{t('field.quality')}</span>
                          <select
                            value={quality}
                            onChange={(event) => setQuality(Number(event.target.value))}
                          >
                            {QUALITY_VALUES.map((value) => (
                              <option key={value} value={value}>{t(qualityKey(value))}</option>
                            ))}
                          </select>
                        </label>
                      )}

                      {mode === 'video' && (
                        <label className="field">
                          <span className="field-label">{t('field.container')}</span>
                          <select
                            value={videoContainer}
                            onChange={(event) =>
                              setVideoContainer(event.target.value as VideoContainer)
                            }
                          >
                            {VIDEO_CONTAINERS.map((value) => (
                              <option key={value} value={value}>
                                {value === 'mp4' ? t('container.mp4Video') : t('container.webm')}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      {mode === 'audio' && (
                        <label className="field">
                          <span className="field-label">{t('field.audioFormat')}</span>
                          <select
                            value={audioFormat}
                            onChange={(event) => setAudioFormat(event.target.value as AudioFormat)}
                          >
                            {AUDIO_FORMATS.map((value) => (
                              <option key={value} value={value}>{t(`audioFormat.${value}`)}</option>
                            ))}
                          </select>
                        </label>
                      )}

                      {mode === 'both' && (
                        <label className="field">
                          <span className="field-label">{t('field.container')}</span>
                          <select
                            value={bothContainer}
                            onChange={(event) =>
                              setBothContainer(event.target.value as BothContainer)
                            }
                          >
                            {BOTH_CONTAINERS.map((value) => (
                              <option key={value} value={value}>
                                {value === 'mkv' ? t('container.mkv') : t('container.mp4')}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}

                      <div className="field field--target">
                        <span className="field-label">{t('field.targetDir')}</span>
                        {isWeb ? (
                          <div className="target-row">
                            <span className="target-path">{t('web.targetHint')}</span>
                          </div>
                        ) : (
                          <div className="target-row">
                            <span className="target-path" title={settings.outDir}>{settings.outDir}</span>
                            <button className="mini-btn" onClick={() => void changeFolder()}>
                              <IconFolder size={15} /> {t('field.change')}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    {mode === 'audio' && (audioFormat === 'mp3' || audioFormat === 'm4a') && (
                      <label className="checkbox-row checkbox-row--inline">
                        <input
                          type="checkbox"
                          checked={embedThumbnail}
                          onChange={(event) => setEmbedThumbnail(event.target.checked)}
                        />
                        <span>{t('field.coverEmbed')}</span>
                      </label>
                    )}

                    <div className="download-extras">
                      <label className="checkbox-row checkbox-row--inline">
                        <input
                          type="checkbox"
                          checked={settings.zipDownloads}
                          onChange={(event) =>
                            void updateSettings({ zipDownloads: event.target.checked })
                          }
                        />
                        <span>{t('field.zipFiles')}</span>
                      </label>
                      <label className="checkbox-row checkbox-row--inline">
                        <input
                          type="checkbox"
                          checked={settings.saveThumbnail}
                          onChange={(event) =>
                            void updateSettings({ saveThumbnail: event.target.checked })
                          }
                        />
                        <span>{t('field.saveThumbnail')}</span>
                      </label>
                      <label className="field field--thumb">
                        <span className="field-label">{t('field.thumbnailFormat')}</span>
                        <select
                          value={settings.thumbnailFormat}
                          disabled={!settings.saveThumbnail}
                          onChange={(event) =>
                            void updateSettings({
                              thumbnailFormat: event.target.value as ThumbnailFormat
                            })
                          }
                        >
                          {THUMBNAIL_FORMATS.map((format) => (
                            <option key={format} value={format}>{format.toUpperCase()}</option>
                          ))}
                        </select>
                      </label>
                    </div>

                    <AdvancedOptions
                      settings={settings}
                      mode={mode}
                      audioFormat={audioFormat}
                      section={section}
                      onPatch={updateSettings}
                      onSectionChange={setSection}
                    />

                    <div className="download-bar">
                      <span className="output-hint">
                        {bothContainer === 'mkv' && mode === 'both' && <IconCheck size={15} />}
                        {outputHint()}
                      </span>
                      <div className="download-actions">
                        {!isWeb && (
                          <button
                            className="ghost-btn ghost-btn--big"
                            onClick={() => {
                              setEverythingFormat(settings.thumbnailFormat)
                              setEverythingOpen(true)
                            }}
                          >
                            <IconLayers size={18} />
                            {t('download.everything')}
                          </button>
                        )}
                        <button
                          className="primary-btn primary-btn--big"
                          onClick={() => void startDownload()}
                        >
                          <IconDownload size={19} />
                          {isWeb ? t('web.cta.button') : t('download.button')}
                        </button>
                      </div>
                    </div>
                  </section>
                )}

                {isWeb && info && /[?&]list=/.test(url) && (
                  <div className="banner banner--info">{t('web.playlistNote')}</div>
                )}

                {!isWeb && (
                <section className="queue">
                  <div className="queue-head">
                    <h2>{t('queue.title')}</h2>
                    {jobs.length > 0 && <span className="queue-count">{jobs.length}</span>}
                    <div className="queue-tabs">
                      <button
                        className={`queue-tab${queueTab === 'active' ? ' is-active' : ''}`}
                        onClick={() => setQueueTab('active')}
                      >
                        {t('queue.tabActive')}
                      </button>
                      <button
                        className={`queue-tab${queueTab === 'history' ? ' is-active' : ''}`}
                        onClick={() => setQueueTab('history')}
                      >
                        {t('queue.tabHistory')}
                      </button>
                    </div>
                    <span className="queue-spacer" />
                    {runningCount > 0 && !queuePaused && (
                      <button className="link-btn" onClick={() => void api.pauseAll()}>
                        <IconPause size={15} /> {t('queue.pauseAll')}
                      </button>
                    )}
                    {(queuePaused || pausedCount > 0) && (
                      <button className="link-btn" onClick={() => void api.resumeAll()}>
                        <IconPlay size={15} /> {t('queue.resumeAll')}
                      </button>
                    )}
                    <button
                      className="link-btn"
                      onClick={() => void api.openPath(settings.outDir)}
                    >
                      <IconFolder size={15} /> {t('queue.openFolder')}
                    </button>
                    {queueTab === 'history' && history.length > 0 && (
                      <button className="link-btn" onClick={() => void api.clearHistory()}>
                        <IconX size={15} /> {t('queue.clearHistory')}
                      </button>
                    )}
                  </div>

                  {queueTab === 'active'
                    ? (
                      jobs.length === 0
                        ? <p className="queue-empty">{t('queue.empty')}</p>
                        : (
                          <div className="job-list">
                            {jobs.map((job) => (
                              <JobRow
                                key={job.id}
                                job={job}
                                onCancel={(id) => void api.cancel(id)}
                                onPause={(id) => void api.pause(id)}
                                onResume={(id) => void api.resume(id)}
                                onRetry={(id) => void api.retry(id)}
                                onRemove={(id) => void api.remove(id)}
                                onShow={(path) => void api.showItem(path)}
                                onLog={(target) => void openLog(target)}
                              />
                            ))}
                          </div>
                        )
                    )
                    : (
                      history.length === 0
                        ? <p className="queue-empty">{t('queue.historyEmpty')}</p>
                        : (
                          <div className="job-list">
                            {history.map((job) => (
                              <HistoryRow
                                key={job.id}
                                job={job}
                                onRemove={(id) => void api.removeHistory(id)}
                                onShow={(path) => void api.showItem(path)}
                                onLog={(target) => void openLog(target)}
                              />
                            ))}
                          </div>
                        )
                    )}
                </section>
                )}

                {isWeb && <WebGuide command={webCommand} />}

                <footer className="footer">
                  <span>{isWeb ? t('web.footer') : t('app.footerTools')}</span>
                  <span>{t('app.footerLegal')}</span>
                </footer>
              </>
            )
            : (
              <ConverterPage
                settings={settings}
                bins={bins}
                jobs={convertJobs}
                onToast={setToast}
                onUpdateSettings={updateSettings}
              />
            )}
        </main>

        {everythingOpen && (
          <div className="modal-overlay" onClick={() => setEverythingOpen(false)}>
            <div className="modal everything-modal" onClick={(event) => event.stopPropagation()}>
              <div className="modal-head">
                <span className="modal-title">
                  <IconLayers size={18} /> {t('bundle.title')}
                </span>
                <button
                  className="icon-btn"
                  title={t('tooltip.close')}
                  onClick={() => setEverythingOpen(false)}
                >
                  <IconX size={18} />
                </button>
              </div>

              <div className="modal-body">
                <p className="everything-sub">{t('bundle.sub')}</p>

                <ul className="everything-list">
                  <li><IconVideo size={16} /><span>{t('bundle.includesVideo')}</span></li>
                  <li><IconMusic size={16} /><span>{t('bundle.includesAudio')}</span></li>
                  <li><IconLayers size={16} /><span>{t('bundle.includesBoth')}</span></li>
                  <li><IconFile size={16} /><span>{t('bundle.includesSubs')}</span></li>
                  <li><IconFile size={16} /><span>{t('bundle.includesThumb')}</span></li>
                </ul>

                <label className="field everything-format">
                  <span className="field-label">{t('field.thumbnailFormat')}</span>
                  <select
                    value={everythingFormat}
                    onChange={(event) =>
                      setEverythingFormat(event.target.value as ThumbnailFormat)
                    }
                  >
                    {THUMBNAIL_FORMATS.map((format) => (
                      <option key={format} value={format}>{format.toUpperCase()}</option>
                    ))}
                  </select>
                </label>

                <div className="everything-options">
                  <button className="everything-card" onClick={() => void startEverything(true)}>
                    <strong>{t('bundle.zip')}</strong>
                    <span>{t('bundle.zipHint')}</span>
                  </button>
                  <button className="everything-card" onClick={() => void startEverything(false)}>
                    <strong>{t('bundle.files')}</strong>
                    <span>{t('bundle.filesHint')}</span>
                  </button>
                </div>
              </div>

              <div className="modal-foot">
                <button className="ghost-btn" onClick={() => setEverythingOpen(false)}>
                  {t('bundle.cancel')}
                </button>
              </div>
            </div>
          </div>
        )}

        {batchOpen && (
          <BatchDialog onClose={() => setBatchOpen(false)} onSubmit={(urls) => runBatch(urls)} />
        )}

        {picker && info && info.entries && info.entries.length > 0 && (
          <PlaylistPicker
            entries={info.entries}
            busy={pickerBusy}
            onClose={() => setPicker(null)}
            onConfirm={(ids) => confirmPicker(ids)}
          />
        )}

        {logJob && (
          <LogModal
            job={logJob}
            text={logText}
            onRefresh={() => void refreshLog()}
            onClose={() => setLogJob(null)}
          />
        )}

        {settingsOpen && update && (
          <SettingsModal
            settings={settings}
            bins={bins}
            update={update}
            initialTab={settingsTab}
            onClose={() => setSettingsOpen(false)}
            onSaved={(saved, reset) => {
              setSettings(saved)
              // Nur uebernehmen, was der Nutzer wirklich als Standard geaendert
              // hat - sonst wuerde das Speichern z. B. von Untertiteln die
              // gerade gewaehlte Preset-Auswahl (Modus/Qualitaet) zuruecksetzen.
              if (reset || saved.defaultMode !== settings.defaultMode) {
                setMode(saved.defaultMode)
              }
              if (reset || saved.defaultQuality !== settings.defaultQuality) {
                setQuality(saved.defaultQuality)
              }
              if (reset || saved.embedThumbnail !== settings.embedThumbnail) {
                setEmbedThumbnail(saved.embedThumbnail)
              }
              if (reset || saved.thumbnailFormat !== settings.thumbnailFormat) {
                setEverythingFormat(saved.thumbnailFormat)
              }
            }}
            onAppearance={updateSettings}
            onToast={setToast}
            onRefreshState={refreshState}
            repairing={repairing}
            repairProgress={repairProgress}
            repairTools={repairTools}
          />
        )}

        {isWeb && webCtaOpen && (
          <WebCta
            command={webCommand}
            zip={Boolean(settings.zipDownloads)}
            onClose={() => setWebCtaOpen(false)}
          />
        )}

        {toast && <div className="toast">{toast}</div>}

        {dragOver && view === 'download' && (
          <div className="drop-overlay">
            <div className="drop-box">{t('app.dropHere')}</div>
          </div>
        )}
      </div>
    </I18nContext.Provider>
  )
}
