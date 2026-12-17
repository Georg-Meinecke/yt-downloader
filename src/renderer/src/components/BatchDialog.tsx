import { useState, type ReactNode } from 'react'
import { parseUrlList } from '../../../shared/url'
import { useI18n } from '../i18n'
import { IconList, IconX } from './Icons'

interface BatchDialogProps {
  onClose: () => void
  onSubmit: (urls: string[]) => void | Promise<void>
}

/** Mehrere Links auf einmal einreihen (Zeilen, Komma oder Leerzeichen). */
export function BatchDialog ({ onClose, onSubmit }: BatchDialogProps): ReactNode {
  const { t } = useI18n()
  const [text, setText] = useState('')
  const urls = parseUrlList(text)

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal batch-modal" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <span className="modal-title">
            <IconList size={18} /> {t('batch.title')}
          </span>
          <button className="icon-btn" title={t('tooltip.close')} onClick={onClose}>
            <IconX size={18} />
          </button>
        </div>

        <div className="modal-body">
          <p className="everything-sub">{t('batch.sub')}</p>
          <textarea
            className="batch-input"
            value={text}
            rows={8}
            spellCheck={false}
            placeholder={t('batch.placeholder')}
            onChange={(event) => setText(event.target.value)}
          />
          <span className="field-hint">{t('batch.count', { count: urls.length })}</span>
        </div>

        <div className="modal-foot">
          <button className="ghost-btn" onClick={onClose}>
            {t('batch.cancel')}
          </button>
          <button
            className="primary-btn"
            disabled={urls.length === 0}
            onClick={() => void onSubmit(urls)}
          >
            {t('batch.submit', { count: urls.length })}
          </button>
        </div>
      </div>
    </div>
  )
}
