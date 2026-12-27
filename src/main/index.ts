import {app, ipcMain, BrowserWindow, clipboard, dialog, shell, globalShortcut, Notification} from 'electron'
import {mkdirSync, writeFileSync} from 'fs'
import {basename, dirname, join} from 'path'
import {WindowManager} from './windowManager'
import {SimService} from './simService'
import {ConfigStore} from './configStore'
import {OverlayServer} from './overlayServer'
import {SetupCoverStore} from './setupCover'
import {OverlayPresets, sanitizeBounds} from './overlayPresets'
import {isOverlayId, LiveUpdate, OVERLAY_IDS, OverlayReceiver} from './overlayUpdates'
import {hardenWebContents} from './webSecurity'
import {checkForUpdate} from './updateChecker'
import {fetchNews} from './newsService'
import {DirectorService} from './director/directorService'
import {DirectorPresets} from './director/directorPresets'
import {handleDirectorApi, type SettingsPatches} from './director/directorApi'
import {handleOverlaysApi, type OverlayChange, type OverlaysApiHost} from './overlaysApi'
import {ObsService} from './director/obsService'
import {CarImages} from './director/carImages'
import {checkEmbedding} from './director/videoFeedCheck'
import {sanitizeObsConnection, type ObsConnectionUpdate} from '../shared/obs'
import {SessionPersistence} from './director/sessionStore'
import {DirectorSessionStore} from './director/sessionFileStore'
import {isCameraTarget, resolveCameraTarget} from '../shared/cameraTargets'
import {commandGroupId, DefaultCameraGroup, defaultGroupName} from './director/defaultCamera'
import type {PresetManager} from './presetManager'
import {isHttpsUrl, isRepoUrl} from '../shared/links'
import {isHexColor} from '../shared/color'
import {isRecord} from '../shared/utils'
import {normalizeFeedUrl, type EmbedCheck} from '../shared/videoFeeds'
import {applyClassConfig, sanitizeClassConfig} from '../shared/directorClasses'
import {DEFAULT_DIRECTOR_SETTINGS} from '../shared/director'
import type {BattlePair, BroadcastGraphicId, DirectorCarStints, DirectorFrame, DirectorSettings, DirectorState} from '../shared/director'
import {
  IPC,
  DIRECTOR_PRESET_CHANNELS,
  OVERLAY_PRESET_CHANNELS,
  overlaySettingsChannel,
  SIMULATOR_IDS,
  UPDATE_MODES,
  COLOR_CORRECTION_MODES,
  isOverlaySupported,
  type AnyOverlaySettings,
  type CameraTarget,
  type AppConfig,
  type ColorCorrectionMode,
  type ConnectionStatus,
  type OverlayId,
  type OverlayBounds,
  type RelativeOverlaySettings,
  type StandingsOverlaySettings,
  type UpdateMode,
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
  type TrackShape,
  type SetupCoverImageResult,
  type SetupCoverState
} from '../shared/types'

// A second instance would write the same files and need the same port.
if (!app.requestSingleInstanceLock()) {
  console.log('[main] YAiRO is already running')
  app.exit()
}

