import type { ReactNode } from 'react'
import type { Job } from '../../../shared/types'
import { wantsFrames } from '../../../shared/frames'
import { useI18n } from '../i18n'
import { formatDate } from '../utils'
import { IconCheck, IconFolder, IconImage, IconPause, IconPlay, IconRefresh, IconTerminal, IconTrash, IconX } from './Icons'
import { JobProgress } from './JobProgress'

function qualityLabel (height: number, t: (key: string) => string): string {
  if (height <= 0) return t('quality.best')
  if (height >= 2160) return t('quality.4k')
  if (height >= 1440) return t('quality.2k')
  if (height >= 1080) return t('quality.1080')
  if (height >= 720) return t('quality.720')
  return `${height}p`
}

function detailText (job: Job, t: (key: string) => string): string {
  const { request } = job
  const zipMark = request.zip && !request.bundle ? ` · ${t('queue.zip')}` : ''
  const framesMark = wantsFrames(request) ? ` · ${t('queue.frames')}` : ''
  if (request.bundle) {
    return `${qualityLabel(request.quality, t)} · ${
      request.bundle.zip ? t('queue.zip') : t('queue.files')
    }`
  }
  if (request.mode === 'video') {
    return `${qualityLabel(request.quality, t)} · ${request.videoContainer.toUpperCase()}${zipMark}${framesMark}`
  }
  if (request.mode === 'audio') return `${request.audioFormat.toUpperCase()}${zipMark}`
  return `${qualityLabel(request.quality, t)} · ${request.bothContainer.toUpperCase()}${zipMark}${framesMark}`
}

function modeLabel (job: Job, t: (key: string) => string): string {
  if (job.request.bundle) return t('queue.everything')
  return t(`mode.${job.request.mode}`)
}

function statusText (
  job: Job,
  t: (key: string, vars?: Record<string, string | number>) => string
): string {
  switch (job.status) {
    // Warteschlange, Laden und Verarbeiten zeigt die Fortschritts-Grafik
    // (Ring + Checkliste) – hier wäre nur doppelter Text.
    case 'queued':
    case 'downloading':
    case 'processing':
      return ''
    case 'done':
      return t('queue.statusDone')
    case 'error':
      return job.errorKey ? t(job.errorKey, job.errorVars) : job.error || t('queue.statusError')
    case 'canceled':
      return t('queue.statusCanceled')
    case 'paused':
      return t('queue.statusPaused')
  }
}

interface JobRowProps {
  job: Job
  onCancel: (id: string) => void
  onPause: (id: string) => void
  onResume: (id: string) => void
  onRetry: (id: string) => void
  onRemove: (id: string) => void
  onShow: (path: string) => void
  onLog: (job: Job) => void
}

export function JobRow ({
  job,
  onCancel,
  onPause,
  onResume,
  onRetry,
  onRemove,
  onShow,
  onLog
}: JobRowProps): ReactNode {
  const { t } = useI18n()
  const active = job.status === 'downloading' || job.status === 'processing'
  const paused = job.status === 'paused'
  const pausable = job.status === 'queued' || job.status === 'downloading'
  const status = statusText(job, t)

  return (
    <div className={`job job--${job.status}`}>
      <div className="job-thumb">
        {job.request.thumbnail
          ? <img src={job.request.thumbnail} alt="" draggable={false} />
          : <div className="job-thumb-fallback" />}
        {job.status === 'done' && (
          <span className="job-done-badge"><IconCheck size={14} /></span>
        )}
      </div>

      <div className="job-body">
        <div className="job-top">
          <span className="job-title" title={job.request.title}>
            {job.request.title || job.request.url}
          </span>
          {job.request.playlistTitle && (
            <span className="job-playlist" title={job.request.playlistTitle}>
              {t('queue.playlist')}
            </span>
          )}
          <span className="job-mode">{modeLabel(job, t)}</span>
        </div>
        <span className="job-detail">{detailText(job, t)}</span>

        <JobProgress job={job} />

        {status && (
          <span className={`job-status job-status--${job.status}`}>
            {status}
          </span>
        )}
      </div>

      <div className="job-actions">
        {pausable && (
          <button className="icon-btn" title={t('tooltip.pause')} onClick={() => onPause(job.id)}>
            <IconPause size={17} />
          </button>
        )}
        {paused && (
          <button className="icon-btn" title={t('tooltip.resume')} onClick={() => onResume(job.id)}>
            <IconPlay size={17} />
          </button>
        )}
        {(active || paused) && (
          <button className="icon-btn" title={t('tooltip.cancel')} onClick={() => onCancel(job.id)}>
            <IconX size={17} />
          </button>
        )}
        {job.status !== 'queued' && (
          <button className="icon-btn" title={t('tooltip.log')} onClick={() => onLog(job)}>
            <IconTerminal size={17} />
          </button>
        )}
        {(job.status === 'error' || job.status === 'canceled') && (
          <button className="icon-btn" title={t('tooltip.retry')} onClick={() => onRetry(job.id)}>
            <IconRefresh size={17} />
          </button>
        )}
        {job.status === 'done' && job.filePath && (
          <button
            className="icon-btn"
            title={t('tooltip.showInFolder')}
            onClick={() => onShow(job.filePath as string)}
          >
            <IconFolder size={17} />
          </button>
        )}
        {job.status === 'done' && job.framesPath && (
          <button
            className="icon-btn"
            title={t('tooltip.showFrames')}
            onClick={() => onShow(job.framesPath as string)}
          >
            <IconImage size={17} />
          </button>
        )}
        {!active && !paused && (
          <button className="icon-btn" title={t('tooltip.remove')} onClick={() => onRemove(job.id)}>
            <IconTrash size={17} />
          </button>
        )}
      </div>
    </div>
  )
}

interface HistoryRowProps {
  job: Job
  onRemove: (id: string) => void
  onShow: (path: string) => void
  onLog: (job: Job) => void
}

export function HistoryRow ({ job, onRemove, onShow, onLog }: HistoryRowProps): ReactNode {
  const { t, lang } = useI18n()

  return (
    <div className="job job--done job--history">
      <div className="job-thumb">
        {job.request.thumbnail
          ? <img src={job.request.thumbnail} alt="" draggable={false} />
          : <div className="job-thumb-fallback" />}
        <span className="job-done-badge"><IconCheck size={14} /></span>
      </div>

      <div className="job-body">
        <div className="job-top">
          <span className="job-title" title={job.request.title}>
            {job.request.title || job.request.url}
          </span>
          <span className="job-mode">{modeLabel(job, t)}</span>
        </div>
        <span className="job-detail">
          {detailText(job, t)}
          {job.finishedAt ? ` · ${formatDate(job.finishedAt, lang)}` : ''}
        </span>
        <span className="job-status job-status--done">{t('queue.statusDone')}</span>
      </div>

      <div className="job-actions">
        <button className="icon-btn" title={t('tooltip.log')} onClick={() => onLog(job)}>
          <IconTerminal size={17} />
        </button>
        {job.filePath && (
          <button
            className="icon-btn"
            title={t('tooltip.showInFolder')}
            onClick={() => onShow(job.filePath as string)}
          >
            <IconFolder size={17} />
          </button>
        )}
        {job.framesPath && (
          <button
            className="icon-btn"
            title={t('tooltip.showFrames')}
            onClick={() => onShow(job.framesPath as string)}
          >
            <IconImage size={17} />
          </button>
        )}
        <button className="icon-btn" title={t('tooltip.remove')} onClick={() => onRemove(job.id)}>
          <IconTrash size={17} />
        </button>
      </div>
    </div>
  )
}
