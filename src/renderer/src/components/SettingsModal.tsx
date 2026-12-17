import { useState, type ReactNode } from 'react'
import type {
  Accent,
  BinInfo,
  ConvertQuality,
  ConvertTargetId,
  CookiesBrowser,
  Language,
  Mode,
  RepairProgress,
  Settings,
  ThemeName,
  UpdateState
} from '../../../shared/types'
import { api, isWeb } from '../api'
import { CONVERT_TARGETS, COOKIES_BROWSERS, FRAGMENT_VALUES, RATE_LIMITS } from '../../../shared/types'
import { parseSubtitleLangs } from '../../../shared/download-options'
import { LANGUAGES } from '../../../shared/i18n'
import { useI18n } from '../i18n'
import { ACCENT_COLORS } from '../theme'
import { IconExternal, IconFolder, IconGear, IconRefresh, IconX } from './Icons'

interface SettingsModalProps {
  settings: Settings
  bins: BinInfo
  update: UpdateState
  initialTab?: SettingsTab
  onClose: () => void
  onSaved: (settings: Settings, reset?: boolean) => void
  onAppearance: (patch: Partial<Settings>) => Promise<void> | void
  onToast: (message: string) => void
  onRefreshState: () => Promise<void>
  repairing: boolean
  repairProgress: RepairProgress | null
  repairTools: () => Promise<void>
}

export type SettingsTab = 'appearance' | 'downloads' | 'access' | 'tools'

const THEMES: ThemeName[] = ['dark', 'light', 'amoled', 'system']
const ACCENTS: Accent[] = ['red', 'blue', 'violet', 'green', 'pink']
const MODES: Mode[] = ['video', 'audio', 'both']
const QUALITIES = [0, 2160, 1440, 1080, 720, 480, 360]
const COOKIES: CookiesBrowser[] = COOKIES_BROWSERS
const CONVERT_QUALITIES: ConvertQuality[] = ['high', 'balanced', 'small']

function qualityKey (value: number): string {
  if (value === 0) return 'quality.best'
  if (value >= 2160) return 'quality.4k'
  if (value >= 1440) return 'quality.2k'
  if (value >= 1080) return 'quality.1080'
  if (value >= 720) return 'quality.720'
  if (value >= 480) return 'quality.480'
  return 'quality.360'
}

