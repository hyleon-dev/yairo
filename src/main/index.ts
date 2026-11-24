import {app, ipcMain, BrowserWindow, clipboard, dialog, shell, globalShortcut, Notification} from 'electron'
import {mkdirSync, writeFileSync} from 'fs'
import {basename, dirname, join} from 'path'
import {WindowManager} from './windowManager'
import {SimService} from './simService'
import {ConfigStore} from './configStore'
import {OverlayServer} from './overlayServer'
import {OverlayPresets} from './overlayPresets'
import {DriverStatsStore} from './driverStatsStore'
import {checkForUpdate} from './updateChecker'
import {fetchNews} from './newsService'
import {
  IPC,
  overlaySettingsChannel,
  SIMULATOR_IDS,
  isOverlaySupported,
  type AnyOverlaySettings,
  type AppConfig,
  type ColorCorrectionMode,
  type ConnectionStatus,
  type OverlayId,
  type OverlayBounds,
  type RelativeOverlaySettings,
  type StandingsOverlaySettings,
  type UpdateStatus,
  type NewsEntry,
  type OverlayScreenshotResult,
  type PresetExportResult,
  type PresetImportChoice,
  type PresetImportResult,
  type PresetState,
  type SimulatorId,
  type TrackShape
} from '../shared/types'

const windowManager = new WindowManager()
const sim = new SimService()
const configStore = new ConfigStore()
const overlayServer = new OverlayServer()
const presets = new OverlayPresets(configStore)
const driverStatsStore = new DriverStatsStore()

let connectionStatus: ConnectionStatus = {connected: false, needsSetup: false}
// Cached for overlay windows opened after the shape was sent.
let trackShape: TrackShape | null = null
let updateStatus: UpdateStatus = {available: false, currentVersion: app.getVersion()}
let news: NewsEntry[] = []

// Shows the per-overlay screenshot button in the Control Center (when enabled).
// Off by default so the button doesn't clutter normal use.
const screenshotsEnabled = process.env.OVERLAY_SCREENSHOTS === '1'
if (screenshotsEnabled) {
  console.log('[main] OVERLAY_SCREENSHOTS=1 - overlay screenshot buttons enabled')
}

const SCREENSHOTS_DIR = join(process.cwd(), 'media')
const ALL_OVERLAYS_SHORTCUT = 'CommandOrControl+Space'

function timestampForFilename(): string {
  return new Date().toISOString().replace(/[:.]/g, '-')
}

async function captureOverlayToFile(win: BrowserWindow, filePath: string): Promise<boolean> {
  try {
    const image = await win.webContents.capturePage()
    mkdirSync(dirname(filePath), {recursive: true})
    writeFileSync(filePath, image.toPNG())
    return true
  } catch (err) {
    console.error('Failed to capture overlay screenshot:', err)
    return false
  }
}

// Global-hotkey: Capture screenshots of all visible overlays at once
async function captureAllOverlayScreenshots(): Promise<void> {
  const entries = windowManager.getAllOverlayEntries().filter(({window}) => !window.isDestroyed())
  if (entries.length === 0) return

  const batchDir = join(SCREENSHOTS_DIR, timestampForFilename())
  let successCount = 0
  for (const {id, window} of entries) {
    if (await captureOverlayToFile(window, join(batchDir, `${id}.png`))) successCount++
  }

  new Notification({
    title: 'YAiRO',
    body: `${successCount}/${entries.length} overlay screenshots saved`
  }).show()
}

function broadcastToOverlays(channel: string, payload: unknown): void {
  for (const win of windowManager.getAllOverlayWindows()) {
    if (!win.isDestroyed()) win.webContents.send(channel, payload)
  }
  // Mirror the same events to clients connected via browser
  // (see overlayServer.ts + useOverlayBridge.ts in the renderer).
  overlayServer.broadcast(channel, payload)
}

function broadcastToAll(channel: string, payload: unknown): void {
  broadcastToOverlays(channel, payload)
  if (windowManager.controlWindow && !windowManager.controlWindow.isDestroyed()) {
    windowManager.controlWindow.webContents.send(channel, payload)
  }
}

