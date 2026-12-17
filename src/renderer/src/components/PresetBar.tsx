import type { ReactNode } from 'react'
import type { Preset, Settings } from '../../../shared/types'
import { allPresets, presetMatches, profileFromSettings } from '../../../shared/profile'
import { useI18n } from '../i18n'
import { IconStar, IconX } from './Icons'

interface PresetBarProps {
  settings: Settings
  ui: {
    mode: Preset['mode']
    quality: number
    videoContainer: Preset['videoContainer']
    audioFormat: Preset['audioFormat']
    bothContainer: Preset['bothContainer']
    embedThumbnail: boolean
    zip: boolean
  }
  onApply: (preset: Preset) => void
  onSave: () => void
  onDelete: (id: string) => void
}

/**
 * Smart-Mode-Leiste: Built-in- und eigene Presets als Chips. Ein Klick
 * übernimmt Formatwahl und alle Optionsprofile in einem Schritt.
 */
export function PresetBar ({
  settings,
  ui,
  onApply,
  onSave,
  onDelete
}: PresetBarProps): ReactNode {
  const { t } = useI18n()
  const presets = allPresets(settings.presets)
  const profile = { ...profileFromSettings(settings), embedThumbnail: ui.embedThumbnail }
  const activeId = presets.find((preset) => presetMatches(preset, ui, profile))?.id

  return (
    <div className="preset-bar">
      <div className="preset-chips">
        {presets.map((preset) => (
          <span
            key={preset.id}
            className={`preset-chip${preset.id === activeId ? ' is-active' : ''}`}
          >
            <button className="preset-chip-btn" onClick={() => onApply(preset)}>
              {preset.nameKey ? t(preset.nameKey) : preset.name}
            </button>
            {!preset.builtin && (
              <button
                className="preset-chip-del"
                title={t('preset.delete')}
                onClick={() => onDelete(preset.id)}
              >
                <IconX size={12} />
              </button>
            )}
          </span>
        ))}
      </div>
      <button className="preset-save" onClick={onSave} title={t('preset.saveHint')}>
        <IconStar size={14} /> {t('preset.save')}
      </button>
    </div>
  )
}
