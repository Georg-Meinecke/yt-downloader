import type { ReactNode } from 'react'
import type { Job } from '../../../shared/types'
import { useI18n } from '../i18n'
import { IconRefresh, IconTerminal, IconX } from './Icons'

interface LogModalProps {
  job: Job
  text: string
  onRefresh: () => void
  onClose: () => void
}

/** Vollstaendiges yt-dlp-/FFmpeg-Protokoll eines Jobs. */
export function LogModal ({ job, text, onRefresh, onClose }: LogModalProps): ReactNode {
  const { t } = useI18n()
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--wide" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <span className="modal-title">
            <IconTerminal size={18} /> {t('log.title')}
          </span>
          <button className="icon-btn" title={t('tooltip.close')} onClick={onClose}>
            <IconX size={18} />
          </button>
        </div>

        <div className="modal-body">
          <p className="log-job">{job.request.title || job.request.url}</p>
          <pre className="log-view">{text || t('log.empty')}</pre>
        </div>

        <div className="modal-foot">
          <button className="ghost-btn" onClick={onRefresh}>
            <IconRefresh size={15} /> {t('log.refresh')}
          </button>
          <button className="primary-btn" onClick={onClose}>
            {t('log.close')}
          </button>
        </div>
      </div>
    </div>
  )
}