function appConfig(): AppConfig {
  return {...configStore.getGlobal(), overlays: presets.overlays(), targetLapTimeSec: presets.targetLapTimeSec()}
}

function publishConfig(): AppConfig {
  const config = appConfig()
  broadcastToAll(IPC.CONFIG_UPDATED, config)
  return config
}

function publishPresets(): PresetState {
  const state = presets.state()
  const control = windowManager.controlWindow
  if (control && !control.isDestroyed()) control.webContents.send(IPC.PRESETS_UPDATED, state)
  return state
}

function onOverlayBoundsChanged(id: OverlayId, bounds: OverlayBounds): void {
  presets.setOverlay(id, {bounds})
  publishConfig()
}

function createControlWindow(): void {
  windowManager.createControlWindow(configStore.getGlobal().controlWindowBounds, (bounds) => {
    configStore.setControlWindowBounds(bounds)
  })
}

// Opens enabled overlays and closes those that are disabled or not supported by the active sim.
function syncOverlayWindows(): void {
  const {overlays, simulator} = appConfig()
  for (const overlay of overlays) {
    if (overlay.enabled && isOverlaySupported(simulator, overlay.id)) {
      windowManager.createOverlayWindow(overlay, onOverlayBoundsChanged)
    } else {
      windowManager.closeOverlayWindow(overlay.id)
    }
  }
}