const windowManager = new WindowManager()
const sim = new SimService(join(app.getPath('userData'), 'overlay-sessions'))
const configStore = new ConfigStore()
const overlayServer = new OverlayServer()
const presets = new OverlayPresets(configStore)
const setupCover = new SetupCoverStore(join(app.getPath('userData'), 'setup-cover'))
// Trading Paints puts the paints of the session drivers here.
const carImages = new CarImages(
  join(app.getPath('userData'), 'director-cache'),
  join(app.getPath('documents'), 'iRacing', 'paint')
)
const obs = new ObsService({
  publish: (status) => sendToWindow(windowManager.directorWindow, IPC.DIRECTOR_OBS_STATUS, status),
  settings: () => directorPresets().settings().obs,
  loadConnection: () => configStore.getObs()
})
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
  setSimPitWindow: (carIdx, extraSec) => {
    const trackId = latestDirectorFrame?.session.trackId
    const manualLossBySimName = trackId === undefined ? {} : (directorPresets().pitLoss()[String(trackId)] ?? {})
    sim.setPitWindow({carIdx, manualLossBySimName, extraSec})
  },
  setSimLiveLap: (carIdx) => sendLiveLap(carIdx),
  setSimHistoryCars: (request) => sim.setHistoryCars(request),
  setSimTeamCar: (request) => sim.setTeamCar(request),
  loadTeamDrivers: (carNumber) => directorPresets().teamDrivers()[carNumber] ?? [],
  loadGapsSettings: () => directorPresets().settings().gaps,
  setSimStintsCar: (carIdx) => {
    // The worker sends the stints of the new car with the next frame.
    if (carIdx === null) publishDirectorStints(null)
    sim.setStintsCar(carIdx)
  },
  setSimEnabled: (enabled) => {
    sim.setDirectorEnabled(enabled)
    obs.setActive(enabled)
    if (enabled) carImages.start()
    else carImages.stop()
    directorSession.reset()
    defaultCamera.reset()
    if (!enabled) publishDirectorFrame(null)
  },
  publish: publishDirectorState,
  loadEventSettings: () => directorPresets().settings().events,
  loadFavoriteSettings: () => directorPresets().settings().favorite,
  loadReplaySettings: () => directorPresets().settings().replay,
  loadLowerThirdSettings: () => directorPresets().settings().lowerThird,
  sendReplay: (command) => sim.replay(command),
  focusCamera: (carIdx, groupId) => focusCamera(carIdx, groupId),
  publishEvents: (log) => {
    sendToWindow(windowManager.directorWindow, IPC.DIRECTOR_EVENTS, log)
    // For the race control graphic.
    overlayServer.broadcast(IPC.DIRECTOR_EVENTS, log)
  }
})
const defaultCamera = new DefaultCameraGroup()
const directorSessionStore = new DirectorSessionStore(join(app.getPath('userData'), 'director-sessions'))
const directorSession = new SessionPersistence(directorSessionStore, {
  exportMain: () => director.exportMain(),
  restore: (saved, workerOnly) => {
    if (!latestDirectorFrame) return
    sim.restoreDirectorTracking(saved.worker, saved.cars)
    if (!workerOnly) director.restore(saved.main, saved.savedAt, latestDirectorFrame)
  },
  sessionChanged: () => director.clearRestoredNotice()
})

// Created on the first director start, so the default preset file only appears once the mode is used.
let directorPresetsInstance: DirectorPresets | null = null

function directorPresets(): DirectorPresets {
  directorPresetsInstance ??= new DirectorPresets(configStore)
  return directorPresetsInstance
}

let connectionStatus: ConnectionStatus = {connected: false, needsSetup: false, serverFailed: false}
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

function sendToWindow(win: BrowserWindow | null | undefined, channel: string, payload: unknown): void {
  if (win && !win.isDestroyed()) win.webContents.send(channel, payload)
}

function broadcastToOverlays(channel: string, payload: unknown): void {
  for (const win of windowManager.getAllOverlayWindows()) sendToWindow(win, channel, payload)
  // Mirror the same events to clients connected via browser
  // (see overlayServer.ts + useOverlayBridge.ts in the renderer).
  overlayServer.broadcast(channel, payload)
}

const overlayReceivers = new Map(OVERLAY_IDS.map((id) => [id, new OverlayReceiver(id)]))

// Data of a sim tick. An overlay only gets the channel it shows, and only if something changed.
function publishLive(channel: string, payload: unknown): void {
  const update = new LiveUpdate(channel, payload, configStore.getUpdateMode(), performance.now())
  for (const {id, window} of windowManager.getAllOverlayEntries()) {
    if (window.isDestroyed() || !window.isVisible()) continue
    if (overlayReceivers.get(id)?.accept(update)) window.webContents.send(channel, payload)
  }
  overlayServer.broadcastLive(update)
}

function broadcastToAll(channel: string, payload: unknown): void {
  broadcastToOverlays(channel, payload)
  sendToWindow(windowManager.controlWindow, channel, payload)
}

// Control Center, director window and OBS graphics. Overlay windows don't need it.
function publishDirectorState(state: DirectorState): void {
  sendToWindow(windowManager.controlWindow, IPC.DIRECTOR_STATE, state)
  sendToWindow(windowManager.directorWindow, IPC.DIRECTOR_STATE, state)
  overlayServer.broadcast(IPC.DIRECTOR_STATE, state)
}

let latestDirectorStints: DirectorCarStints | null = null

function publishDirectorStints(stints: DirectorCarStints | null): void {
  latestDirectorStints = stints
  sendToWindow(windowManager.directorWindow, IPC.DIRECTOR_STINTS, stints)
  overlayServer.broadcast(IPC.DIRECTOR_STINTS, stints)
}

function sendLiveLap(carIdx: number | null): void {
  const {liveLapReference, liveLapHoldSec} = directorPresets().settings().liveLap
  sim.setLiveLap({carIdx, reference: liveLapReference, holdSec: liveLapHoldSec})
}

// Director window and OBS graphics.
function publishVideoFeeds(): void {
  const feeds = directorPresets().videoFeeds()
  sendToWindow(windowManager.directorWindow, IPC.DIRECTOR_VIDEO_FEEDS, feeds)
  overlayServer.broadcast(IPC.DIRECTOR_VIDEO_FEEDS, feeds)
}

