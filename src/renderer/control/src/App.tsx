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
import { hexToRgbTriplet } from '../../../shared/color'
import {
  COLOR_CORRECTION_FILTER_SVG_ID,
  COLOR_CORRECTION_FILTER_SVG_MARKUP,
  colorCorrectionFilterId
} from '../../../shared/colorCorrectionFilters'
import { messages } from '../../../shared/messages'
import { OverlaySettingsPanel, TargetLapTimeInputs } from './OverlaySettingsPanel'
import { AccentColorPopup } from './AccentColorPopup'
import { SimulatorPicker } from './SimulatorPicker'
import { NewsModal } from './NewsModal'
import { PresetPicker } from './PresetPicker'
import { DialogModal } from './Modals'
import { OptionsModal } from './OptionsModal'
import {SimHints, ToggleSwitch} from "./Elements";
import { SimulatorContext } from "./simulatorContext";
import {Camera, Check, Link, X} from "lucide-react";

const m = messages.control
const mNews = messages.news
const mPresets = messages.presets

// Applies an accent color live to the Control Center's own CSS variables.
// Used for the saved config.accentColor and for the picker's live preview.
function previewAccentColor(hex: string): void {
  document.documentElement.style.setProperty('--color-accent', hex)
  document.documentElement.style.setProperty('--color-accent-rgb', hexToRgbTriplet(hex))
}

function applyColorCorrectionMode(mode: ColorCorrectionMode): void {
  if (!document.getElementById(COLOR_CORRECTION_FILTER_SVG_ID)) {
    document.body.insertAdjacentHTML('beforeend', COLOR_CORRECTION_FILTER_SVG_MARKUP)
  }
  document.documentElement.style.filter = mode === 'none' ? '' : `url(#${colorCorrectionFilterId(mode)})`
}