function registerIpcHandlers(): void {
  ipcMain.handle(IPC.CONFIG_GET, () => appConfig())
  ipcMain.handle(IPC.TRACK_SHAPE_GET, () => trackShape)

  // Control Center toggles an overlay on/off or changes settings
  ipcMain.handle(IPC.CONFIG_SET_OVERLAY, (_evt, id: OverlayId, patch) => {
    presets.setOverlay(id, patch)
    syncOverlayWindows()
    return publishConfig()
  })

  // Toggle edit mode (make overlays draggable)
  ipcMain.handle(IPC.EDIT_MODE_SET, (_evt, enabled: boolean) => {
    configStore.setEditMode(enabled)
    windowManager.setEditMode(enabled)
    return publishConfig()
  })

  // Control Center's accent color picker, live-applied to every window.
  ipcMain.handle(IPC.ACCENT_COLOR_SET, (_evt, accentColor: string) => {
    configStore.setAccentColor(accentColor)
    return publishConfig()
  })

  // Control Center's colorblind correction dropdown, live-applied to every window.
  ipcMain.handle(IPC.COLOR_CORRECTION_MODE_SET, (_evt, colorCorrectionMode: ColorCorrectionMode) => {
    configStore.setColorCorrectionMode(colorCorrectionMode)
    return publishConfig()
  })

  // Control Center's global target lap time, shared by every overlay that compares against it.
  ipcMain.handle(IPC.TARGET_LAP_TIME_SET, (_evt, targetLapTimeSec: number) => {
    presets.setTargetLapTimeSec(targetLapTimeSec)
    return publishConfig()
  })

  ipcMain.handle(IPC.SIMULATOR_SET, (_evt, simulator: SimulatorId) => {
    if (!SIMULATOR_IDS.includes(simulator)) return appConfig()
    if (simulator === configStore.getGlobal().simulator) return appConfig()

    configStore.setSimulator(simulator)
    presets.setScope(simulator)
    void sim.switchSimulator(simulator)
    applyActivePreset()
    return appConfig()
  })

  // Overlay reports new position/size after a drag in edit mode
  ipcMain.handle(IPC.OVERLAY_BOUNDS_SET, (_evt, id: OverlayId, bounds: OverlayBounds) => {
    windowManager.setOverlayBounds(id, bounds)
    presets.setOverlay(id, {bounds})
    return publishConfig()
  })

  // Overlay reports its actual content size (auto-fit, or a forced resize
  // after a scale change even in edit mode, see useReportContentSize.ts)
  ipcMain.handle(
    IPC.OVERLAY_CONTENT_SIZE_SET,
    (_evt, id: OverlayId, width: number, height: number, force?: boolean) => {
      windowManager.setOverlayContentSize(id, width, height, force)
    }
  )

  ipcMain.handle(IPC.OVERLAY_SETTINGS_GET, (_evt, id: OverlayId) => presets.settings(id))

  ipcMain.handle(IPC.DRIVER_STATS_GET_ALL, () => driverStatsStore.getAll())

  ipcMain.handle(IPC.CONNECTION_STATUS_GET, () => connectionStatus)

  // Control Center's "copy overlay URL" button. Writes to the OS clipboard
  ipcMain.handle(IPC.CLIPBOARD_WRITE, (_evt, text: string) => {
    clipboard.writeText(text)
  })

  // Query the result of the startup update check (see checkForUpdate() below)
  ipcMain.handle(IPC.UPDATE_STATUS_GET, () => updateStatus)

  // Control Center's update banner link. It always points to a release URL
  // in our own repo (see updateChecker.ts for the GitHub API response),
  // but is validated again here before it goes to the OS.
  ipcMain.handle(IPC.UPDATE_OPEN_RELEASE, (_evt, url: string) => {
    if (url.startsWith('https://github.com/hyleon-dev/yairo/')) shell.openExternal(url)
  })

  ipcMain.handle(IPC.NEWS_GET, () => news)

  ipcMain.handle(IPC.NEWS_MARK_SEEN, (_evt, ids: string[]) => {
    configStore.markNewsSeen(ids)
    news = news.map((entry) => (ids.includes(entry.id) ? {...entry, seen: true} : entry))
  })

  // Links inside news bodies. The news text comes from our own repo, so any https URL is allowed.
  ipcMain.handle(IPC.NEWS_OPEN_LINK, (_evt, url: string) => {
    if (url.startsWith('https://')) shell.openExternal(url)
  })

  ipcMain.handle(IPC.OVERLAY_SCREENSHOTS_ENABLED_GET, () => screenshotsEnabled)

  // Control Center's per-overlay "Screenshot" button
  ipcMain.handle(IPC.OVERLAY_SCREENSHOT, async (_evt, id: OverlayId): Promise<OverlayScreenshotResult> => {
    if (!screenshotsEnabled) return {success: false}

    const win = windowManager.getOverlayWindow(id)
    if (!win || win.isDestroyed()) return {success: false}

    const path = join(SCREENSHOTS_DIR, `${id}-${timestampForFilename()}.png`)
    const success = await captureOverlayToFile(win, path)
    if (success) shell.showItemInFolder(path)
    return success ? {success: true, path} : {success: false}
  })

  ipcMain.handle(
      IPC.OVERLAY_SETTINGS_SET,
      (_evt, id: OverlayId, patch: Partial<AnyOverlaySettings>) => {
        const updated = presets.setSettings(id, patch)
        broadcastToOverlays(overlaySettingsChannel(id), updated)

        if (id === 'relative') {
          const relativeSettings = updated as RelativeOverlaySettings
          sim.setRelativeWindow(relativeSettings.driversAhead, relativeSettings.driversBehind)
        }

        if (id === 'standings') {
          const standingsSettings = updated as StandingsOverlaySettings
          sim.setStandingsWindow(
              standingsSettings.driversAhead,
              standingsSettings.driversBehind,
              standingsSettings.topCount
          )
        }

        return updated
      }
  )

  registerPresetHandlers()
}

// Moves every overlay to the center of the primary display. Hidden ones too, they stay hidden.
function centerAllOverlays(): AppConfig {
  const boundsById: Partial<Record<OverlayId, OverlayBounds>> = {}
  for (const overlay of presets.overlays()) {
    boundsById[overlay.id] = windowManager.centeredBounds(overlay)
  }
  presets.setOverlayBounds(boundsById)
  for (const [id, bounds] of Object.entries(boundsById)) windowManager.setOverlayBounds(id as OverlayId, bounds)
  return publishConfig()
}

