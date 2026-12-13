import { useEffect, useState, type DragEvent, type ReactNode } from 'react'
import {
  CONVERT_TARGETS,
  type BinInfo,
  type ConvertJob,
  type ConvertQuality,
  type ConvertTargetId,
  type ProbeResult,
  type Settings
} from '../../../shared/types'
import { useI18n } from '../i18n'
import { formatBytes, formatDuration } from '../utils'
import {
  IconCheck,
  IconFile,
  IconFolder,
  IconRefresh,
  IconSliders,
  IconTrash,
  IconX
} from './Icons'

interface ConverterPageProps {
  settings: Settings
  bins: BinInfo
  jobs: ConvertJob[]
  onToast: (message: string) => void
  onUpdateSettings: (patch: Partial<Settings>) => Promise<void> | void
}

function targetDef (id: ConvertTargetId) {
  return CONVERT_TARGETS.find((target) => target.id === id) ?? CONVERT_TARGETS[0]
}

function ConvertRow ({
  job,
  onCancel,
  onRetry,
  onRemove,
  onShow
}: {
  job: ConvertJob
  onCancel: (id: string) => void
  onRetry: (id: string) => void
  onRemove: (id: string) => void
  onShow: (path: string) => void
}): ReactNode {
  const { t, lang } = useI18n()
  const active = job.status === 'downloading'
  const def = targetDef(job.target)
  const indeterminate = active && job.duration <= 0

  let status: string
  switch (job.status) {
    case 'queued':
      status = t('queue.statusQueued')
      break
    case 'downloading': {
      const parts = [`${Math.round(job.progress)} %`]
      if (job.speed) parts.push(job.speed)
      if (job.eta) parts.push(t('queue.eta', { time: job.eta }))
      status = parts.join(' · ')
      break
    }
    case 'processing':
      status = t('queue.statusProcessing')
      break
    case 'done':
      status = t('queue.statusDone')
      break
    case 'error':
      status = job.errorKey ? t(job.errorKey, job.errorVars) : job.error || t('queue.statusError')
      break
    case 'canceled':
      status = t('queue.statusCanceled')
      break
    default:
      status = ''
  }

  const parts = [t(def.labelKey)]
  if (def.kind === 'video' && job.maxHeight > 0) parts.push(`${job.maxHeight}p`)
  if (def.kind === 'audio' && job.target !== 'wav' && job.target !== 'flac') {
    parts.push(`${job.audioBitrate} kbps`)
  }
  if (def.kind === 'image') {
    parts.push(t(`conv.quality.${job.quality}`))
    if (job.frameTime > 0) parts.push(`${job.frameTime}s`)
  }
  if (job.status === 'done' && job.outputSize) parts.push(formatBytes(job.outputSize, lang))

  return (
    <div className={`job job--${job.status}`}>
      <div className="job-thumb conv-thumb">
        <IconFile size={26} />
        {job.status === 'done' && (
          <span className="job-done-badge"><IconCheck size={14} /></span>
        )}
      </div>
      <div className="job-body">
        <div className="job-top">
          <span className="job-title" title={job.outputPath ?? job.inputName}>{job.inputName}</span>
          <span className="job-mode">
            {def.kind === 'video'
              ? t('conv.kindVideo')
              : def.kind === 'audio'
                ? t('conv.kindAudio')
                : t('conv.kindImage')}
          </span>
        </div>
        <span className="job-detail">{parts.join(' · ')}</span>
        {(active || job.status === 'done') && (
          <div className={`bar${indeterminate ? ' bar--indeterminate' : ''}`}>
            <i
              className="bar-fill"
              style={{ width: `${job.status === 'done' || indeterminate ? 100 : job.progress}%` }}
            />
          </div>
        )}
        <span className={`job-status job-status--${job.status}`}>{status}</span>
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
        {job.status === 'done' && job.outputPath && (
          <button
            className="icon-btn"
            title={t('tooltip.showInFolder')}
            onClick={() => onShow(job.outputPath as string)}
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

export function ConverterPage ({
  settings,
  bins,
  jobs,
  onToast,
  onUpdateSettings
}: ConverterPageProps): ReactNode {
  const { t, lang } = useI18n()
  const [files, setFiles] = useState<ProbeResult[]>([])
  const [probing, setProbing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [dragOver, setDragOver] = useState(false)
  const [target, setTarget] = useState<ConvertTargetId>(settings.convertTarget)
  const [quality, setQuality] = useState<ConvertQuality>(settings.convertQuality)
  const [maxHeight, setMaxHeight] = useState(0)
  const [audioBitrate, setAudioBitrate] = useState(192)
  const [metadata, setMetadata] = useState(true)
  const [frameTime, setFrameTime] = useState(0)

  useEffect(() => setTarget(settings.convertTarget), [settings.convertTarget])
  useEffect(() => setQuality(settings.convertQuality), [settings.convertQuality])

  const def = targetDef(target)
  const compatible = (file: ProbeResult): boolean => {
    if (!file.info) return false
    if (def.kind === 'audio') return file.info.hasAudio
    return file.info.hasVideo
  }
  const hasVideoSource = files.some((file) => file.info?.hasVideo && !file.info?.isImage)
  const validCount = files.filter(compatible).length

  const addPaths = async (paths: string[]): Promise<void> => {
    const known = new Set(files.map((file) => file.path.toLowerCase()))
    const unique: string[] = []
    for (const raw of paths) {
      if (!raw) continue
      const lower = raw.toLowerCase()
      if (known.has(lower)) continue
      known.add(lower)
      unique.push(raw)
    }
    if (unique.length === 0) return
    setProbing(true)
    try {
      const probed = await window.api.probeMedia(unique)
      setFiles((prev) => [...prev, ...probed])
    } finally {
      setProbing(false)
    }
  }

  const chooseFiles = async (): Promise<void> => {
    const paths = await window.api.chooseMediaFiles()
    if (paths.length > 0) await addPaths(paths)
  }

  const onDrop = (event: DragEvent<HTMLDivElement>): void => {
    event.preventDefault()
    event.stopPropagation()
    setDragOver(false)
    const paths = Array.from(event.dataTransfer.files)
      .map((file) => window.api.getPathForFile(file))
      .filter(Boolean)
    void addPaths(paths)
  }

  const clearFiles = (): void => {
    if (files.length === 0) return
    if (!window.confirm(t('conv.clearConfirm'))) return
    setFiles([])
  }

  const startConvert = async (): Promise<void> => {
    const ready = files.filter(compatible)
    if (ready.length === 0 || busy) return
    setBusy(true)
    try {
      for (const file of ready) {
        await window.api.convertAdd({
          inputPath: file.path,
          target,
          quality,
          maxHeight,
          audioBitrate,
          metadata,
          frameTime
        })
      }
      onToast(t('conv.queued', { count: ready.length }))
      setFiles([])
    } finally {
      setBusy(false)
    }
  }

  const changeTarget = (value: ConvertTargetId): void => {
    setTarget(value)
    void onUpdateSettings({ convertTarget: value })
  }

  const changeQuality = (value: ConvertQuality): void => {
    setQuality(value)
    void onUpdateSettings({ convertQuality: value })
  }

  const outputDir =
    settings.convertOutDir === 'source'
      ? t('conv.targetDir.source')
      : settings.convertOutDir === 'downloads'
        ? settings.outDir
        : settings.convertOutDir

  return (
    <div className="converter">
      <section className="hero conv-hero">
        <h1>{t('conv.title')}</h1>
        <p className="hero-sub">{t('conv.sub')}</p>
      </section>

      <div
        className={`dropzone${dragOver ? ' is-over' : ''}`}
        onClick={() => void chooseFiles()}
        onDragOver={(event) => {
          event.preventDefault()
          setDragOver(true)
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
        role="button"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') void chooseFiles()
        }}
      >
        <span className="dropzone-icon"><IconFile size={28} /></span>
        <strong>{t('conv.drop')}</strong>
        <span className="dropzone-hint">{probing ? t('hero.analyzing') : t('conv.dropHint')}</span>
        <button
          className="mini-btn"
          onClick={(event) => {
            event.stopPropagation()
            void chooseFiles()
          }}
        >
          {t('conv.chooseFiles')}
        </button>
      </div>

      {files.length > 0 && (
        <section className="card conv-files">
          <div className="conv-files-head">
            <h2>{t('conv.fileCount', { count: files.length })}</h2>
            <span className="queue-spacer" />
            <button className="link-btn" onClick={clearFiles}>
              <IconTrash size={15} /> {t('conv.clear')}
            </button>
          </div>
          <div className="conv-file-list">
            {files.map((file) => {
              const ok = compatible(file)
              const info = file.info
              const meta = info
                ? [
                    formatDuration(info.duration) || t('conv.noDuration'),
                    formatBytes(info.size, lang),
                    info.width && info.height ? `${info.width}×${info.height}` : '',
                    info.videoCodec ? `V ${info.videoCodec}` : '',
                    info.audioCodec ? `A ${info.audioCodec}` : ''
                  ].filter(Boolean).join(' · ')
                : file.error || t('conv.unsupported')
              return (
                <div key={file.path} className={`conv-file${ok ? '' : ' is-incompatible'}`}>
                  <span className="conv-file-icon"><IconFile size={18} /></span>
                  <div className="conv-file-body">
                    <span className="conv-file-name" title={file.path}>{file.name}</span>
                    <span className="conv-file-meta">{meta}</span>
                  </div>
                  {!ok && (
                    <span className="conv-badge">
                      {def.kind === 'video'
                        ? t('conv.incompatibleVideo')
                        : def.kind === 'audio'
                          ? t('conv.incompatibleAudio')
                          : t('conv.incompatibleImage')}
                    </span>
                  )}
                  <button
                    className="icon-btn"
                    title={t('conv.remove')}
                    onClick={() => setFiles((prev) => prev.filter((item) => item.path !== file.path))}
                  >
                    <IconX size={16} />
                  </button>
                </div>
              )
            })}
          </div>
        </section>
      )}

      <section className="card conv-options">
        <div className="conv-options-head">
          <span className="conv-options-title"><IconSliders size={17} /> {t('conv.format')}</span>
          <span className="output-hint">{t('conv.batchHint', { count: validCount })}</span>
        </div>

        <div className="options">
          <label className="field">
            <span className="field-label">{t('conv.format')}</span>
            <select value={target} onChange={(event) => changeTarget(event.target.value as ConvertTargetId)}>
              <optgroup label={t('conv.kindVideo')}>
                {CONVERT_TARGETS.filter((item) => item.kind === 'video').map((item) => (
                  <option key={item.id} value={item.id}>{t(item.labelKey)}</option>
                ))}
              </optgroup>
              <optgroup label={t('conv.kindAudio')}>
                {CONVERT_TARGETS.filter((item) => item.kind === 'audio').map((item) => (
                  <option key={item.id} value={item.id}>{t(item.labelKey)}</option>
                ))}
              </optgroup>
              <optgroup label={t('conv.kindImage')}>
                {CONVERT_TARGETS.filter((item) => item.kind === 'image').map((item) => (
                  <option key={item.id} value={item.id}>{t(item.labelKey)}</option>
                ))}
              </optgroup>
            </select>
            <span className="field-hint">{t('conv.targetHint')}</span>
          </label>

          {(def.kind === 'video' || def.kind === 'image') && (
            <>
              <label className="field">
                <span className="field-label">{t('conv.quality')}</span>
                <select value={quality} onChange={(event) => changeQuality(event.target.value as ConvertQuality)}>
                  <option value="high">{t('conv.quality.high')}</option>
                  <option value="balanced">{t('conv.quality.balanced')}</option>
                  <option value="small">{t('conv.quality.small')}</option>
                </select>
                <span className="field-hint">{t('conv.qualityHint')}</span>
              </label>
              <label className="field">
                <span className="field-label">{t('conv.resolution')}</span>
                <select value={maxHeight} onChange={(event) => setMaxHeight(Number(event.target.value))}>
                  <option value={0}>{t('conv.resolution.original')}</option>
                  <option value={1080}>1080p</option>
                  <option value={720}>720p</option>
                  <option value={480}>480p</option>
                </select>
                <span className="field-hint">{t('conv.resolutionHint')}</span>
              </label>
            </>
          )}

          {def.kind === 'image' && (
            <label className="field">
              <span className="field-label">{t('conv.frameTime')}</span>
              <input
                type="number"
                min={0}
                step={1}
                value={frameTime}
                disabled={!hasVideoSource}
                onChange={(event) => setFrameTime(Math.max(0, Number(event.target.value) || 0))}
              />
              <span className="field-hint">
                {hasVideoSource ? t('conv.frameTimeHint') : t('conv.frameTimeImagesOnly')}
              </span>
            </label>
          )}

          {def.kind === 'audio' && target !== 'wav' && target !== 'flac' && (
            <label className="field">
              <span className="field-label">{t('conv.audioBitrate')}</span>
              <select value={audioBitrate} onChange={(event) => setAudioBitrate(Number(event.target.value))}>
                <option value={128}>128 kbps</option>
                <option value={192}>192 kbps</option>
                <option value={256}>256 kbps</option>
                <option value={320}>320 kbps</option>
              </select>
              <span className="field-hint">{t('conv.bitrateHint')}</span>
            </label>
          )}

          <div className="field field--target">
            <span className="field-label">{t('conv.targetDir')}</span>
            <div className="target-row">
              <span className="target-path" title={outputDir}>{outputDir}</span>
              <button
                className="mini-btn"
                onClick={() => void window.api.openDataDir()}
                title={t('tooltip.openFolder')}
              >
                <IconFolder size={15} />
              </button>
            </div>
          </div>
        </div>

        <div className="conv-bottom">
          <label className="checkbox-row">
            <input
              type="checkbox"
              checked={metadata}
              onChange={(event) => setMetadata(event.target.checked)}
            />
            <span>{t('conv.metadata')}</span>
          </label>
          <button
            className="primary-btn primary-btn--big"
            onClick={() => void startConvert()}
            disabled={busy || validCount === 0}
          >
            <IconSliders size={18} />
            {busy ? t('conv.converting') : t('conv.convert')}
          </button>
        </div>
      </section>

      <section className="queue">
        <div className="queue-head">
          <h2>{t('conv.queueTitle')}</h2>
          {jobs.length > 0 && <span className="queue-count">{jobs.length}</span>}
        </div>
        {jobs.length === 0
          ? <p className="queue-empty">{t('conv.queueEmpty')}</p>
          : (
            <div className="job-list">
              {jobs.map((job) => (
                <ConvertRow
                  key={job.id}
                  job={job}
                  onCancel={(id) => void window.api.convertCancel(id)}
                  onRetry={(id) => void window.api.convertRetry(id)}
                  onRemove={(id) => void window.api.convertRemove(id)}
                  onShow={(path) => void window.api.showItem(path)}
                />
              ))}
            </div>
          )}
      </section>

      <p className="conv-tools-hint">
        {bins.ffmpeg ? t('app.footerTools') : t('app.toolsMissingBadge')}
      </p>
    </div>
  )
}