export function SettingsModal ({
  settings,
  bins,
  update,
  initialTab = 'appearance',
  onClose,
  onSaved,
  onAppearance,
  onToast,
  onRefreshState,
  repairing,
  repairProgress,
  repairTools
}: SettingsModalProps): ReactNode {
  const { t } = useI18n()
  const [tab, setTab] = useState<SettingsTab>(initialTab)
  const [draft, setDraft] = useState<Settings>({ ...settings })
  const [subtitleText, setSubtitleText] = useState(settings.subtitleLangs.join(', '))
  const [saving, setSaving] = useState(false)
  const [updating, setUpdating] = useState(false)
  const [updateMessage, setUpdateMessage] = useState<string | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [installingUpdate, setInstallingUpdate] = useState(false)

  const patch = (values: Partial<Settings>): void => setDraft((d) => ({ ...d, ...values }))

  const preview = (values: Partial<Settings>): void => {
    patch(values)
    void onAppearance(values)
  }

  const chooseFolder = async (target: 'outDir' | 'convertOutDir'): Promise<void> => {
    const selected = await api.chooseFolder()
    if (!selected) return
    patch({ [target]: selected } as Partial<Settings>)
  }

  const save = async (): Promise<void> => {
    setSaving(true)
    try {
      const saved = await api.updateSettings(draft)
      onSaved(saved)
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const updateYtDlp = async (): Promise<void> => {
    setUpdating(true)
    setUpdateMessage(null)
    try {
      const result = await api.updateYtDlp()
      setUpdateMessage(result.message)
      await onRefreshState()
    } finally {
      setUpdating(false)
    }
  }

  const reset = async (): Promise<void> => {
    if (!window.confirm(t('settings.confirmReset'))) return
    const resetSettings = await api.resetSettings()
    setDraft(resetSettings)
    setSubtitleText(resetSettings.subtitleLangs.join(', '))
    onSaved(resetSettings, true)
    onToast(t('app.toastReset'))
    onClose()
  }

  const checkAppUpdate = async (): Promise<void> => {
    setCheckingUpdate(true)
    try {
      await api.checkAppUpdate()
      await onRefreshState()
    } finally {
      setCheckingUpdate(false)
    }
  }

  const installAppUpdate = async (): Promise<void> => {
    setInstallingUpdate(true)
    try {
      await api.installAppUpdate()
    } finally {
      setInstallingUpdate(false)
    }
  }

  const updateStatusText = (): string => {
    switch (update.phase) {
      case 'disabled': {
        const reason =
          update.disabledReason === 'portable'
            ? 'disabledPortable'
            : update.disabledReason === 'platform'
              ? 'disabledPlatform'
              : 'disabledDev'
        return t(`update.phase.${reason}`)
      }
      case 'checking':
        return t('update.phase.checking')
      case 'up-to-date':
        return t('update.phase.upToDate', { version: update.currentVersion })
      case 'available':
        return t('update.phase.available', { version: update.latestVersion ?? '' })
      case 'downloading':
        return t('update.phase.downloading', { progress: update.progress ?? 0 })
      case 'ready':
        return t('update.phase.ready', { version: update.latestVersion ?? '' })
      case 'installing':
        return t('update.phase.installing')
      case 'error':
        return t('update.phase.error')
      default:
        return t('update.phase.idle')
    }
  }

  const convertOutValue =
    draft.convertOutDir === 'source' || draft.convertOutDir === 'downloads'
      ? draft.convertOutDir
      : 'custom'

  return (
    <div
      className="modal-overlay"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
    >
      <div className="modal modal--wide">
        <div className="modal-head">
          <div className="modal-title">
            <IconGear size={19} />
            {t('settings.title')}
          </div>
          <button className="icon-btn" onClick={onClose} title={t('tooltip.close')}>
            <IconX size={18} />
          </button>
        </div>

        <div className="settings-tabs">
          {(isWeb
            ? (['appearance', 'downloads'] as SettingsTab[])
            : (['appearance', 'downloads', 'access', 'tools'] as SettingsTab[])
          ).map((id) => (
            <button
              key={id}
              className={`settings-tab${tab === id ? ' is-active' : ''}`}
              onClick={() => setTab(id)}
            >
              {t(`settings.tab.${id}`)}
            </button>
          ))}
        </div>

        <div className="modal-body">
          {tab === 'appearance' && (
            <>
              <div className="settings-group">
                <h3>{t('settings.language')}</h3>
                <div className="settings-grid">
                  <label className="field">
                    <select
                      value={draft.language}
                      onChange={(event) => preview({ language: event.target.value as Language })}
                    >
                      {LANGUAGES.map((entry) => (
                        <option key={entry.code} value={entry.code}>
                          {entry.nativeName}
                        </option>
                      ))}
                    </select>
                    <span className="field-hint">{t('settings.languageHint')}</span>
                  </label>
                </div>
              </div>

              <div className="settings-group">
                <h3>{t('settings.theme')}</h3>
                <div className="theme-grid">
                  {THEMES.map((theme) => (
                    <button
                      key={theme}
                      className={`theme-tile${draft.theme === theme ? ' is-active' : ''}`}
                      data-preview={theme}
                      onClick={() => preview({ theme })}
                    >
                      <span className="theme-preview">
                        <span className="theme-preview-bar" />
                        <span className="theme-preview-card" />
                        <span className="theme-preview-card theme-preview-card--small" />
                      </span>
                      <span className="theme-name">{t(`settings.theme.${theme}`)}</span>
                    </button>
                  ))}
                </div>
                <p className="field-hint">{t('settings.themeHint')}</p>
              </div>

              <div className="settings-group">
                <h3>{t('settings.accent')}</h3>
                <div className="accent-grid">
                  {ACCENTS.map((accent) => {
                    const [from, to] = ACCENT_COLORS[accent]
                    return (
                      <button
                        key={accent}
                        className={`accent-swatch${draft.accent === accent ? ' is-active' : ''}`}
                        title={t(`settings.accent.${accent}`)}
                        onClick={() => preview({ accent })}
                      >
                        <span
                          className="accent-dot"
                          style={{ background: `linear-gradient(135deg, ${from}, ${to})` }}
                        />
                        <span>{t(`settings.accent.${accent}`)}</span>
                      </button>
                    )
                  })}
                </div>
                <p className="field-hint">{t('settings.accentHint')}</p>
              </div>
              <p className="field-hint">{t('settings.appearanceHint')}</p>
            </>
          )}

          {tab === 'downloads' && (
            <>
              <div className="settings-group">
                <h3>{t('settings.storage')}</h3>
                {isWeb ? (
                  <p className="field-hint">{t('web.targetHint')}</p>
                ) : (
                  <div className="folder-row">
                    <span className="folder-path" title={draft.outDir}>{draft.outDir}</span>
                    <button className="mini-btn" onClick={() => void chooseFolder('outDir')}>
                      <IconFolder size={15} /> {t('field.change')}
                    </button>
                  </div>
                )}
              </div>

              <div className="settings-group">
                <h3>{t('settings.defaults')}</h3>
                <div className="settings-grid">
                  <label className="field">
                    <span className="field-label">{t('settings.standardMode')}</span>
                    <select
                      value={draft.defaultMode}
                      onChange={(event) => patch({ defaultMode: event.target.value as Mode })}
                    >
                      {MODES.map((mode) => (
                        <option key={mode} value={mode}>{t(`mode.${mode}`)}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">{t('settings.standardQuality')}</span>
                    <select
                      value={draft.defaultQuality}
                      onChange={(event) => patch({ defaultQuality: Number(event.target.value) })}
                    >
                      {QUALITIES.map((quality) => (
                        <option key={quality} value={quality}>{t(qualityKey(quality))}</option>
                      ))}
                    </select>
                  </label>
                  {!isWeb && (
                    <label className="field">
                      <span className="field-label">{t('settings.maxParallel')}</span>
                      <select
                        value={draft.maxParallel}
                        onChange={(event) => patch({ maxParallel: Number(event.target.value) })}
                      >
                        <option value={1}>1</option>
                        <option value={2}>2</option>
                        <option value={3}>3</option>
                      </select>
                      <span className="field-hint">{t('settings.maxParallelHint')}</span>
                    </label>
                  )}
                  <div className="field">
                    <span className="field-label">{t('settings.subtitles')}</span>
                    <input
                      type="text"
                      value={subtitleText}
                      placeholder="de, en, es"
                      spellCheck={false}
                      onChange={(event) => {
                        setSubtitleText(event.target.value)
                        patch({ subtitleLangs: parseSubtitleLangs(event.target.value) })
                      }}
                    />
                    <span className="field-hint">{t('settings.subtitleLangsHint')}</span>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={draft.includeAutoSubs}
                        onChange={(event) => patch({ includeAutoSubs: event.target.checked })}
                      />
                      <span>{t('settings.includeAutoSubs')}</span>
                    </label>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={draft.embedSubs}
                        disabled={draft.subtitleLangs.length === 0}
                        onChange={(event) => patch({ embedSubs: event.target.checked })}
                      />
                      <span>{t('field.embedSubs')}</span>
                    </label>
                  </div>
                  <label className="field">
                    <span className="field-label">{t('settings.playlistMode')}</span>
                    <select
                      value={draft.playlistMode}
                      onChange={(event) =>
                        patch({ playlistMode: event.target.value as Settings['playlistMode'] })
                      }
                    >
                      <option value="single">{t('settings.playlist.single')}</option>
                      <option value="all">{t('settings.playlist.all')}</option>
                    </select>
                    <span className="field-hint">{t('settings.playlistHint')}</span>
                  </label>
                </div>

                <label className="field">
                  <span className="field-label">{t('settings.filenameTemplate')}</span>
                  <input
                    type="text"
                    value={draft.filenameTemplate}
                    onChange={(event) => patch({ filenameTemplate: event.target.value })}
                    placeholder="%(title)s [%(id)s].%(ext)s"
                    spellCheck={false}
                  />
                  <span className="field-hint">{t('settings.filenameHint')}</span>
                </label>

                {!isWeb && (
                  <>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={draft.notifyOnDone}
                        onChange={(event) => patch({ notifyOnDone: event.target.checked })}
                      />
                      <span>{t('settings.notify')}</span>
                    </label>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={draft.saveHistory}
                        onChange={(event) => patch({ saveHistory: event.target.checked })}
                      />
                      <span>{t('settings.saveHistory')}</span>
                    </label>
                    <label className="checkbox-row">
                      <input
                        type="checkbox"
                        checked={draft.skipDownloaded}
                        onChange={(event) => patch({ skipDownloaded: event.target.checked })}
                      />
                      <span>{t('settings.skipDownloaded')}</span>
                    </label>
                    <button
                      type="button"
                      className="btn btn-ghost"
                      onClick={() => {
                        void api.clearArchive()
                        onToast(t('settings.archiveCleared'))
                      }}
                    >
                      {t('settings.clearArchive')}
                    </button>
                  </>
                )}
              </div>

              <div className="settings-group">
                <h3>{t('settings.thumbnail')}</h3>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.saveThumbnail}
                    onChange={(event) => patch({ saveThumbnail: event.target.checked })}
                  />
                  <span>{t('settings.saveThumbnailHint')}</span>
                </label>
                <label className="field">
                  <span className="field-label">{t('settings.thumbnailFormat')}</span>
                  <select
                    value={draft.thumbnailFormat}
                    disabled={!draft.saveThumbnail}
                    onChange={(event) =>
                      patch({ thumbnailFormat: event.target.value as Settings['thumbnailFormat'] })
                    }
                  >
                    <option value="jpg">JPG</option>
                    <option value="png">PNG</option>
                    <option value="webp">WebP</option>
                  </select>
                </label>
              </div>

              <div className="settings-group">
                <h3>{t('settings.network')}</h3>
                <div className="settings-grid">
                  <label className="field">
                    <span className="field-label">{t('settings.rateLimit')}</span>
                    <select
                      value={draft.rateLimit}
                      onChange={(event) => patch({ rateLimit: event.target.value })}
                    >
                      <option value="">{t('settings.rateLimit.unlimited')}</option>
                      {RATE_LIMITS.filter(Boolean).map((limit) => (
                        <option key={limit} value={limit}>{limit}</option>
                      ))}
                    </select>
                    <span className="field-hint">{t('settings.rateLimitHint')}</span>
                  </label>
                  <label className="field">
                    <span className="field-label">{t('settings.fragments')}</span>
                    <select
                      value={draft.concurrentFragments}
                      onChange={(event) =>
                        patch({ concurrentFragments: Number(event.target.value) })
                      }
                    >
                      {FRAGMENT_VALUES.map((value) => (
                        <option key={value} value={value}>{value}</option>
                      ))}
                    </select>
                    <span className="field-hint">{t('settings.fragmentsHint')}</span>
                  </label>
                </div>
                <label className="field">
                  <span className="field-label">{t('settings.proxy')}</span>
                  <input
                    type="text"
                    value={draft.proxy}
                    placeholder="http://127.0.0.1:8080"
                    spellCheck={false}
                    onChange={(event) => patch({ proxy: event.target.value })}
                  />
                  <span className="field-hint">{t('settings.proxyHint')}</span>
                </label>
                <label className="field">
                  <span className="field-label">{t('settings.extraArgs')}</span>
                  <input
                    type="text"
                    value={draft.extraArgs}
                    placeholder="--no-mtime"
                    spellCheck={false}
                    onChange={(event) => patch({ extraArgs: event.target.value })}
                  />
                  <span className="field-hint">{t('settings.extraArgsHint')}</span>
                </label>
              </div>

              {!isWeb && (
              <div className="settings-group">
                <h3>{t('settings.converter')}</h3>
                <div className="settings-grid">
                  <label className="field">
                    <span className="field-label">{t('settings.convertTarget')}</span>
                    <select
                      value={draft.convertTarget}
                      onChange={(event) =>
                        patch({ convertTarget: event.target.value as ConvertTargetId })
                      }
                    >
                      {CONVERT_TARGETS.map((target) => (
                        <option key={target.id} value={target.id}>{t(target.labelKey)}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">{t('conv.quality')}</span>
                    <select
                      value={draft.convertQuality}
                      onChange={(event) =>
                        patch({ convertQuality: event.target.value as ConvertQuality })
                      }
                    >
                      {CONVERT_QUALITIES.map((quality) => (
                        <option key={quality} value={quality}>{t(`conv.quality.${quality}`)}</option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span className="field-label">{t('settings.convertOutDir')}</span>
                    <select
                      value={convertOutValue}
                      onChange={(event) => {
                        const value = event.target.value
                        if (value === 'custom') {
                          void chooseFolder('convertOutDir')
                        } else {
                          patch({ convertOutDir: value })
                        }
                      }}
                    >
                      <option value="source">{t('settings.convertOutDir.source')}</option>
                      <option value="downloads">{t('settings.convertOutDir.downloads')}</option>
                      <option value="custom">{t('settings.convertOutDir.custom')}</option>
                    </select>
                    <span className="field-hint">{t('settings.convertOutDirHint')}</span>
                  </label>
                  <label className="field">
                    <span className="field-label">{t('settings.convertSuffix')}</span>
                    <input
                      type="text"
                      value={draft.convertSuffix}
                      onChange={(event) => patch({ convertSuffix: event.target.value })}
                      placeholder="_konvertiert"
                      spellCheck={false}
                    />
                    <span className="field-hint">{t('settings.convertSuffixHint')}</span>
                  </label>
                </div>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.convertOverwrite}
                    onChange={(event) => patch({ convertOverwrite: event.target.checked })}
                  />
                  <span>{t('settings.convertOverwrite')}</span>
                </label>
                <p className="field-hint">{t('settings.convertOverwriteHint')}</p>
              </div>
              )}

              {isWeb && <p className="field-hint">{t('web.settingsHint')}</p>}
            </>
          )}

          {tab === 'access' && (
            <>
              <div className="settings-group">
                <h3>{t('settings.cookies')}</h3>
                <label className="field">
                  <select
                    value={draft.cookiesBrowser}
                    onChange={(event) =>
                      patch({ cookiesBrowser: event.target.value as CookiesBrowser })
                    }
                  >
                    {COOKIES.map((browser) => (
                      <option key={browser} value={browser}>
                        {t(`settings.cookies.${browser}`)}
                      </option>
                    ))}
                  </select>
                  <span className="field-hint">{t('settings.cookiesHint')}</span>
                </label>
              </div>

              <div className="settings-group">
                <h3>{t('settings.metadata')}</h3>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.embedMeta}
                    onChange={(event) => patch({ embedMeta: event.target.checked })}
                  />
                  <span>{t('settings.embedMeta')}</span>
                </label>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.embedThumbnail}
                    onChange={(event) => patch({ embedThumbnail: event.target.checked })}
                  />
                  <span>{t('settings.embedThumbnail')}</span>
                </label>
              </div>
            </>
          )}

          {tab === 'tools' && (
            <>
              <div className="settings-group">
                <h3>{t('update.section')}</h3>
                <div className="tool-row">
                  <div className="tool-info">
                    <span className="tool-name">YT Downloader</span>
                    <span className="tool-value">
                      {t('update.current')}: {update.currentVersion}
                    </span>
                  </div>
                  <button
                    className="mini-btn"
                    onClick={() => void checkAppUpdate()}
                    disabled={
                      checkingUpdate || update.phase === 'disabled' || update.phase === 'installing'
                    }
                  >
                    <IconRefresh
                      size={15}
                      className={checkingUpdate || update.phase === 'checking' ? 'spin' : undefined}
                    />
                    {checkingUpdate || update.phase === 'checking'
                      ? t('update.phase.checking')
                      : t('update.check')}
                  </button>
                </div>

                <p className={`update-status update-status--${update.phase}`} title={update.error}>
                  {updateStatusText()}
                </p>
                {update.phase === 'downloading' && (
                  <div className="update-progress">
                    <span style={{ width: `${update.progress ?? 0}%` }} />
                  </div>
                )}
                {update.canInstall && update.phase !== 'installing' && (
                  <button
                    className="primary-btn"
                    onClick={() => void installAppUpdate()}
                    disabled={installingUpdate}
                  >
                    <IconRefresh size={16} className={installingUpdate ? 'spin' : undefined} />
                    {update.installMode === 'manual'
                      ? t('update.installManual')
                      : t('update.install')}
                  </button>
                )}

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.autoInstallUpdates}
                    onChange={(event) => patch({ autoInstallUpdates: event.target.checked })}
                  />
                  <span>{t('update.autoInstall')}</span>
                </label>
                <p className="field-hint">{t('update.autoInstallHint')}</p>

                <label className="field">
                  <span className="field-label">{t('update.source')}</span>
                  <input
                    type="text"
                    value={draft.updateSource}
                    title={update.source}
                    placeholder={t('update.sourcePlaceholder')}
                    onChange={(event) => patch({ updateSource: event.target.value })}
                    spellCheck={false}
                  />
                  <span className="field-hint">{t('update.sourceHint')}</span>
                </label>
                {!update.source.toLowerCase().startsWith('http') && (
                  <button className="mini-btn" onClick={() => void api.openUpdateDir()}>
                    <IconExternal size={15} /> {t('update.openFolder')}
                  </button>
                )}
              </div>

              <div className="settings-group">
                <h3>{t('settings.tools')}</h3>
                <div className="tool-row">
                  <div className="tool-info">
                    <span className="tool-name">yt-dlp</span>
                    <span className="tool-value">{bins.ytDlpVersion ?? t('settings.missing')}</span>
                  </div>
                  <button className="mini-btn" onClick={() => void updateYtDlp()} disabled={updating}>
                    <IconRefresh size={15} className={updating ? 'spin' : undefined} />
                    {updating ? t('settings.updating') : t('settings.update')}
                  </button>
                </div>
                <div className="tool-row">
                  <div className="tool-info">
                    <span className="tool-name">ffmpeg / ffprobe</span>
                    <span className={`tool-value ${bins.ffmpeg ? 'ok' : 'bad'}`}>
                      {bins.ffmpeg ? t('settings.ready') : t('settings.missing')}
                    </span>
                  </div>
                </div>
                <div className="tool-row">
                  <div className="tool-info">
                    <span className="tool-name">deno (JS-Runtime)</span>
                    <span className={`tool-value ${bins.deno ? 'ok' : 'bad'}`}>
                      {bins.deno ? t('settings.ready') : t('settings.missing')}
                    </span>
                  </div>
                </div>
                {(!bins.ok || !bins.deno) && (
                  <div className="tool-row">
                    <div className="tool-info">
                      <span className="tool-name">{t('settings.repairTitle')}</span>
                      <span className="tool-value">{t('settings.repairHint')}</span>
                    </div>
                    <button
                      className="mini-btn"
                      disabled={repairing}
                      onClick={() => void repairTools()}
                    >
                      <IconRefresh size={15} className={repairing ? 'spin' : undefined} />
                      {repairing ? t('settings.repairing') : t('settings.repair')}
                    </button>
                  </div>
                )}
                {repairProgress && (
                  <pre className="tool-output">
                    {t('app.repairing', { file: repairProgress.file })}
                    {typeof repairProgress.percent === 'number' ? ` ${repairProgress.percent}%` : ''}
                  </pre>
                )}
                {updateMessage && <pre className="tool-output">{updateMessage}</pre>}
                <p className="field-hint">{t('settings.updateHint')}</p>

                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={draft.autoUpdateYtDlp}
                    onChange={(event) => patch({ autoUpdateYtDlp: event.target.checked })}
                  />
                  <span>{t('settings.autoUpdate')}</span>
                </label>
                <p className="field-hint">{t('settings.autoUpdateHint')}</p>
              </div>

              <div className="settings-group">
                <h3>{t('settings.dataSection')}</h3>
                <div className="tool-actions">
                  <button className="mini-btn" onClick={() => void api.openDataDir()}>
                    <IconExternal size={15} /> {t('settings.openDataDir')}
                  </button>
                  <button className="mini-btn mini-btn--danger" onClick={() => void reset()}>
                    <IconRefresh size={15} /> {t('settings.reset')}
                  </button>
                </div>
                <p className="field-hint">{t('settings.dataDirHint')}</p>
                <p className="field-hint">{t('settings.resetHint')}</p>
              </div>
            </>
          )}
        </div>

        <div className="modal-foot">
          <button className="ghost-btn" onClick={onClose}>{t('settings.cancel')}</button>
          <button className="primary-btn" onClick={() => void save()} disabled={saving}>
            {saving ? t('settings.saving') : t('settings.save')}
          </button>
        </div>
      </div>
    </div>
  )
}