// Same steps as a simulator switch: open/close windows, move them, send the settings.
function applyActivePreset(): void {
  syncOverlayWindows()
  for (const overlay of presets.overlays()) windowManager.placeOverlay(overlay.id, overlay.bounds)
  seedOverlaySettings()
  publishPresets()
}

function afterImport(result: PresetImportResult): PresetImportResult {
  if (result.status !== 'imported') return result
  if (result.activated) applyActivePreset()
  else publishPresets()
  return result
}

const PRESET_FILE_FILTERS: Electron.FileFilter[] = [{name: 'YAiRO preset', extensions: ['yairo']}]

function registerPresetHandlers(): void {
  ipcMain.handle(IPC.OVERLAYS_CENTER, () => centerAllOverlays())

  ipcMain.handle(IPC.PRESETS_GET, () => presets.state())

  ipcMain.handle(IPC.PRESETS_REFRESH, () => {
    if (presets.refresh()) applyActivePreset()
    return publishPresets()
  })

  ipcMain.handle(IPC.PRESET_ACTIVATE, (_evt, id: string) => {
    if (presets.activate(id)) applyActivePreset()
    return publishPresets()
  })

  ipcMain.handle(IPC.PRESET_CREATE, (_evt, name: string) => {
    presets.create(name)
    applyActivePreset()
    return publishPresets()
  })

  ipcMain.handle(IPC.PRESET_DUPLICATE, (_evt, id: string, name: string) => {
    if (presets.duplicate(id, name)) applyActivePreset()
    return publishPresets()
  })

  ipcMain.handle(IPC.PRESET_RENAME, (_evt, id: string, name: string) => {
    presets.rename(id, name)
    return publishPresets()
  })

  ipcMain.handle(IPC.PRESET_DELETE, async (_evt, id: string) => {
    if (await presets.remove(id)) applyActivePreset()
    return publishPresets()
  })

  ipcMain.handle(IPC.PRESET_IMPORT, async (): Promise<PresetImportResult> => {
    const options: Electron.OpenDialogOptions = {
      defaultPath: app.getPath('documents'),
      filters: PRESET_FILE_FILTERS,
      properties: ['openFile']
    }
    const parent = windowManager.controlWindow
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return {status: 'canceled'}
    return afterImport(presets.import(result.filePaths[0]))
  })

  ipcMain.handle(IPC.PRESET_IMPORT_RESOLVE, (_evt, choice: PresetImportChoice) =>
    afterImport(presets.resolveImport(choice))
  )

  ipcMain.handle(IPC.PRESET_EXPORT, async (_evt, id: string): Promise<PresetExportResult> => {
    const filePath = presets.filePath(id)
    if (!filePath) return 'failed'
    const options: Electron.SaveDialogOptions = {
      defaultPath: join(app.getPath('documents'), basename(filePath)),
      filters: PRESET_FILE_FILTERS
    }
    const parent = windowManager.controlWindow
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return 'canceled'
    return presets.exportTo(id, result.filePath) ? 'saved' : 'failed'
  })

  ipcMain.handle(IPC.PRESETS_OPEN_FOLDER, async () => {
    const error = await shell.openPath(presets.folder())
    if (error) console.error('Failed to open preset folder:', error)
  })

  ipcMain.handle(IPC.PRESET_NOTICES_DISMISS, () => {
    presets.dismissNotices()
    return publishPresets()
  })
}

