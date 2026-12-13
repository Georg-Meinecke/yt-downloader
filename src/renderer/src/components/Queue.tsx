import type { ReactNode } from 'react'
import type { Job } from '../../../shared/types'
import { useI18n } from '../i18n'
import { formatDate } from '../utils'
import { IconCheck, IconFolder, IconRefresh, IconTrash, IconX } from './Icons'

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
  if (request.bundle) {
    return `${qualityLabel(request.quality, t)} · ${
      request.bundle.zip ? t('queue.zip') : t('queue.files')
    }`
  }
  if (request.mode === 'video') {
    return `${qualityLabel(request.quality, t)} · ${request.videoContainer.toUpperCase()}${zipMark}`
  }
  if (request.mode === 'audio') return `${request.audioFormat.toUpperCase()}${zipMark}`
  return `${qualityLabel(request.quality, t)} · ${request.bothContainer.toUpperCase()}${zipMark}`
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
    case 'queued':
      return t('queue.statusQueued')
    case 'downloading': {
      const parts: string[] = []
      if (job.bundleStage) {
        parts.push(
          t('queue.part', {
            index: job.bundleStage.partIndex,
            count: job.bundleStage.partCount,
            part: t(`bundle.part.${job.bundleStage.part}`)
          })
        )
      }
      if (job.progress > 0) parts.push(`${Math.round(job.progress)} %`)
      if (job.speed) parts.push(job.speed)
      if (job.eta) parts.push(t('queue.eta', { time: job.eta }))
      return parts.length > 0 ? parts.join(' · ') : t('queue.statusStarting')
    }
    case 'processing':
      if (job.bundleStage?.part === 'zip') {
        return t('queue.zipping', { progress: Math.round(job.progress) })
      }
      return t('queue.statusProcessing')
    case 'done':
      return t('queue.statusDone')
    case 'error':
      return job.errorKey ? t(job.errorKey, job.errorVars) : job.error || t('queue.statusError')
    case 'canceled':
      return t('queue.statusCanceled')
  }
}

interface JobRowProps {
  job: Job
  onCancel: (id: string) => void
  onRetry: (id: string) => void
  onRemove: (id: string) => void
  onShow: (path: string) => void
}

export function JobRow ({ job, onCancel, onRetry, onRemove, onShow }: JobRowProps): ReactNode {
  const { t } = useI18n()
  const active = job.status === 'downloading' || job.status === 'processing'
  const indeterminate = job.status === 'processing' && job.bundleStage?.part !== 'zip'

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

        {(active || job.status === 'done') && (
          <div className={`bar${indeterminate ? ' bar--indeterminate' : ''}`}>
            <i
              className="bar-fill"
              style={{ width: `${indeterminate ? 100 : job.progress}%` }}
            />
          </div>
        )}

        <span className={`job-status job-status--${job.status}`}>
          {statusText(job, t)}
        </span>
      </div>

      <div className="job-actions">
        {active && (
          <button className="icon-btn" title={t('tooltip.cancel')} onClick={() => onCancel(job.id)}>
            <IconX size={17} />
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
        {!active && (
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
}

export function HistoryRow ({ job, onRemove, onShow }: HistoryRowProps): ReactNode {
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
        {job.filePath && (
          <button
            className="icon-btn"
            title={t('tooltip.showInFolder')}
            onClick={() => onShow(job.filePath as string)}
          >
            <IconFolder size={17} />
          </button>
        )}
        <button className="icon-btn" title={t('tooltip.remove')} onClick={() => onRemove(job.id)}>
          <IconTrash size={17} />
        </button>
      </div>
    </div>
  )
}
