import { useState, type ReactNode } from 'react'
import { useI18n } from '../i18n'
import { IconCheck, IconDownload, IconExternal, IconVideo, IconX } from './Icons'

const RELEASE_URL = 'https://github.com/Georg-Meinecke/yt-downloader/releases/latest'

/**
 * Zeigt den fertigen yt-dlp-Befehl an und kopiert ihn auf Klick in die
 * Zwischenablage. Fällt das Clipboard aus, bleibt der Text manuell markierbar.
 */
export function CommandBox ({ command }: { command: string }): ReactNode {
  const { t } = useI18n()
  const [copied, setCopied] = useState(false)
  const [failed, setFailed] = useState(false)

  const copy = async (): Promise<void> => {
    try {
      await navigator.clipboard.writeText(command)
      setCopied(true)
      setFailed(false)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className="command-box">
      <pre className="command-code">{command}</pre>
      <div className="command-actions">
        <button className="ghost-btn" onClick={() => void copy()}>
          {copied && <IconCheck size={15} />}
          {copied ? t('web.cta.copied') : t('web.cta.copy')}
        </button>
        {failed && <span className="field-hint">{t('web.cta.copyFailed')}</span>}
      </div>
    </div>
  )
}

interface WebCtaProps {
  command: string | null
  zip: boolean
  onClose: () => void
}

/** Modal nach Klick auf „Herunterladen“ in der Web-Version. */
export function WebCta ({ command, zip, onClose }: WebCtaProps): ReactNode {
  const { t } = useI18n()
  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="modal">
        <div className="modal-head">
          <div className="modal-title">
            <IconVideo size={18} />
            {t('web.cta.title')}
          </div>
          <button className="icon-btn" title={t('tooltip.close')} onClick={onClose}>
            <IconX size={18} />
          </button>
        </div>

        <div className="modal-body">
          <p className="web-cta-sub">{t('web.cta.sub')}</p>
          {command && (
            <>
              <span className="details-label">{t('web.cta.command')}</span>
              <CommandBox command={command} />
            </>
          )}
          {zip && <p className="field-hint">{t('web.cta.zipNote')}</p>}
        </div>

        <div className="modal-foot">
          <button className="ghost-btn" onClick={onClose}>
            {t('tooltip.close')}
          </button>
          <a className="primary-btn" href={RELEASE_URL} target="_blank" rel="noreferrer">
            <IconDownload size={16} />
            {t('web.getDesktop')}
          </a>
        </div>
      </div>
    </div>
  )
}

interface WebGuideProps {
  command: string | null
}

/** Ersatz für die Warteschlange in der Web-Version: Anleitung + Befehl. */
export function WebGuide ({ command }: WebGuideProps): ReactNode {
  const { t } = useI18n()
  return (
    <section className="card web-guide">
      <div className="web-guide-head">
        <h2>{t('web.guide.title')}</h2>
        <a className="primary-btn" href={RELEASE_URL} target="_blank" rel="noreferrer">
          <IconDownload size={16} />
          {t('web.getDesktop')}
        </a>
      </div>

      <ol className="web-steps">
        <li>{t('web.guide.step1')}</li>
        <li>{t('web.guide.step2')}</li>
        <li>{t('web.guide.step3')}</li>
      </ol>

      <p className="field-hint">{t('web.guide.limits')}</p>

      {command && (
        <div className="web-command">
          <span className="details-label">{t('web.cta.command')}</span>
          <CommandBox command={command} />
        </div>
      )}

      <a className="ghost-btn web-guide-link" href={RELEASE_URL} target="_blank" rel="noreferrer">
        <IconExternal size={15} />
        {t('web.getDesktop')}
      </a>
    </section>
  )
}