function publishDirectorSettings(): DirectorSettings {
  const settings = directorPresets().settings()
  const win = windowManager.directorWindow
  if (win && !win.isDestroyed()) {
    win.webContents.send(IPC.DIRECTOR_SETTINGS, settings)
    win.webContents.send(IPC.DIRECTOR_CLASSES, directorPresets().classes())
    win.webContents.send(IPC.DIRECTOR_PIT_LOSS, directorPresets().pitLoss())
    win.webContents.send(IPC.DIRECTOR_TEAM_DRIVERS, directorPresets().teamDrivers())
    win.webContents.send(IPC.DIRECTOR_SUN_CORRECTION, directorPresets().sunCorrection())
  }
  publishVideoFeeds()
  sim.setSunCorrections(directorPresets().sunCorrection())
  // Manual pit loss of the new preset.
  director.refreshPitWindow()
  overlayServer.broadcast(IPC.DIRECTOR_SETTINGS, settings)
  // The worker needs the trend laps, the gaps setting, the drivers of the preset and the live lap settings.
  director.refreshBattles()
  director.refreshTeamCar()
  sendLiveLap(director.getState().liveLapCarIdx)
  return settings
}

function saveDirectorSettings(patches: SettingsPatches): void {
  for (const [group, patch] of Object.entries(patches)) {
    directorPresets().setSettings(group as keyof DirectorSettings, patch)
  }
  publishDirectorSettings()
}

// Director window and OBS graphics. null clears the data, e.g. after a disconnect.
let latestDirectorFrame: DirectorFrame | null = null

function cameraGroupFor(groupId: number | null): number | null {
  if (!latestDirectorFrame) return groupId
  const {camera, sim: simName} = latestDirectorFrame
  return commandGroupId(camera, groupId, defaultGroupName(directorPresets().settings().camera, simName))
}

// groupId null = keep the current camera group.
function focusCamera(carIdx: number, groupId: number | null = null): void {
  sim.focusCamera(carIdx, cameraGroupFor(groupId))
}

// False if the target is not available in this sim.
function focusCameraTarget(target: CameraTarget): boolean {
  const action = resolveCameraTarget(latestDirectorFrame, target)
  if (action?.kind === 'sim') sim.focusCameraTarget(target, cameraGroupFor(null))
  else if (action?.kind === 'car') focusCamera(action.carIdx)
  return action !== null
}

// The director window gets the live frame, the broadcast graphics the frame at the picture time.
function withCarImages(frame: DirectorFrame): DirectorFrame {
  return {
    ...frame,
    cars: frame.cars.map((car) => {
      const urls = carImages.get(car.carIdx)
      return urls ? { ...car, carImage: urls.car, helmetImage: urls.helmet } : car
    })
  }
}

function publishDirectorFrame(frame: DirectorFrame | null, display: DirectorFrame | null = frame): void {
  const trackChanged = frame !== null && frame.session.trackId !== latestDirectorFrame?.session.trackId
  latestDirectorFrame = frame
  // The manual pit loss is per track.
  if (trackChanged) director.refreshPitWindow()
  sendToWindow(windowManager.directorWindow, IPC.DIRECTOR_FRAME, frame)
  overlayServer.broadcast(IPC.DIRECTOR_FRAME, display)
}

function appConfig(): AppConfig {
  return {...configStore.getGlobal(), overlays: presets.overlays(), targetLapTimeSec: presets.targetLapTimeSec()}
}

function publishConfig(): AppConfig {
  const config = appConfig()
  broadcastToAll(IPC.CONFIG_UPDATED, config)
  sendToWindow(windowManager.directorWindow, IPC.CONFIG_UPDATED, config)
  return config
}

function publishSetupCover(): SetupCoverState {
  const state = setupCover.state()
  overlayServer.broadcast(IPC.SETUP_COVER, state)
  return state
}

function publishPresets(): PresetState {
  const state = presets.state()
  sendToWindow(windowManager.controlWindow, OVERLAY_PRESET_CHANNELS.UPDATED, state)
  return state
}

