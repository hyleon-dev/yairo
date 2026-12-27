import { useEffect, useState } from 'react'
import {
  OVERLAY_SERVER_PORT,
  isOverlaySupported,
  type AnyOverlaySettings,
  type AppConfig,
  type ColorCorrectionMode,
  type ConnectionStatus,
  type NewsEntry,
  type OverlayId,
  type PresetState,
  type SimulatorId,
  type UpdateStatus
} from '../../../shared/types'
import { applyAccentColor, applyColorCorrectionMode } from '../../overlay/src/documentTheme'
import { messages } from '../../../shared/messages'
import { OverlaySettingsPanel } from './OverlaySettingsPanel'
import { OverlayPreview } from './OverlayPreview'
import { SetupCoverPanel } from './SetupCoverPanel'
import { TargetLapTimeField } from './TargetLapTimeField'
import { SimulatorPicker } from './SimulatorPicker'
import { NewsModal } from './NewsModal'
import { PresetPicker } from './PresetPicker'
import { DialogModal } from './Modals'
import { OptionsModal } from './OptionsModal'
import { SimHints, ToggleSwitch } from './Elements'
import { SimulatorContext } from './simulatorContext'
import { Camera, Check, Link, X } from 'lucide-react'

const m = messages.control
const mNews = messages.news
const mPresets = messages.presets
// Not an OverlayId, the setup cover has no window and no preset settings.
const SETUP_COVER = 'setup-cover'

