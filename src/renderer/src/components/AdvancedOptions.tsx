import type { ReactNode } from 'react'
import { isValidTime } from '../../../shared/args'
import {
  AUDIO_BITRATES,
  MAX_FPS_VALUES,
  SPONSOR_CATEGORIES,
  VIDEO_CODECS
} from '../../../shared/types'
import type {
  AudioBitrate,
  AudioFormat,
  FrameFormat,
  MaxFps,
  Mode,
  Settings,
  SponsorCategory,
  VideoCodec
} from '../../../shared/types'
import { isWeb } from '../api'
import { useI18n } from '../i18n'
import { IconChevron, IconSliders } from './Icons'

/** Ausschnitt eines Videos – pro Download gesetzt, nicht in den Einstellungen. */
export interface SectionRange {
  start: string
  end: string
}

interface AdvancedOptionsProps {
  settings: Settings
  mode: Mode
  audioFormat: AudioFormat
  section: SectionRange
  onPatch: (patch: Partial<Settings>) => void
  onSectionChange: (section: SectionRange) => void
}

/**
 * Einklappbare „Erweiterte Optionen“ unter der Download-Leiste.
 *
 * Die Komponente wird von der Desktop-App **und** der Web-Version gerendert
 * und schreibt direkt in die Einstellungen – dadurch gelten dieselben Optionen
 * für den echten Download und den kopierbaren yt-dlp-Befehl.
 */