export default function App() {
  const [config, setConfig] = useState<AppConfig | null>(null)
  const [connection, setConnection] = useState<ConnectionStatus>({ connected: false, needsSetup: false })
  const [settings, setSettings] = useState<Partial<Record<OverlayId, AnyOverlaySettings>>>({})
  const [copiedOverlayId, setCopiedOverlayId] = useState<OverlayId | null>(null)
  const [screenshotOverlayId, setScreenshotOverlayId] = useState<{ id: OverlayId; ok: boolean } | null>(null)
  const [updateStatus, setUpdateStatus] = useState<UpdateStatus | null>(null)
  const [screenshotsEnabled, setScreenshotsEnabled] = useState(false)
  const [accentColorPickerOpen, setAccentColorPickerOpen] = useState(false)
  const [news, setNews] = useState<NewsEntry[]>([])
  const [newsModalEntries, setNewsModalEntries] = useState<NewsEntry[] | null>(null)
  const [presets, setPresets] = useState<PresetState | null>(null)
  const [centerConfirmOpen, setCenterConfirmOpen] = useState(false)
  const [optionsOpen, setOptionsOpen] = useState(false)
  const [directorActive, setDirectorActive] = useState(false)

  useEffect(() => {
    window.overlayApi.getConfig().then(setConfig)
    // Query the current connection status once at start.
    // Do not just wait for the next connected/disconnected event.
    // iRacing may already be running when this window opens.
    // Then the worker connects right away, before this listener is registered,
    // and the one-off broadcast would be missed.
    window.overlayApi.getConnectionStatus().then(setConnection)
    window.overlayApi.getUpdateStatus().then(setUpdateStatus)
    window.overlayApi.getNews().then(setNews)
    // Set once via OVERLAY_SCREENSHOTS=1 env var at app start (see main/index.ts).
    // Does not change at runtime, so no subscription is needed.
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

  // Load and watch settings for all overlays once the config is known.
  // The config holds the list of overlay ids.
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

  // Applied live here too, not just from the picker popup.
  // This way settings saved in an earlier session also take effect on startup.
  useEffect(() => {
    if (!config) return
    previewAccentColor(config.accentColor)
  }, [config?.accentColor])

  useEffect(() => {
    if (!config) return
    applyColorCorrectionMode(config.colorCorrectionMode)
  }, [config?.colorCorrectionMode])

  useEffect(() => {
    if (newsModalEntries) return
    const urgent = news.filter((entry) => !entry.seen && entry.priority === 'high')
    if (urgent.length > 0) setNewsModalEntries(urgent)
  }, [news])

  if (!config) return <div className="app">{m.loading}</div>

  const markNewsSeen = (ids: string[]) => {
    window.overlayApi.markNewsSeen(ids)
    setNews((prev) => prev.map((entry) => (ids.includes(entry.id) ? { ...entry, seen: true } : entry)))
  }

  const closeNewsModal = () => {
    if (newsModalEntries) markNewsSeen(newsModalEntries.map((entry) => entry.id))
    setNewsModalEntries(null)
  }

  const bannerNews = news.find((entry) => !entry.seen)

  const toggleOverlay = (id: string, enabled: boolean) => {
    window.overlayApi.setOverlay(id as never, { enabled })
  }

  const updateOverlaySettings = (id: OverlayId, patch: Partial<AnyOverlaySettings>) => {
    window.overlayApi.setOverlaySettings(id, patch).then((updated) => {
      setSettings((prev) => ({ ...prev, [id]: updated }))
    })
  }

  const toggleEditMode = () => {
    window.overlayApi.setEditMode(!config.editMode)
  }

  const handleColorCorrectionModeChange = (mode: ColorCorrectionMode) => {
    applyColorCorrectionMode(mode)
    window.overlayApi.setColorCorrectionMode(mode)
  }

  const handleTargetLapTimeChange = (targetLapTimeSec: number) => {
    window.overlayApi.setTargetLapTimeSec(targetLapTimeSec)
  }

  const handleSimulatorChange = (simulator: SimulatorId) => {
    if (simulator === config.simulator) return
    window.overlayApi.setSimulator(simulator).then(setConfig)
  }

  const simName = m.simulators[config.simulator].name

  const handleCopyUrl = (id: OverlayId) => {
    const url = `http://127.0.0.1:${OVERLAY_SERVER_PORT}/overlays/${id}`
    window.overlayApi.copyToClipboard(url)
    setCopiedOverlayId(id)
    setTimeout(() => setCopiedOverlayId((cur) => (cur === id ? null : cur)), 1500)
  }

  const handleScreenshot = (id: OverlayId) => {
    window.overlayApi.takeOverlayScreenshot(id).then((result) => {
      setScreenshotOverlayId({ id, ok: result.success })
      setTimeout(() => setScreenshotOverlayId((cur) => (cur?.id === id ? null : cur)), 1500)
    })
  }

  return (
    <SimulatorContext.Provider value={config.simulator}>
      <div className="app">
        <div className="app-content">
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
                <button type="button" className="update-banner-link" onClick={() => setNewsModalEntries([bannerNews])}>
                  {mNews.read}
                </button>
                <button
                  type="button"
                  className="overlay-in-line-button"
                  title={mNews.dismiss}
                  onClick={() => markNewsSeen([bannerNews.id])}
                >
                  <X />
                </button>
              </div>
            </div>
          )}
          <header>
            <h1>{m.appTitle}</h1>
            <span className={`status ${connection.connected ? 'ok' : 'off'}`}>
              {connection.connected ? m.connected(simName) : m.disconnected(simName)}
            </span>
          </header>

          <section>
            <h2>{m.simulatorHeading}</h2>
            <SimulatorPicker
              value={config.simulator}
              connected={connection.connected}
              needsSetup={connection.needsSetup}
              disabled={config.editMode}
              onChange={handleSimulatorChange}
            />
          </section>

          {presets && (
            <section>
              <h2>{mPresets.heading}</h2>
              <PresetPicker api={window.overlayApi.presets} state={presets} kind="overlay" disabled={config.editMode} />
            </section>
          )}

          {config.editMode && <p className="hint">{m.editModeLockedHint}</p>}

          <section>
            <h2>{m.targetTimeHeader}</h2>

            <TargetLapTimeInputs
                targetLapTimeSec={config.targetLapTimeSec}
                onChange={handleTargetLapTimeChange}
            />
          </section>

          <section>
            <h2>{m.overlaysHeading}</h2>
            <ul className="overlay-list">
              {config.overlays.filter((overlay) => isOverlaySupported(config.simulator, overlay.id)).map((overlay) => (

                <li key={overlay.id}>
                  <div className="overlay-item-header">
                    <ToggleSwitch
                        checked={overlay.enabled}
                        onChange={(checked) => toggleOverlay(overlay.id, checked)}
                        label={overlay.name}
                    />
                    <SimHints hints={m.overlayHints[overlay.id]}/>
                    <div className="overlay-spacer"></div>
                    <button type="button" className="overlay-in-line-button" onClick={() => handleCopyUrl(overlay.id)}>
                      {copiedOverlayId === overlay.id ? <Check style={{ color: 'var(--color-success)' }} /> : <Link />}
                    </button>
                    {screenshotsEnabled && (
                      <button type="button" className="overlay-in-line-button" onClick={() => handleScreenshot(overlay.id)}>
                        {screenshotOverlayId?.id === overlay.id
                          ? screenshotOverlayId.ok
                            ? <Check style={{ color: 'var(--color-success)' }} />
                            : <X style={{ color: 'var(--color-danger)' }}  />
                          : <Camera />}
                      </button>
                    )}
                  </div>

                  <OverlaySettingsPanel
                    overlay={overlay}
                    settings={settings[overlay.id]}
                    onChange={(patch) => updateOverlaySettings(overlay.id, patch)}
                  />
                </li>
              ))}
            </ul>
          </section>
        </div>

        <footer className="app-footer">
          <div className="app-footer-actions">
            <button onClick={toggleEditMode}>{config.editMode ? m.editModeExit : m.editModeEnter}</button>
            <button type="button" className="secondary-btn" onClick={() => setOptionsOpen(true)}>
              {messages.options.footerBtn}
            </button>
            {news.length > 0 && (
              <button type="button" className="secondary-btn" onClick={() => setNewsModalEntries(news)}>
                {mNews.footerBtn}
              </button>
            )}
            <button type="button" className="secondary-btn" onClick={() => window.overlayApi.director.start()}>
              {directorActive ? messages.director.footerBtnActive : messages.director.footerBtn}
            </button>
          </div>
          {updateStatus && <span className="app-version">{m.versionLabel(updateStatus.currentVersion)}</span>}
        </footer>

        {newsModalEntries && (
          <NewsModal entries={newsModalEntries} updateStatus={updateStatus} onClose={closeNewsModal} />
        )}

        {/* Hidden while one of its dialogs is open, shown again when that one closes. */}
        {optionsOpen && !accentColorPickerOpen && !centerConfirmOpen && (
          <OptionsModal
            accentColor={config.accentColor}
            colorCorrectionMode={config.colorCorrectionMode}
            onEditAccentColor={() => setAccentColorPickerOpen(true)}
            onColorCorrectionModeChange={handleColorCorrectionModeChange}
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

        {accentColorPickerOpen && (
          <AccentColorPopup
            initialColor={config.accentColor}
            onPreview={(hex) => {
              previewAccentColor(hex)
              window.overlayApi.setAccentColor(hex)
            }}
            onSave={() => setAccentColorPickerOpen(false)}
            onCancel={() => setAccentColorPickerOpen(false)}
          />
        )}
      </div>
    </SimulatorContext.Provider>
  )
}