function publishDirectorPresets(): PresetState {
  const state = directorPresets().manager.state()
  sendToWindow(windowManager.directorWindow, DIRECTOR_PRESET_CHANNELS.UPDATED, state)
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
  ipcMain.handle(IPC.CONFIG_SET_OVERLAY, (_evt, id: OverlayId, patch: unknown) => {
    if (!isOverlayId(id) || !isRecord(patch)) return appConfig()
    presets.setOverlay(id, patch)
    syncOverlayWindows()
    return publishConfig()
  })

  // Toggle edit mode (make overlays draggable)
  ipcMain.handle(IPC.EDIT_MODE_SET, (_evt, value: unknown) => {
    const enabled = value === true
    configStore.setEditMode(enabled)
    windowManager.setEditMode(enabled)
    return publishConfig()
  })

  // Control Center's accent color picker, live-applied to every window.
  ipcMain.handle(IPC.ACCENT_COLOR_SET, (_evt, accentColor: string) => {
    if (isHexColor(accentColor)) configStore.setAccentColor(accentColor)
    return publishConfig()
  })

  // Control Center's colorblind correction dropdown, live-applied to every window.
  ipcMain.handle(IPC.COLOR_CORRECTION_MODE_SET, (_evt, colorCorrectionMode: ColorCorrectionMode) => {
    if (COLOR_CORRECTION_MODES.includes(colorCorrectionMode)) configStore.setColorCorrectionMode(colorCorrectionMode)
    return publishConfig()
  })

  ipcMain.handle(IPC.UPDATE_MODE_SET, (_evt, updateMode: UpdateMode) => {
    if (UPDATE_MODES.includes(updateMode)) configStore.setUpdateMode(updateMode)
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
  ipcMain.handle(IPC.OVERLAY_BOUNDS_SET, (_evt, id: OverlayId, value: unknown) => {
    const bounds = sanitizeBounds(value)
    if (!isOverlayId(id) || !bounds) return appConfig()
    windowManager.setOverlayBounds(id, bounds)
    presets.setOverlay(id, {bounds})
    return publishConfig()
  })

  // Overlay reports its actual content size (auto-fit, or a forced resize
  // after a scale change even in edit mode, see useReportContentSize.ts)
  ipcMain.handle(
    IPC.OVERLAY_CONTENT_SIZE_SET,
    (_evt, id: OverlayId, width: number, height: number, force?: boolean) => {
      if (!Number.isInteger(width) || !Number.isInteger(height)) return
      windowManager.setOverlayContentSize(id, width, height, force === true)
    }
  )

  ipcMain.handle(IPC.OVERLAY_SETTINGS_GET, (_evt, id: OverlayId) => {
    if (!isOverlayId(id)) return null
    // An overlay window asks for this once it listens. Live data sent before that is lost.
    overlayReceivers.get(id)?.reset()
    return presets.settings(id)
  })

  ipcMain.handle(IPC.CONNECTION_STATUS_GET, () => connectionStatus)

  // Control Center's "copy overlay URL" button. Writes to the OS clipboard
  ipcMain.handle(IPC.CLIPBOARD_WRITE, (_evt, text: unknown) => {
    if (typeof text === 'string') clipboard.writeText(text)
  })

  ipcMain.handle(IPC.SETUP_COVER_GET, () => setupCover.state())

  ipcMain.handle(IPC.SETUP_COVER_IMAGE_CHOOSE, async (): Promise<SetupCoverImageResult> => {
    const options: Electron.OpenDialogOptions = {
      defaultPath: app.getPath('pictures'),
      filters: [{name: 'Image', extensions: ['webp', 'png', 'jpg', 'jpeg']}],
      properties: ['openFile']
    }
    const parent = windowManager.controlWindow
    const result = parent ? await dialog.showOpenDialog(parent, options) : await dialog.showOpenDialog(options)
    if (result.canceled || result.filePaths.length === 0) return {state: setupCover.state(), error: null}
    const error = setupCover.setImage(result.filePaths[0])
    return {state: publishSetupCover(), error}
  })

  ipcMain.handle(IPC.SETUP_COVER_IMAGE_RESET, () => {
    setupCover.reset()
    return publishSetupCover()
  })

  // Query the result of the startup update check (see checkForUpdate() below)
  ipcMain.handle(IPC.UPDATE_STATUS_GET, () => updateStatus)

  // The URL comes from the GitHub API (updateChecker.ts).
  ipcMain.handle(IPC.UPDATE_OPEN_RELEASE, (_evt, url: unknown) => {
    if (isRepoUrl(url)) void shell.openExternal(url)
  })

  ipcMain.handle(IPC.NEWS_GET, () => news)

  ipcMain.handle(IPC.NEWS_MARK_SEEN, (_evt, value: unknown) => {
    const ids = Array.isArray(value) ? value.filter((id): id is string => typeof id === 'string') : []
    configStore.markNewsSeen(ids)
    news = news.map((entry) => (ids.includes(entry.id) ? {...entry, seen: true} : entry))
  })

  // Links inside news bodies. The news text comes from our own repo, so any https URL is allowed.
  ipcMain.handle(IPC.NEWS_OPEN_LINK, (_evt, url: unknown) => {
    if (isHttpsUrl(url)) void shell.openExternal(url)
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
        if (!isOverlayId(id)) return null
        if (!isRecord(patch)) return presets.settings(id)
        const updated = presets.setSettings(id, patch)
        broadcastToOverlays(overlaySettingsChannel(id), updated)
        sendDriverWindowToSim(id, updated)
        return updated
      }
  )

  registerPresetHandlers()
  registerDirectorHandlers()
}

function startDirector(): void {
  directorPresets()
  director.start()
  publishDirectorSettings()
}

// Start parameter: opens the TV director right away, e.g. "YAiRO.exe --director".
const START_DIRECTOR_ARG = '--director'

function registerDirectorHandlers(): void {
  ipcMain.handle(IPC.DIRECTOR_STATE_GET, () => director.getState())

  ipcMain.handle(IPC.DIRECTOR_START, () => {
    startDirector()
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
  ipcMain.handle(IPC.DIRECTOR_REPLAY_EVENTS, (_evt, ids: unknown) => {
    if (Array.isArray(ids)) director.replayEvents(ids.filter((id): id is number => Number.isInteger(id)))
    return director.getState()
  })
  ipcMain.handle(IPC.DIRECTOR_REPLAY_HIGHLIGHTS, () => {
    director.playHighlights()
    return director.getState()
  })
  ipcMain.handle(IPC.DIRECTOR_REPLAY_LIVE, () => director.replayLive())
  ipcMain.handle(IPC.DIRECTOR_MARK, () => {
    director.mark()
    return director.getState()
  })
  ipcMain.handle(IPC.DIRECTOR_HIGHLIGHT_SET, (_evt, id: number, on: boolean) => director.setHighlight(id, on === true))

  ipcMain.handle(IPC.DIRECTOR_IMAGES_OPEN_FOLDER, async () => {
    const error = await shell.openPath(carImages.folder())
    if (error) console.error('Failed to open image cache folder:', error)
  })
  ipcMain.handle(IPC.DIRECTOR_IMAGES_CLEAR, () => carImages.clearCache())

  ipcMain.handle(IPC.DIRECTOR_SETTINGS_GET, () => directorPresets().settings())

  ipcMain.handle(IPC.DIRECTOR_PIT_LOSS_GET, () => directorPresets().pitLoss())
  ipcMain.handle(IPC.DIRECTOR_PIT_LOSS_SET, (_evt, trackId: unknown, simName: unknown, sec: unknown) => {
    if (!Number.isInteger(trackId) || typeof simName !== 'string') return directorPresets().pitLoss()
    const config = directorPresets().setPitLoss(trackId as number, simName, typeof sec === 'number' ? sec : null)
    director.refreshPitWindow()
    return config
  })
  ipcMain.handle(IPC.DIRECTOR_PIT_WINDOW_CAR_SET, (_evt, carIdx: number | null) => director.setPitWindowCar(carIdx))
  ipcMain.handle(IPC.DIRECTOR_LIVE_LAP_CAR_SET, (_evt, carIdx: number | null) => director.setLiveLapCar(carIdx))
  ipcMain.handle(IPC.DIRECTOR_STINTS_CAR_SET, (_evt, carIdx: number | null) => director.setStintsCar(carIdx))
  ipcMain.handle(IPC.DIRECTOR_STINTS_GET, () => latestDirectorStints)
  ipcMain.handle(IPC.DIRECTOR_HISTORY_CARS_SET, (_evt, carIdxs: number[] | null) => director.setHistoryCars(carIdxs))
  ipcMain.handle(IPC.DIRECTOR_RIVAL_TOGGLE, (_evt, carIdx: number) => director.toggleRival(carIdx))
  ipcMain.handle(IPC.DIRECTOR_RIVALS_CLEAR, () => director.clearRivals())
  ipcMain.handle(IPC.DIRECTOR_CAMERA_HOLD_SET, (_evt, hold: unknown) => director.setCameraHold(hold === true))
  ipcMain.handle(IPC.DIRECTOR_OBS_STATUS_GET, () => obs.getStatus())
  ipcMain.handle(IPC.DIRECTOR_OBS_CONNECTION_SET, (_evt, update: unknown) => {
    const raw = (update && typeof update === 'object' ? update : {}) as Partial<ObsConnectionUpdate>
    configStore.setObs(sanitizeObsConnection(raw), typeof raw.password === 'string' ? raw.password : null)
    obs.reconnect()
    return obs.getStatus()
  })
  ipcMain.handle(IPC.DIRECTOR_OBS_SCENE_SET, (_evt, scene: unknown) =>
    typeof scene === 'string' ? obs.setScene(scene) : 'No scene given'
  )
  ipcMain.handle(IPC.DIRECTOR_OBS_RESULT_DISMISS, () => obs.dismissResult())
  ipcMain.handle(IPC.DIRECTOR_SUN_CORRECTION_GET, () => directorPresets().sunCorrection())
  ipcMain.handle(IPC.DIRECTOR_SUN_CORRECTION_SET, (_evt, trackId: unknown, hours: unknown) => {
    if (!Number.isInteger(trackId) || typeof hours !== 'number') return directorPresets().sunCorrection()
    const config = directorPresets().setSunCorrection(trackId as number, hours)
    sim.setSunCorrections(config)
    return config
  })
  ipcMain.handle(IPC.DIRECTOR_TEAM_DRIVERS_GET, () => directorPresets().teamDrivers())
  ipcMain.handle(IPC.DIRECTOR_TEAM_DRIVERS_SET, (_evt, carNumber: unknown, names: unknown) => {
    if (typeof carNumber !== 'string' || !Array.isArray(names)) return directorPresets().teamDrivers()
    const config = directorPresets().setTeamDrivers(carNumber, names.filter((name) => typeof name === 'string'))
    director.refreshTeamCar()
    return config
  })
  ipcMain.handle(IPC.DIRECTOR_VIDEO_FEEDS_GET, () => directorPresets().videoFeeds())
  ipcMain.handle(IPC.DIRECTOR_VIDEO_FEEDS_SET, (_evt, feeds: unknown) => {
    directorPresets().setVideoFeeds(feeds)
    publishVideoFeeds()
  })
  ipcMain.handle(IPC.DIRECTOR_VIDEO_FEED_CHECK, (_evt, text: unknown): EmbedCheck | Promise<EmbedCheck> => {
    const url = typeof text === 'string' ? normalizeFeedUrl(text) : null
    return url ? checkEmbedding(url) : 'unreachable'
  })
  // normalizeFeedUrl() lets only http(s) addresses through to the OS.
  ipcMain.handle(IPC.DIRECTOR_VIDEO_FEED_OPEN, (_evt, text: unknown) => {
    const url = typeof text === 'string' ? normalizeFeedUrl(text) : null
    if (url) void shell.openExternal(url)
  })
  ipcMain.handle(IPC.DIRECTOR_PIT_WINDOW_EXTRA_SET, (_evt, sec: unknown) =>
    director.setPitWindowExtra(typeof sec === 'number' ? sec : 0)
  )
  ipcMain.handle(IPC.DIRECTOR_CLASSES_GET, () => directorPresets().classes())
  ipcMain.handle(IPC.DIRECTOR_CLASSES_SET, (_evt, config: unknown) =>
    directorPresets().setClasses(sanitizeClassConfig(config))
  )

  ipcMain.handle(
    IPC.DIRECTOR_SETTINGS_SET,
    <G extends keyof DirectorSettings>(_evt: Electron.IpcMainInvokeEvent, group: G, patch: Partial<DirectorSettings[G]>) => {
      const known = Object.prototype.hasOwnProperty.call(directorPresets().settings(), group)
      if (!known || !isRecord(patch)) return directorPresets().settings()
      directorPresets().setSettings(group, patch)
      return publishDirectorSettings()
    }
  )

  ipcMain.handle(IPC.DIRECTOR_FOCUS_CAMERA, (_evt, carIdx: number, groupId: number | null) => {
    if (!director.getState().active || !Number.isInteger(carIdx)) return
    focusCamera(carIdx, Number.isInteger(groupId) ? groupId : null)
  })

  ipcMain.handle(IPC.DIRECTOR_CAMERA_TARGET, (_evt, target: unknown) => {
    if (director.getState().active && isCameraTarget(target)) focusCameraTarget(target)
  })
  ipcMain.handle(IPC.DIRECTOR_SIM_UI_SET, (_evt, hidden: unknown) => {
    if (director.getState().active) sim.setSimUiHidden(hidden === true)
  })

  ipcMain.handle(IPC.DIRECTOR_RESTORE_DISCARD, () => {
    if (director.getState().restoredAt === null) return director.getState()
    sim.discardDirectorTracking()
    directorSession.discard()
    return director.discardRestored()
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

function activatePreset({manager, onActiveChanged, publish}: PresetIpcTarget, id: string): PresetState {
  if (manager().activate(id)) onActiveChanged()
  return publish()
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

  ipcMain.handle(channels.ACTIVATE, (_evt, id: string) => activatePreset(target, id))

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

const overlayPresetTarget: PresetIpcTarget = {
  channels: OVERLAY_PRESET_CHANNELS,
  manager: () => presets.manager,
  window: () => windowManager.controlWindow,
  onActiveChanged: applyActivePreset,
  publish: publishPresets
}

const directorPresetTarget: PresetIpcTarget = {
  channels: DIRECTOR_PRESET_CHANNELS,
  manager: () => directorPresets().manager,
  window: () => windowManager.directorWindow,
  onActiveChanged: () => {
    director.applyPreset()
    publishDirectorSettings()
  },
  publish: publishDirectorPresets
}

function registerPresetHandlers(): void {
  ipcMain.handle(IPC.OVERLAYS_CENTER, () => centerAllOverlays())
  registerPresetIpc(overlayPresetTarget)
  registerPresetIpc(directorPresetTarget)
}

function saveOverlayChanges(changes: OverlayChange[]): void {
  for (const {id, enabled, settings} of changes) {
    if (enabled !== undefined) presets.setOverlay(id, {enabled})
    if (Object.keys(settings).length === 0) continue
    const updated = presets.setSettings(id, settings)
    broadcastToAll(overlaySettingsChannel(id), updated)
    sendDriverWindowToSim(id, updated)
  }
  if (changes.every(({enabled}) => enabled === undefined)) return
  syncOverlayWindows()
  publishConfig()
}

const overlaysApiHost: OverlaysApiHost = {
  simulator: () => configStore.getGlobal().simulator,
  overlays: () => presets.overlays(),
  settings: (id) => presets.settings(id),
  save: saveOverlayChanges,
  editMode: () => configStore.getGlobal().editMode,
  presets: () => presets.state(),
  activatePreset: (id) => void activatePreset(overlayPresetTarget, id)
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

  sendDriverWindowToSim('relative', presets.settings('relative'))
  sendDriverWindowToSim('standings', presets.settings('standings'))
}

// The worker only builds the rows that Relative and Standings show.
function sendDriverWindowToSim(id: OverlayId, settings: AnyOverlaySettings): void {
  if (id === 'relative') {
    const {driversAhead, driversBehind} = settings as RelativeOverlaySettings
    sim.setRelativeWindow(driversAhead, driversBehind)
  } else if (id === 'standings') {
    const {driversAhead, driversBehind, topCount} = settings as StandingsOverlaySettings
    sim.setStandingsWindow(driversAhead, driversBehind, topCount)
  }
}

// The director window shows the status too.
function setConnectionStatus(patch: Partial<ConnectionStatus>): void {
  connectionStatus = {...connectionStatus, ...patch}
  broadcastToAll(IPC.CONNECTION_STATUS, connectionStatus)
  sendToWindow(windowManager.directorWindow, IPC.CONNECTION_STATUS, connectionStatus)
}

function registerSimEvents(): void {
  sim.on('telemetry', (data) => {
    publishLive(IPC.TELEMETRY_UPDATE, data)
  })
  sim.on('standings', (data) => {
    publishLive(IPC.STANDINGS_UPDATE, data)
  })
  sim.on('relative', (data) => {
    publishLive(IPC.RELATIVE_UPDATE, data)
  })
  sim.on('trackmap', (data) => {
    publishLive(IPC.TRACKMAP_UPDATE, data)
  })
  sim.on('flags', (data) => {
    publishLive(IPC.FLAGS_UPDATE, data)
  })
  sim.on('setupVisible', (value) => overlayServer.broadcast(IPC.SETUP_VISIBLE, value))
  sim.on('directorFrame', (data, display) => {
    if (!director.getState().active) return
    // Before the event detection, so events carry the shown class names.
    const frame = withCarImages(applyClassConfig(data, directorPresets().classes()))
    publishDirectorFrame(frame, display ? withCarImages(applyClassConfig(display, directorPresets().classes())) : frame)
    directorSession.handleFrame(frame)
    director.handleFrame(frame)
    obs.handleFrame(frame)
    const cameraSwitch = defaultCamera.handleFrame(frame, defaultGroupName(directorPresets().settings().camera, frame.sim))
    if (cameraSwitch) sim.focusCamera(cameraSwitch.carIdx, cameraSwitch.groupId)
  })
  sim.on('carAppearance', (data) => carImages.setAppearance(data))
  // Only for the broadcast graphics, the director window just picks the cars.
  sim.on('directorHistory', (data) => {
    if (director.getState().active) overlayServer.broadcast(IPC.DIRECTOR_HISTORY, data)
  })
  sim.on('directorStints', (data) => {
    if (director.getState().active) publishDirectorStints(data)
  })
  sim.on('directorTrackingState', (simulator, state) => directorSession.handleTrackingState(simulator, state))
  sim.on('trackShape', (data) => {
    trackShape = data
    broadcastToOverlays(IPC.TRACK_SHAPE_UPDATE, data)
    overlayServer.broadcast(IPC.DIRECTOR_TRACK_SHAPE, data)
  })
  sim.on('connected', () => {
    setConnectionStatus({connected: true})
  })
  sim.on('crashed', () => directorSession.workerCrashed())
  sim.on('disconnected', (crashed) => {
    publishDirectorFrame(null)
    trackShape = null
    broadcastToOverlays(IPC.TRACK_SHAPE_UPDATE, null)
    overlayServer.broadcast(IPC.DIRECTOR_TRACK_SHAPE, null)
    // After a crash an open setup must stay covered, the new worker reports the real state.
    if (!crashed) overlayServer.broadcast(IPC.SETUP_VISIBLE, false)
    setConnectionStatus({connected: false})
    // The overlays drop their live data now.
    for (const receiver of overlayReceivers.values()) receiver.reset()
    overlayServer.resetLive()
  })
  sim.on('needsSetup', (needsSetup) => {
    setConnectionStatus({needsSetup})
  })
}

app.whenReady().then(() => {
  hardenWebContents()
  directorSessionStore.cleanup(Date.now())
  registerIpcHandlers()
  registerSimEvents()

  createControlWindow()
  syncOverlayWindows()
  sim.start(configStore.getGlobal().simulator)
  if (process.argv.includes(START_DIRECTOR_ARG)) startDirector()
  overlayServer.setApiHandler((method, url, body) =>
    handleOverlaysApi(method, url, body, overlaysApiHost) ??
    handleDirectorApi(method, url, body, {
      state: () => director.getState(),
      frame: () => (director.getState().active ? latestDirectorFrame : null),
      // Without a director start there is no preset file yet, and a state query should not create one.
      settings: () => directorPresetsInstance?.settings() ?? DEFAULT_DIRECTOR_SETTINGS,
      events: () => director.getEvents(),
      setGraphicsOnAir: (onAir) => director.setGraphicsOnAir(onAir),
      focusCamera: (carIdx) => focusCamera(carIdx),
      focusCameraTarget,
      setSimUiHidden: (hidden) => sim.setSimUiHidden(hidden),
      setBattle: (pair) => director.setBattle(pair),
      setBattleTrendVisible: (visible) => director.setBattleTrendVisible(visible),
      setGapsTrendVisible: (visible) => director.setGapsTrendVisible(visible),
      setFocusCar: (carIdx) => director.setFocusCar(carIdx),
      setLowerThirdCar: (carIdx) => director.setLowerThirdCar(carIdx),
      setFavoriteCar: (carIdx) => director.setFavoriteCar(carIdx),
      setPitWindowCar: (carIdx) => director.setPitWindowCar(carIdx),
      setPitWindowExtra: (sec) => director.setPitWindowExtra(sec),
      setLiveLapCar: (carIdx) => director.setLiveLapCar(carIdx),
      setStintsCar: (carIdx) => director.setStintsCar(carIdx),
      setHistoryCars: (carIdxs) => director.setHistoryCars(carIdxs),
      setRivals: (carIdxs) => director.setRivals(carIdxs),
      setCameraHold: (hold) => director.setCameraHold(hold),
      showEvent: (id) => director.showEvent(id),
      replayEvent: (id) => director.replayEvents([id]),
      replayLatest: () => director.replayLatest(),
      playHighlights: () => director.playHighlights(),
      replayLive: () => director.replayLive(),
      mark: () => director.mark(),
      setOverlaysHidden: (hidden) => director.setOverlaysHidden(hidden),
      saveSettings: saveDirectorSettings,
      presets: () => directorPresets().manager.state(),
      activatePreset: (id) => void activatePreset(directorPresetTarget, id),
      setTowerClass: (classId) => director.setTowerClass(classId),
      obs: () => {
        const {state, currentScene, scenes} = obs.getStatus()
        return {state, currentScene, scenes}
      },
      setObsScene: (scene) => {
        const error = obs.sceneError(scene)
        if (!error)
          void obs.setScene(scene).then((failed) => {
            if (failed) console.warn(`[obs] ${failed}`)
          })
        return error
      }
    })
  )
  overlayServer.setImageFiles((file) => carImages.filePath(file))
  overlayServer.setSetupCoverFiles((file) => setupCover.filePath(file))
  publishSetupCover()
  overlayServer.start(() => setConnectionStatus({serverFailed: true}))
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
    sendToWindow(windowManager.controlWindow, IPC.UPDATE_STATUS, updateStatus)
  })

  fetchNews(app.getVersion(), configStore.getSeenNewsIds()).then((entries) => {
    news = entries
    sendToWindow(windowManager.controlWindow, IPC.NEWS, news)
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createControlWindow()
    }
  })
})

app.on('second-instance', (_evt, argv) => {
  if (argv.includes(START_DIRECTOR_ARG)) startDirector()
  else windowManager.focusControlWindow()
})

let simStopped = false

app.on('will-quit', (event) => {
  globalShortcut.unregisterAll()
  if (simStopped) return
  // Quitting while the worker sits in a native SDK call would crash, and it still saves its lap data.
  event.preventDefault()
  overlayServer.stop()
  void Promise.allSettled([sim.stop(), directorSessionStore.idle()]).then(() => {
    simStopped = true
    app.quit()
  })
})
