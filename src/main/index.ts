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
import {DirectorService} from './director/directorService'
import {DirectorPresets} from './director/directorPresets'
import {handleDirectorApi} from './director/directorApi'
import type {PresetManager} from './presetManager'
import {applyClassConfig, sanitizeClassConfig} from '../shared/directorClasses'
import {DEFAULT_DIRECTOR_SETTINGS} from '../shared/director'
import type {BattlePair, BroadcastGraphicId, DirectorFrame, DirectorSettings, DirectorState} from '../shared/director'
import {
  IPC,
  DIRECTOR_PRESET_CHANNELS,
  OVERLAY_PRESET_CHANNELS,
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
  type PresetChannels,
  type PresetImportResult,
  type PresetScope,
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
const director = new DirectorService({
  openWindow: (onClosed) =>
    windowManager.openDirectorWindow(
      configStore.getDirectorWindowBounds(),
      (bounds) => configStore.setDirectorWindowBounds(bounds),
      onClosed
    ),
  setOverlaysHidden: (hidden) => windowManager.setOverlaysHidden(hidden),
  loadOverlaysHidden: () => directorPresets().settings().overlays.hidden,
  saveOverlaysHidden: (hidden) => directorPresets().setSettings('overlays', {hidden}),
  loadOnAir: () => directorPresets().settings().onAir,
  saveOnAir: (onAir) => directorPresets().setSettings('onAir', onAir),
  setSimBattles: (pair, focusCarIdx) =>
    sim.setBattles(pair, focusCarIdx, directorPresets().settings().battle.trendLaps),
  setSimEnabled: (enabled) => {
    sim.setDirectorEnabled(enabled)
    if (!enabled) publishDirectorFrame(null)
  },
  publish: publishDirectorState,
  loadEventSettings: () => directorPresets().settings().events,
  loadFavoriteSettings: () => directorPresets().settings().favorite,
  publishEvents: (log) => {
    const win = windowManager.directorWindow
    if (win && !win.isDestroyed()) win.webContents.send(IPC.DIRECTOR_EVENTS, log)
    // For the race control graphic.
    overlayServer.broadcast(IPC.DIRECTOR_EVENTS, log)
  }
})
// Created on the first director start, so the default preset file only appears once the mode is used.
let directorPresetsInstance: DirectorPresets | null = null

function directorPresets(): DirectorPresets {
  directorPresetsInstance ??= new DirectorPresets(configStore)
  return directorPresetsInstance
}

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

// Control Center, director window and OBS graphics. Overlay windows don't need it.
function publishDirectorState(state: DirectorState): void {
  for (const win of [windowManager.controlWindow, windowManager.directorWindow]) {
    if (win && !win.isDestroyed()) win.webContents.send(IPC.DIRECTOR_STATE, state)
  }
  overlayServer.broadcast(IPC.DIRECTOR_STATE, state)
}

function publishDirectorSettings(): DirectorSettings {
  const settings = directorPresets().settings()
  const win = windowManager.directorWindow
  if (win && !win.isDestroyed()) {
    win.webContents.send(IPC.DIRECTOR_SETTINGS, settings)
    win.webContents.send(IPC.DIRECTOR_CLASSES, directorPresets().classes())
  }
  overlayServer.broadcast(IPC.DIRECTOR_SETTINGS, settings)
  // The worker needs the trend laps for the battle.
  const state = director.getState()
  sim.setBattles(state.battle, state.focusCarIdx, settings.battle.trendLaps)
  return settings
}

// Director window and OBS graphics. null clears the data, e.g. after a disconnect.
let latestDirectorFrame: DirectorFrame | null = null

function publishDirectorFrame(frame: DirectorFrame | null): void {
  latestDirectorFrame = frame
  const win = windowManager.directorWindow
  if (win && !win.isDestroyed()) win.webContents.send(IPC.DIRECTOR_FRAME, frame)
  overlayServer.broadcast(IPC.DIRECTOR_FRAME, frame)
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
  if (control && !control.isDestroyed()) control.webContents.send(OVERLAY_PRESET_CHANNELS.UPDATED, state)
  return state
}

function publishDirectorPresets(): PresetState {
  const state = directorPresets().manager.state()
  const win = windowManager.directorWindow
  if (win && !win.isDestroyed()) win.webContents.send(DIRECTOR_PRESET_CHANNELS.UPDATED, state)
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
  registerDirectorHandlers()
}

function registerDirectorHandlers(): void {
  ipcMain.handle(IPC.DIRECTOR_STATE_GET, () => director.getState())

  ipcMain.handle(IPC.DIRECTOR_START, () => {
    directorPresets()
    director.start()
    publishDirectorSettings()
    return director.getState()
  })

  ipcMain.handle(IPC.DIRECTOR_GRAPHIC_SET, (_evt, id: BroadcastGraphicId, onAir: boolean) =>
    director.setGraphicOnAir(id, onAir === true)
  )

  ipcMain.handle(IPC.DIRECTOR_BATTLE_SET, (_evt, pair: BattlePair | null) => director.setBattle(pair))

  ipcMain.handle(IPC.DIRECTOR_BATTLE_TREND_SET, (_evt, visible: boolean) =>
    director.setBattleTrendVisible(visible === true)
  )

  ipcMain.handle(IPC.DIRECTOR_GAPS_TREND_SET, (_evt, visible: boolean) =>
    director.setGapsTrendVisible(visible === true)
  )

  ipcMain.handle(IPC.DIRECTOR_FOCUS_CAR_SET, (_evt, carIdx: number | null) => director.setFocusCar(carIdx))

  ipcMain.handle(IPC.DIRECTOR_LOWER_THIRD_SET, (_evt, carIdx: number | null) => director.setLowerThirdCar(carIdx))
  ipcMain.handle(IPC.DIRECTOR_FAVORITE_SET, (_evt, carIdx: number | null) => director.setFavoriteCar(carIdx))
  ipcMain.handle(IPC.DIRECTOR_TOWER_CLASS_SET, (_evt, classId: number | null) => director.setTowerClass(classId))

  ipcMain.handle(IPC.DIRECTOR_EVENTS_GET, () => director.getEvents())
  ipcMain.handle(IPC.DIRECTOR_EVENT_SHOW, (_evt, id: number) => director.showEvent(id))
  ipcMain.handle(IPC.DIRECTOR_EVENTS_CLEAR, () => director.clearEvents())

  ipcMain.handle(IPC.DIRECTOR_SETTINGS_GET, () => directorPresets().settings())

  ipcMain.handle(IPC.DIRECTOR_CLASSES_GET, () => directorPresets().classes())
  ipcMain.handle(IPC.DIRECTOR_CLASSES_SET, (_evt, config: unknown) =>
    directorPresets().setClasses(sanitizeClassConfig(config))
  )

  ipcMain.handle(
    IPC.DIRECTOR_SETTINGS_SET,
    <G extends keyof DirectorSettings>(_evt: Electron.IpcMainInvokeEvent, group: G, patch: Partial<DirectorSettings[G]>) => {
      if (!(group in directorPresets().settings())) return directorPresets().settings()
      directorPresets().setSettings(group, patch)
      return publishDirectorSettings()
    }
  )

  // groupId null = keep the current camera group.
  ipcMain.handle(IPC.DIRECTOR_FOCUS_CAMERA, (_evt, carIdx: number, groupId: number | null) => {
    if (!director.getState().active || !Number.isInteger(carIdx)) return
    sim.focusCamera(carIdx, Number.isInteger(groupId) ? groupId : null)
  })

  ipcMain.handle(IPC.DIRECTOR_OVERLAYS_HIDDEN_SET, (_evt, hidden: boolean) =>
    director.setOverlaysHidden(hidden === true)
  )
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

const PRESET_FILE_FILTERS: Electron.FileFilter[] = [{name: 'YAiRO preset', extensions: ['yairo']}]

interface PresetIpcTarget {
  channels: PresetChannels
  manager: () => PresetManager<PresetScope>
  // Owner of the file dialogs.
  window: () => BrowserWindow | null
  onActiveChanged: () => void
  publish: () => PresetState
}

function registerPresetIpc(target: PresetIpcTarget): void {
  const {channels, manager, window: parentWindow, onActiveChanged, publish} = target

  const afterImport = (result: PresetImportResult): PresetImportResult => {
    if (result.status !== 'imported') return result
    if (result.activated) onActiveChanged()
    publish()
    return result
  }

  ipcMain.handle(channels.GET, () => manager().state())

  ipcMain.handle(channels.REFRESH, () => {
    if (manager().refresh()) onActiveChanged()
    return publish()
  })

  ipcMain.handle(channels.ACTIVATE, (_evt, id: string) => {
    if (manager().activate(id)) onActiveChanged()
    return publish()
  })

  ipcMain.handle(channels.CREATE, (_evt, name: string) => {
    manager().create(name)
    onActiveChanged()
    return publish()
  })

  ipcMain.handle(channels.DUPLICATE, (_evt, id: string, name: string) => {
    if (manager().duplicate(id, name)) onActiveChanged()
    return publish()
  })

  ipcMain.handle(channels.RENAME, (_evt, id: string, name: string) => {
    manager().rename(id, name)
    return publish()
  })

  ipcMain.handle(channels.DELETE, async (_evt, id: string) => {
    if (await manager().remove(id)) onActiveChanged()
    return publish()
  })

  ipcMain.handle(channels.IMPORT, async (): Promise<PresetImportResult> => {
    const options: Electron.OpenDialogOptions = {
      defaultPath: app.getPath('documents'),
      filters: PRESET_FILE_FILTERS,
      properties: ['openFile']
    }
    const parent = parentWindow()
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return {status: 'canceled'}
    return afterImport(manager().import(result.filePaths[0]))
  })

  ipcMain.handle(channels.IMPORT_RESOLVE, (_evt, choice: PresetImportChoice) =>
    afterImport(manager().resolveImport(choice))
  )

  ipcMain.handle(channels.EXPORT, async (_evt, id: string): Promise<PresetExportResult> => {
    const filePath = manager().filePath(id)
    if (!filePath) return 'failed'
    const options: Electron.SaveDialogOptions = {
      defaultPath: join(app.getPath('documents'), basename(filePath)),
      filters: PRESET_FILE_FILTERS
    }
    const parent = parentWindow()
    const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options)
    if (result.canceled || !result.filePath) return 'canceled'
    return manager().exportTo(id, result.filePath) ? 'saved' : 'failed'
  })

  ipcMain.handle(channels.OPEN_FOLDER, async () => {
    const error = await shell.openPath(manager().folder())
    if (error) console.error('Failed to open preset folder:', error)
  })

  ipcMain.handle(channels.NOTICES_DISMISS, () => {
    manager().dismissNotices()
    return publish()
  })
}

function registerPresetHandlers(): void {
  ipcMain.handle(IPC.OVERLAYS_CENTER, () => centerAllOverlays())

  registerPresetIpc({
    channels: OVERLAY_PRESET_CHANNELS,
    manager: () => presets.manager,
    window: () => windowManager.controlWindow,
    onActiveChanged: applyActivePreset,
    publish: publishPresets
  })

  registerPresetIpc({
    channels: DIRECTOR_PRESET_CHANNELS,
    manager: () => directorPresets().manager,
    window: () => windowManager.directorWindow,
    onActiveChanged: () => {
      director.applyPreset()
      publishDirectorSettings()
    },
    publish: publishDirectorPresets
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
  sim.on('directorFrame', (data) => {
    if (!director.getState().active) return
    // Before the event detection, so events carry the shown class names.
    const frame = applyClassConfig(data, directorPresets().classes())
    publishDirectorFrame(frame)
    director.handleFrame(frame)
  })
  sim.on('trackShape', (data) => {
    trackShape = data
    broadcastToOverlays(IPC.TRACK_SHAPE_UPDATE, data)
    overlayServer.broadcast(IPC.DIRECTOR_TRACK_SHAPE, data)
  })
  sim.on('connected', () => {
    driverStatsStore.expireIfStale()
    connectionStatus = {...connectionStatus, connected: true}
    broadcastToAll(IPC.CONNECTION_STATUS, connectionStatus)
  })
  sim.on('disconnected', () => {
    publishDirectorFrame(null)
    trackShape = null
    broadcastToOverlays(IPC.TRACK_SHAPE_UPDATE, null)
    overlayServer.broadcast(IPC.DIRECTOR_TRACK_SHAPE, null)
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
  overlayServer.setApiHandler((method, url) =>
    handleDirectorApi(method, url, {
      state: () => director.getState(),
      frame: () => (director.getState().active ? latestDirectorFrame : null),
      // Without a director start there is no preset file yet, and a state query should not create one.
      settings: () => directorPresetsInstance?.settings() ?? DEFAULT_DIRECTOR_SETTINGS,
      events: () => director.getEvents(),
      setGraphicOnAir: (id, onAir) => director.setGraphicOnAir(id, onAir),
      focusCamera: (carIdx) => sim.focusCamera(carIdx, null),
      setBattle: (pair) => director.setBattle(pair),
      setFocusCar: (carIdx) => director.setFocusCar(carIdx),
      setLowerThirdCar: (carIdx) => director.setLowerThirdCar(carIdx),
      setFavoriteCar: (carIdx) => director.setFavoriteCar(carIdx),
      showEvent: (id) => director.showEvent(id),
      setOverlaysHidden: (hidden) => director.setOverlaysHidden(hidden),
      setTowerMode: (mode) => {
        directorPresets().setSettings('tower', {mode})
        publishDirectorSettings()
      },
      setTowerClass: (classId) => director.setTowerClass(classId)
    })
  )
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