type NewsModalState = { entries: NewsEntry[]; startup: boolean }
type Feedback = { id: OverlayId; kind: 'copied' | 'saved' | 'failed' }

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [connection, setConnection] = useState<ConnectionStatus>({ connected: false, needsSetup: false, serverFailed: false })
  const [settings, setSettings] = useState<Partial<Record<OverlayId, AnyOverlaySettings>>>({})
  const [selectedId, setSelectedId] = useState<OverlayId | typeof SETUP_COVER | null>(null)
  const [copied, setCopied] = useState<Feedback | null>(null)
  const [screenshot, setScreenshot] = useState<Feedback | null>(null)
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null)
  const [screenshotsEnabled, setScreenshotsEnabled] = useState(false)
  const [news, setNews] = useState<NewsEntry[]>([])
  const [newsModal, setNewsModal] = useState<NewsModalState | null>(null)
  const [presets, setPresets] = useState<PresetState | null>(null)
  const [centerConfirmOpen, setCenterConfirmOpen] = useState(false)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [directorActive, setDirectorActive] = useState(false)

  useEffect(() => {
    window.overlayApi.getConfig().then(setConfig)
    // Ask once at start. The sim may already be connected before this listener exists.
    window.overlayApi.getConnectionStatus().then(setConnection)
    window.overlayApi.getUpdateStatus().then(setUpdateStatus)
    window.overlayApi.getNews().then(setNews)
    // Set once via OVERLAY_SCREENSHOTS=1 at app start (see main/index.ts).
    window.overlayApi.getScreenshotsEnabled().then(setScreenshotsEnabled)

    const unsubConfig = window.overlayApi.onConfigUpdated(setConfig)
    const unsubConn = window.overlayApi.onConnectionStatus(setConnection)
    const unsubUpdate = window.overlayApi.onUpdateStatus(setUpdateStatus)
    const unsubNews = window.overlayApi.onNews(setNews)
    window.overlayApi.director.getState().then((state) => setDirectorActive(state.active))
    const unsubDirector = window.overlayApi.director.onState((state) => setDirectorActive(state.active))

    window.overlayApi.presets.get().then(setPresets)
    const unsubPresets = window.overlayApi.presets.onState(setPresets)
    // Picks up preset files changed in the explorer.
    const refreshPresets = () => window.overlayApi.presets.refresh()
    window.addEventListener('focus', refreshPresets)

    return () => {
      unsubConfig()
      unsubConn()
      unsubUpdate()
      unsubNews()
      unsubDirector()
      unsubPresets()
      window.removeEventListener('focus', refreshPresets)
    }
  }, [])

  useEffect(() => {
    if (!config) return

    const unsubs = config.overlays.map((overlay) => {
      window.overlayApi
        .getOverlaySettings(overlay.id)
        .then((s) => setSettings((prev) => ({ ...prev, [overlay.id]: s })))
      return window.overlayApi.onOverlaySettings(overlay.id, (s) =>
        setSettings((prev) => ({ ...prev, [overlay.id]: s }))
      )
    })

    return () => unsubs.forEach((unsub) => unsub())
  }, [config?.overlays.map((o) => o.id).join(',')])

  useEffect(() => {
    if (!config) return
    applyAccentColor(config.accentColor)
  }, [config?.accentColor])

  useEffect(() => {
    if (!config) return
    applyColorCorrectionMode(config.colorCorrectionMode)
  }, [config?.colorCorrectionMode])

  useEffect(() => {
    if (newsModal) return
    const urgent = news.filter((entry) => !entry.seen && entry.priority === 'high')
    if (urgent.length > 0) setNewsModal({ entries: urgent, startup: true })
  }, [news])

  if (!config) return <div className="app cc-loading">{m.loading}</div>

  const markNewsSeen = (ids: string[]) => {
    window.overlayApi.markNewsSeen(ids)
    setNews((prev) => prev.map((entry) => (ids.includes(entry.id) ? { ...entry, seen: true } : entry)))
  }

  // Startup news count as read when closed, otherwise the window would open again right away.
  const closeNewsModal = () => {
    if (newsModal?.startup) markNewsSeen(newsModal.entries.map((entry) => entry.id))
    setNewsModal(null)
  }

  const bannerNews = news.find((entry) => !entry.seen)
  const seenNewsIds = new Set(news.filter((entry) => entry.seen).map((entry) => entry.id))

  const overlays = config.overlays.filter((overlay) => isOverlaySupported(config.simulator, overlay.id))
  const coverSelected = selectedId === SETUP_COVER
  const selected = coverSelected ? undefined : (overlays.find((overlay) => overlay.id === selectedId) ?? overlays[0])
  const selectedSettings = selected ? settings[selected.id] : undefined

  const toggleOverlay = (id: OverlayId, enabled: boolean) => {
    window.overlayApi.setOverlay(id, { enabled })
  }

  const updateOverlaySettings = (id: OverlayId, patch: Partial<AnyOverlaySettings>) => {
    window.overlayApi.setOverlaySettings(id, patch).then((updated) => {
      setSettings((prev) => ({ ...prev, [id]: updated }))
    })
  }

  const handleAccentColorChange = (hex: string) => {
    applyAccentColor(hex)
    window.overlayApi.setAccentColor(hex)
  }

  const handleColorCorrectionModeChange = (mode: ColorCorrectionMode) => {
    applyColorCorrectionMode(mode)
    window.overlayApi.setColorCorrectionMode(mode)
  }

  const handleSimulatorChange = (simulator: SimulatorId) => {
    if (simulator === config.simulator) return
    window.overlayApi.setSimulator(simulator).then(setConfig)
  }

  const flash = (set: (value: Feedback | null) => void, value: Feedback) => {
    set(value)
    setTimeout(() => set(null), 1500)
  }

  const handleCopyUrl = (id: OverlayId) => {
    window.overlayApi.copyToClipboard(`http://127.0.0.1:${OVERLAY_SERVER_PORT}/overlays/${id}`)
    flash(setCopied, { id, kind: 'copied' })
  }

  const handleScreenshot = (id: OverlayId) => {
    window.overlayApi.takeOverlayScreenshot(id).then((result) => {
      flash(setScreenshot, { id, kind: result.success ? 'saved' : 'failed' })
    })
  }

  const sim = m.simulators[config.simulator]
  const isCopied = copied?.id === selected?.id
  const shot = screenshot?.id === selected?.id ? screenshot : null

  return (
    <SimulatorContext.Provider value={config.simulator}>
      <div className="app cc-app">
        <header className="cc-header">
          <h1 className="cc-brand">{m.appTitle}</h1>
          <SimulatorPicker value={config.simulator} disabled={config.editMode} onChange={handleSimulatorChange} />
          <span className={`status ${connection.connected ? 'ok' : 'off'}`}>
            <span className="status-dot" />
            {connection.connected ? m.connected(sim.name) : m.disconnected(sim.name)}
          </span>
        </header>

        {connection.serverFailed || (connection.needsSetup && sim.setupHint) || config.editMode || updateStatus?.available || bannerNews ? (
          <div className="cc-banners">
            {connection.serverFailed && <div className="update-banner warning">{m.serverFailed(OVERLAY_SERVER_PORT)}</div>}
            {connection.needsSetup && sim.setupHint && <div className="update-banner warning">{sim.setupHint}</div>}
            {config.editMode && <div className="update-banner warning">{m.editModeLockedHint}</div>}
            {updateStatus?.available && (
              <div className="update-banner">
                <span>{m.updateAvailable(updateStatus.latestVersion ?? '')}</span>
                <button
                  type="button"
                  className="update-banner-link"
                  onClick={() => updateStatus.url && window.overlayApi.openReleasePage(updateStatus.url)}
                >
                  {m.updateAvailableLink}
                </button>
              </div>
            )}
            {bannerNews && (
              <div className="update-banner">
                <span>{bannerNews.title}</span>
                <div className="news-banner-actions">
                  <button
                    type="button"
                    className="update-banner-link"
                    onClick={() => setNewsModal({ entries: [bannerNews], startup: false })}
                  >
                    {mNews.read}
                  </button>
                  <button
                    type="button"
                    className="overlay-in-line-button"
                    title={mNews.dismiss}
                    aria-label={mNews.dismiss}
                    onClick={() => markNewsSeen([bannerNews.id])}
                  >
                    <X />
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : null}

        <div className="cc-toolbar">
          {presets && (
            <div className="cc-toolbar-item cc-toolbar-preset">
              <PresetPicker api={window.overlayApi.presets} state={presets} kind="overlay" disabled={config.editMode} />
            </div>
          )}
          <div className="cc-toolbar-item">
            <span className="cc-toolbar-label">{m.targetTimeHeader}</span>
            <TargetLapTimeField
              targetLapTimeSec={config.targetLapTimeSec}
              onChange={(sec) => window.overlayApi.setTargetLapTimeSec(sec)}
            />
          </div>
        </div>

        <div className="cc-main">
          <nav className="cc-list" aria-label={m.overlaysHeading}>
            <ul>
              {overlays.map((overlay) => (
                <li
                  key={overlay.id}
                  className={`cc-row${overlay.id === selected?.id ? ' selected' : ''}${overlay.enabled ? ' on' : ''}`}
                >
                  <button
                    type="button"
                    className="cc-row-select"
                    aria-current={overlay.id === selected?.id}
                    onClick={() => setSelectedId(overlay.id)}
                  >
                    {overlay.name}
                  </button>
                  <ToggleSwitch
                    checked={overlay.enabled}
                    label={overlay.name}
                    hideLabel
                    onChange={(checked) => toggleOverlay(overlay.id, checked)}
                  />
                </li>
              ))}
              <li className={`cc-row${coverSelected ? ' selected' : ''}`}>
                <button
                  type="button"
                  className="cc-row-select"
                  aria-current={coverSelected}
                  onClick={() => setSelectedId(SETUP_COVER)}
                >
                  {messages.setupCover.name}
                </button>
                <span className="cc-row-tag">{messages.setupCover.tag}</span>
              </li>
            </ul>
          </nav>

          {coverSelected && <SetupCoverPanel accentColor={config.accentColor} />}

          {selected && (
            <section className="cc-detail" aria-label={selected.name}>
              <div className="cc-detail-head">
                <h2>{selected.name}</h2>
                <SimHints hints={m.overlayHints[selected.id]} />
                <div className="cc-detail-actions">
                  {screenshotsEnabled && (
                    <button type="button" className="text-btn" onClick={() => handleScreenshot(selected.id)}>
                      {shot ? shot.kind === 'saved' ? <Check /> : <X /> : <Camera />}
                      {shot ? (shot.kind === 'saved' ? m.screenshotSaved : m.screenshotFailed) : m.screenshot}
                    </button>
                  )}
                  <button type="button" className="text-btn" onClick={() => handleCopyUrl(selected.id)}>
                    {isCopied ? <Check /> : <Link />}
                    {isCopied ? m.copied : m.copyUrl}
                  </button>
                </div>
              </div>
              {selectedSettings && (
                <>
                  <OverlayPreview
                    overlayId={selected.id}
                    settings={selectedSettings}
                    simulator={config.simulator}
                    targetLapTimeSec={config.targetLapTimeSec}
                  />
                  <OverlaySettingsPanel
                    overlayId={selected.id}
                    settings={selectedSettings}
                    onChange={(patch) => updateOverlaySettings(selected.id, patch)}
                  />
                </>
              )}
            </section>
          )}
        </div>

        <footer className="app-footer">
          <div className="cc-footer-actions">
            <button type="button" onClick={() => window.overlayApi.setEditMode(!config.editMode)}>
              {config.editMode ? m.editModeExit : m.editModeEnter}
            </button>
            <button type="button" className="secondary-btn" onClick={() => setOptionsOpen(true)}>
              {messages.options.footerBtn}
            </button>
            {news.length > 0 && (
              <button type="button" className="secondary-btn" onClick={() => setNewsModal({ entries: news, startup: false })}>
                {mNews.footerBtn}
              </button>
            )}
            <button
              type="button"
              className="secondary-btn"
              title={directorActive ? messages.director.activeHint : undefined}
              onClick={() => window.overlayApi.director.start()}
            >
              {directorActive && <span className="status-dot cc-live-dot" aria-label={messages.director.activeHint} />}
              {messages.director.footerBtn}
            </button>
          </div>
          {updateStatus && <span className="cc-version">{m.versionLabel(updateStatus.currentVersion)}</span>}
        </footer>

        {newsModal && (
          <NewsModal
            entries={newsModal.entries}
            seenIds={seenNewsIds}
            updateStatus={updateStatus}
            onSeen={(id) => !seenNewsIds.has(id) && markNewsSeen([id])}
            onClose={closeNewsModal}
          />
        )}

        {/* Hidden while its confirm dialog is open, shown again when that one closes. */}
        {optionsOpen && !centerConfirmOpen && (
          <OptionsModal
            accentColor={config.accentColor}
            colorCorrectionMode={config.colorCorrectionMode}
            updateMode={config.updateMode}
            simulator={config.simulator}
            relativeSettings={settings.relative}
            targetLapTimeSec={config.targetLapTimeSec}
            onAccentColorChange={handleAccentColorChange}
            onColorCorrectionModeChange={handleColorCorrectionModeChange}
            onUpdateModeChange={(mode) => window.overlayApi.setUpdateMode(mode)}
            onCenterOverlays={() => setCenterConfirmOpen(true)}
            onClose={() => setOptionsOpen(false)}
          />
        )}

        {centerConfirmOpen && (
          <DialogModal
            title={mPresets.centerTitle}
            lines={[mPresets.centerMessage]}
            onClose={() => setCenterConfirmOpen(false)}
            actions={[
              { label: mPresets.cancel, variant: 'secondary', onClick: () => setCenterConfirmOpen(false) },
              {
                label: mPresets.centerConfirm,
                onClick: () => {
                  setCenterConfirmOpen(false)
                  setOptionsOpen(false)
                  window.overlayApi.centerAllOverlays()
                }
              }
            ]}
          />
        )}
      </div>
    </SimulatorContext.Provider>
  )
}
