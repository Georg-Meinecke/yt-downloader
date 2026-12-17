import { useMemo, useState, type ReactNode } from 'react'
import type { PlaylistEntry } from '../../../shared/types'
import { useI18n } from '../i18n'
import { formatDuration } from '../utils'
import { IconX } from './Icons'

interface PlaylistPickerProps {
  entries: PlaylistEntry[]
  busy?: boolean
  onClose: () => void
  onConfirm: (ids: string[]) => void | Promise<void>
}

/** Auswahl einzelner Videos aus einer Playlist. */
export function PlaylistPicker ({
  entries,
  busy = false,
  onClose,
  onConfirm
}: PlaylistPickerProps): ReactNode {
  const { t } = useI18n()
  const [selected, setSelected] = useState<Set<string>>(
    () => new Set(entries.map((entry) => entry.id))
  )
  const allSelected = selected.size === entries.length
  const count = selected.size

  const toggle = (id: string): void => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const orderedIds = useMemo(
    () => entries.filter((entry) => selected.has(entry.id)).map((entry) => entry.id),
    [entries, selected]
  )

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className="modal modal--wide" onClick={(event) => event.stopPropagation()}>
        <div className="modal-head">
          <span className="modal-title">{t('picker.title')}</span>
          <button className="icon-btn" title={t('tooltip.close')} onClick={onClose}>
            <IconX size={18} />
          </button>
        </div>

        <div className="modal-body">
          <div className="picker-toolbar">
            <span className="field-hint">{t('picker.count', { count, total: entries.length })}</span>
            <span className="queue-spacer" />
            <button
              className="link-btn"
              onClick={() =>
                setSelected(
                  allSelected ? new Set() : new Set(entries.map((entry) => entry.id))
                )
              }
            >
              {allSelected ? t('picker.selectNone') : t('picker.selectAll')}
            </button>
          </div>

          <ul className="picker-list">
            {entries.map((entry) => (
              <li key={entry.id}>
                <label className="picker-item">
                  <input
                    type="checkbox"
                    checked={selected.has(entry.id)}
                    onChange={() => toggle(entry.id)}
                  />
                  <span className="picker-thumb">
                    {entry.thumbnail
                      ? <img src={entry.thumbnail} alt="" draggable={false} />
                      : <span className="job-thumb-fallback" />}
                  </span>
                  <span className="picker-title" title={entry.title}>{entry.title}</span>
                  {entry.duration > 0 && (
                    <span className="picker-duration">{formatDuration(entry.duration)}</span>
                  )}
                </label>
              </li>
            ))}
          </ul>
        </div>

        <div className="modal-foot">
          <button className="ghost-btn" onClick={onClose}>
            {t('picker.cancel')}
          </button>
          <button
            className="primary-btn"
            disabled={count === 0 || busy}
            onClick={() => void onConfirm(orderedIds)}
          >
            {t('picker.submit', { count })}
          </button>
        </div>
      </div>
    </div>
  )
}