// Announce current settings once at startup. Sends them to the worker
// (Relative window size) and as a WebSocket snapshot for browser clients
// that connect later. Without this, those clients would not learn the
// settings until the first manual change in the Control Center.
function seedOverlaySettings(): void {
  // A browser/OBS client that connects before the next config change still
  // gets the saved accent color, not theme.css's built-in default.
  // (Electron windows don't need this. They fetch getConfig() themselves.)
  publishConfig()

  // Control Center too, its settings change when switching the simulator or preset.
  for (const overlay of presets.overlays()) {
    broadcastToAll(overlaySettingsChannel(overlay.id), presets.settings(overlay.id))
  }

  const relativeSettings = presets.settings('relative') as RelativeOverlaySettings
  sim.setRelativeWindow(relativeSettings.driversAhead, relativeSettings.driversBehind)

  const standingsSettings = presets.settings('standings') as StandingsOverlaySettings
  sim.setStandingsWindow(
      standingsSettings.driversAhead,
      standingsSettings.driversBehind,
      standingsSettings.topCount
  )
}

function registerSimEvents(): void {
  sim.on('telemetry', (data) => {
    broadcastToOverlays(IPC.TELEMETRY_UPDATE, data)
  })
  sim.on('standings', (data) => {
    broadcastToOverlays(IPC.STANDINGS_UPDATE, data)
  })
  sim.on('relative', (data) => {
    broadcastToOverlays(IPC.RELATIVE_UPDATE, data)
  })
  sim.on('trackmap', (data) => {
    broadcastToOverlays(IPC.TRACKMAP_UPDATE, data)
  })
  sim.on('flags', (data) => {
    broadcastToOverlays(IPC.FLAGS_UPDATE, data)
  })
  sim.on('trackShape', (data) => {
    trackShape = data
    broadcastToOverlays(IPC.TRACK_SHAPE_UPDATE, data)
  })
  sim.on('connected', () => {
    driverStatsStore.expireIfStale()
    connectionStatus = {...connectionStatus, connected: true}
    broadcastToAll(IPC.CONNECTION_STATUS, connectionStatus)
  })
  sim.on('disconnected', () => {
    trackShape = null
    broadcastToOverlays(IPC.TRACK_SHAPE_UPDATE, null)
    connectionStatus = {...connectionStatus, connected: false}
    broadcastToAll(IPC.CONNECTION_STATUS, connectionStatus)
  })
  sim.on('needsSetup', (needsSetup) => {
    connectionStatus = {...connectionStatus, needsSetup}
    broadcastToAll(IPC.CONNECTION_STATUS, connectionStatus)
  })
  sim.on('lapCompleted', (events) => {
    for (const event of events) {
      driverStatsStore.recordLapTime(event.custId, event.driverName, event.entry)
    }
  })
  sim.on('sessionHeartbeat', (sessionTimeRemainSec) => {
    driverStatsStore.updateSessionExpiry(sessionTimeRemainSec)
  })
}

app.whenReady().then(() => {
  registerIpcHandlers()
  registerSimEvents()

  createControlWindow()
  syncOverlayWindows()
  sim.start(configStore.getGlobal().simulator)
  overlayServer.start()
  seedOverlaySettings()

  if (screenshotsEnabled) {
    const registered = globalShortcut.register(ALL_OVERLAYS_SHORTCUT, () => {
      captureAllOverlayScreenshots()
    })
    if (!registered) {
      console.error(`[main] Failed to register global shortcut ${ALL_OVERLAYS_SHORTCUT} - already in use?`)
    }
  }

  // Non-blocking: only updates the banner once/if the GitHub API responds.
  checkForUpdate(app.getVersion()).then((status) => {
    updateStatus = status
    if (windowManager.controlWindow && !windowManager.controlWindow.isDestroyed()) {
      windowManager.controlWindow.webContents.send(IPC.UPDATE_STATUS, updateStatus)
    }
  })

  fetchNews(app.getVersion(), configStore.getSeenNewsIds()).then((entries) => {
    news = entries
    if (windowManager.controlWindow && !windowManager.controlWindow.isDestroyed()) {
      windowManager.controlWindow.webContents.send(IPC.NEWS, news)
    }
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createControlWindow()
    }
  })
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})

app.on('window-all-closed', () => {
  overlayServer.stop()
  // Quitting while the worker sits in a native SDK call would crash, so wait for it.
  void sim.stop().finally(() => {
    if (process.platform !== 'darwin') app.quit()
  })
})