export function AdvancedOptions ({
  settings,
  mode,
  audioFormat,
  section,
  onPatch,
  onSectionChange
}: AdvancedOptionsProps): ReactNode {
  const { t } = useI18n()
  const hasVideo = mode !== 'audio'
  const lossyAudio = audioFormat === 'mp3' || audioFormat === 'm4a'
  const sponsorOn = settings.sponsorBlock !== 'off'
  const startInvalid = section.start.trim() !== '' && !isValidTime(section.start)
  const endInvalid = section.end.trim() !== '' && !isValidTime(section.end)

  const toggleCategory = (category: SponsorCategory): void => {
    const current = settings.sponsorBlockCategories
    const next = current.includes(category)
      ? current.filter((item) => item !== category)
      : SPONSOR_CATEGORIES.filter(
          (item) => item === category || current.includes(item)
        )
    onPatch({ sponsorBlockCategories: next })
  }

  return (
    <details className="advanced">
      <summary className="advanced-toggle">
        <IconSliders size={15} />
        <span>{t('advanced.title')}</span>
        <IconChevron size={14} className="advanced-chevron" />
      </summary>

      <div className="advanced-body">
        {hasVideo && (
          <div className="advanced-group">
            <h4 className="advanced-head">{t('advanced.quality')}</h4>
            <div className="settings-grid">
              <label className="field">
                <span className="field-label">{t('field.videoCodec')}</span>
                <select
                  value={settings.videoCodec}
                  onChange={(event) =>
                    onPatch({ videoCodec: event.target.value as VideoCodec })
                  }
                >
                  {VIDEO_CODECS.map((codec) => (
                    <option key={codec} value={codec}>{t(`codec.${codec}`)}</option>
                  ))}
                </select>
              </label>

              <label className="field">
                <span className="field-label">{t('field.maxFps')}</span>
                <select
                  value={settings.maxFps}
                  onChange={(event) =>
                    onPatch({ maxFps: Number(event.target.value) as MaxFps })
                  }
                >
                  {MAX_FPS_VALUES.map((fps) => (
                    <option key={fps} value={fps}>
                      {fps === 0 ? t('fps.auto') : t('fps.value', { value: fps })}
                    </option>
                  ))}
                </select>
              </label>

              {settings.subtitleLangs.length > 0 && (
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={settings.embedSubs}
                    onChange={(event) => onPatch({ embedSubs: event.target.checked })}
                  />
                  <span>{t('field.embedSubs')}</span>
                </label>
              )}

              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={settings.splitChapters}
                  onChange={(event) => onPatch({ splitChapters: event.target.checked })}
                />
                <span>{t('field.splitChapters')}</span>
              </label>
            </div>
          </div>
        )}

        {mode === 'audio' && lossyAudio && (
          <div className="advanced-group">
            <h4 className="advanced-head">{t('advanced.audio')}</h4>
            <div className="settings-grid">
              <label className="field">
                <span className="field-label">{t('field.audioBitrate')}</span>
                <select
                  value={settings.audioBitrate}
                  onChange={(event) =>
                    onPatch({ audioBitrate: Number(event.target.value) as AudioBitrate })
                  }
                >
                  {AUDIO_BITRATES.map((bitrate) => (
                    <option key={bitrate} value={bitrate}>
                      {t('bitrate.kbps', { value: bitrate })}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </div>
        )}

        {hasVideo && (
          <div className="advanced-group">
            <h4 className="advanced-head">{t('advanced.sponsor')}</h4>
            <div className="settings-grid">
              <label className="field">
                <span className="field-label">{t('sponsor.mode')}</span>
                <select
                  value={settings.sponsorBlock}
                  onChange={(event) =>
                    onPatch({ sponsorBlock: event.target.value as Settings['sponsorBlock'] })
                  }
                >
                  <option value="off">{t('sponsor.off')}</option>
                  <option value="mark">{t('sponsor.mark')}</option>
                  <option value="remove">{t('sponsor.remove')}</option>
                </select>
              </label>
            </div>

            <div className="chip-row">
              {SPONSOR_CATEGORIES.map((category) => (
                <button
                  key={category}
                  type="button"
                  className={`chip${settings.sponsorBlockCategories.includes(category) ? ' is-active' : ''}`}
                  disabled={!sponsorOn}
                  onClick={() => toggleCategory(category)}
                >
                  {t(`sponsor.category.${category}`)}
                </button>
              ))}
            </div>

            <p className="field-hint">
              {sponsorOn && settings.sponsorBlockCategories.length === 0
                ? t('sponsor.noneSelected')
                : t('sponsor.hint')}
            </p>
          </div>
        )}

        <div className="advanced-group">
          <h4 className="advanced-head">{t('advanced.clip')}</h4>
          <div className="settings-grid">
            <label className="field">
              <span className="field-label">{t('field.sectionStart')}</span>
              <input
                type="text"
                inputMode="numeric"
                spellCheck={false}
                placeholder="01:30"
                value={section.start}
                onChange={(event) =>
                  onSectionChange({ ...section, start: event.target.value })
                }
              />
            </label>
            <label className="field">
              <span className="field-label">{t('field.sectionEnd')}</span>
              <input
                type="text"
                inputMode="numeric"
                spellCheck={false}
                placeholder="04:15"
                value={section.end}
                onChange={(event) =>
                  onSectionChange({ ...section, end: event.target.value })
                }
              />
            </label>
          </div>
          <p className="field-hint">
            {startInvalid || endInvalid
              ? t('field.sectionInvalid')
              : t('field.sectionHint')}
          </p>
        </div>

        <div className="advanced-group">
          <h4 className="advanced-head">{t('advanced.files')}</h4>
          <div className="settings-grid">
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.writeInfoJson}
                onChange={(event) => onPatch({ writeInfoJson: event.target.checked })}
              />
              <span>{t('field.infoJson')}</span>
            </label>
            <label className="checkbox-row">
              <input
                type="checkbox"
                checked={settings.writeDescription}
                onChange={(event) => onPatch({ writeDescription: event.target.checked })}
              />
              <span>{t('field.description')}</span>
            </label>
            {!isWeb && hasVideo && (
              <label className="checkbox-row">
                <input
                  type="checkbox"
                  checked={settings.framesZip}
                  disabled={settings.splitChapters}
                  onChange={(event) => onPatch({ framesZip: event.target.checked })}
                />
                <span>{t('field.framesZip')}</span>
              </label>
            )}
            {!isWeb && hasVideo && settings.framesZip && !settings.splitChapters && (
              <label className="field">
                <span className="field-label">{t('field.framesFormat')}</span>
                <select
                  value={settings.framesFormat}
                  onChange={(event) =>
                    onPatch({ framesFormat: event.target.value as FrameFormat })
                  }
                >
                  <option value="jpg">{t('frames.formatJpg')}</option>
                  <option value="png">{t('frames.formatPng')}</option>
                </select>
              </label>
            )}
          </div>
          {!isWeb && hasVideo && settings.framesZip && (
            <p className="field-hint">
              {settings.splitChapters ? t('field.framesSplitHint') : t('field.framesHint')}
            </p>
          )}
        </div>
      </div>
    </details>
  )
}
