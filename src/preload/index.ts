import type { ObsConnectionUpdate, ObsStatus } from '../shared/obs'
import { contextBridge, ipcRenderer } from 'electron'
import {
  DIRECTOR_PRESET_CHANNELS,
  IPC,
  OVERLAY_PRESET_CHANNELS,
  OVERLAY_WINDOW_ARG,
  overlaySettingsChannel
} from '../shared/types'
import type {
  AnyOverlaySettings,
  AppConfig,
  CameraTarget,
  ColorCorrectionMode,
  ConnectionStatus,
  FlagsData,
  NewsEntry,
  OverlayBounds,
  OverlayId,
  OverlayScreenshotResult,
  PresetChannels,
  PresetExportResult,
  PresetImportChoice,
  PresetImportResult,
  PresetState,
  RelativeData,
  SimulatorId,
  StandingsData,
  TelemetryData,
  TrackMapData,
  TrackShape,
  UpdateMode,
  UpdateStatus,
  SetupCoverImageResult,
  SetupCoverState
} from '../shared/types'
import type {
  BattlePair,
  BroadcastGraphicId,
  DirectorCarStints,
  DirectorClassConfig,
  PitLossConfig,
  SunCorrectionConfig,
  TeamDriversConfig,
  DirectorEvent,
  DirectorFrame,
  DirectorSettings,
  DirectorState
} from '../shared/director'
import type { EmbedCheck, VideoFeed } from '../shared/videoFeeds'

function presetApi(channels: PresetChannels) {
  return {
    get: (): Promise<PresetState> => ipcRenderer.invoke(channels.GET),
    // Picks up preset files changed in the explorer.
    refresh: (): Promise<PresetState> => ipcRenderer.invoke(channels.REFRESH),
    activate: (id: string): Promise<PresetState> => ipcRenderer.invoke(channels.ACTIVATE, id),
    create: (name: string): Promise<PresetState> => ipcRenderer.invoke(channels.CREATE, name),
    duplicate: (id: string, name: string): Promise<PresetState> => ipcRenderer.invoke(channels.DUPLICATE, id, name),
    rename: (id: string, name: string): Promise<PresetState> => ipcRenderer.invoke(channels.RENAME, id, name),
    remove: (id: string): Promise<PresetState> => ipcRenderer.invoke(channels.DELETE, id),
    import: (): Promise<PresetImportResult> => ipcRenderer.invoke(channels.IMPORT),
    resolveImport: (choice: PresetImportChoice): Promise<PresetImportResult> =>
      ipcRenderer.invoke(channels.IMPORT_RESOLVE, choice),
    export: (id: string): Promise<PresetExportResult> => ipcRenderer.invoke(channels.EXPORT, id),
    openFolder: (): Promise<void> => ipcRenderer.invoke(channels.OPEN_FOLDER),
    dismissNotices: (): Promise<PresetState> => ipcRenderer.invoke(channels.NOTICES_DISMISS),
    onState: (cb: (state: PresetState) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, state: PresetState) => cb(state)
      ipcRenderer.on(channels.UPDATED, listener)
      return () => ipcRenderer.removeListener(channels.UPDATED, listener)
    }
  }
}

export type PresetApi = ReturnType<typeof presetApi>

const director = {
  presets: presetApi(DIRECTOR_PRESET_CHANNELS),

  getState: (): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_STATE_GET),

  // Opens the director window or focuses it.
  start: (): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_START),

  setGraphicOnAir: (id: BroadcastGraphicId, onAir: boolean): Promise<DirectorState> =>
    ipcRenderer.invoke(IPC.DIRECTOR_GRAPHIC_SET, id, onAir),

  // null or the same car twice clears the pair.
  setBattle: (pair: BattlePair | null): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_BATTLE_SET, pair),

  setBattleTrendVisible: (visible: boolean): Promise<DirectorState> =>
    ipcRenderer.invoke(IPC.DIRECTOR_BATTLE_TREND_SET, visible),

  setGapsTrendVisible: (visible: boolean): Promise<DirectorState> =>
    ipcRenderer.invoke(IPC.DIRECTOR_GAPS_TREND_SET, visible),

  // Driver for the "driver gaps" graphic. null clears it.
  setFocusCar: (carIdx: number | null): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_FOCUS_CAR_SET, carIdx),

  // Driver of the lower third graphic. null clears it.
  setLowerThirdCar: (carIdx: number | null): Promise<DirectorState> =>
    ipcRenderer.invoke(IPC.DIRECTOR_LOWER_THIRD_SET, carIdx),

  // null clears the favorite.
  setFavoriteCar: (carIdx: number | null): Promise<DirectorState> =>
    ipcRenderer.invoke(IPC.DIRECTOR_FAVORITE_SET, carIdx),

  // Main class of the timing tower. null = strongest class.
  setTowerClass: (classId: number | null): Promise<DirectorState> =>
    ipcRenderer.invoke(IPC.DIRECTOR_TOWER_CLASS_SET, classId),

  getEvents: (): Promise<DirectorEvent[]> => ipcRenderer.invoke(IPC.DIRECTOR_EVENTS_GET),

  // Queues a logged event for the banner graphic.
  showEvent: (id: number): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_EVENT_SHOW, id),

  clearEvents: (): Promise<void> => ipcRenderer.invoke(IPC.DIRECTOR_EVENTS_CLEAR),

  // Instant replay in the sim, oldest event first, then back to live.
  replayEvents: (ids: number[]): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_REPLAY_EVENTS, ids),
  playHighlights: (): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_REPLAY_HIGHLIGHTS),
  replayLive: (): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_REPLAY_LIVE),
  // Bookmark event at the current session time, car = car on camera.
  mark: (): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_MARK),
  setHighlight: (id: number, on: boolean): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_HIGHLIGHT_SET, id, on),

  // Newest first.
  onEvents: (cb: (log: DirectorEvent[]) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, log: DirectorEvent[]) => cb(log)
    ipcRenderer.on(IPC.DIRECTOR_EVENTS, listener)
    return () => ipcRenderer.removeListener(IPC.DIRECTOR_EVENTS, listener)
  },

  getSettings: (): Promise<DirectorSettings> => ipcRenderer.invoke(IPC.DIRECTOR_SETTINGS_GET),

  setSettings: <G extends keyof DirectorSettings>(group: G, patch: Partial<DirectorSettings[G]>): Promise<DirectorSettings> =>
    ipcRenderer.invoke(IPC.DIRECTOR_SETTINGS_SET, group, patch),

  onSettings: (cb: (settings: DirectorSettings) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, settings: DirectorSettings) => cb(settings)
    ipcRenderer.on(IPC.DIRECTOR_SETTINGS, listener)
    return () => ipcRenderer.removeListener(IPC.DIRECTOR_SETTINGS, listener)
  },

  getClasses: (): Promise<DirectorClassConfig> => ipcRenderer.invoke(IPC.DIRECTOR_CLASSES_GET),

  setClasses: (config: DirectorClassConfig): Promise<DirectorClassConfig> =>
    ipcRenderer.invoke(IPC.DIRECTOR_CLASSES_SET, config),

  // Only on preset switch. setClasses() returns the saved config itself.
  onClasses: (cb: (config: DirectorClassConfig) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, config: DirectorClassConfig) => cb(config)
    ipcRenderer.on(IPC.DIRECTOR_CLASSES, listener)
    return () => ipcRenderer.removeListener(IPC.DIRECTOR_CLASSES, listener)
  },

  getPitLoss: (): Promise<PitLossConfig> => ipcRenderer.invoke(IPC.DIRECTOR_PIT_LOSS_GET),

  // Manual pit loss of a class on a track. null removes it.
  setPitLoss: (trackId: number, simName: string, sec: number | null): Promise<PitLossConfig> =>
    ipcRenderer.invoke(IPC.DIRECTOR_PIT_LOSS_SET, trackId, simName, sec),

  // Only on preset switch. setPitLoss() returns the saved config itself.
  onPitLoss: (cb: (config: PitLossConfig) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, config: PitLossConfig) => cb(config)
    ipcRenderer.on(IPC.DIRECTOR_PIT_LOSS, listener)
    return () => ipcRenderer.removeListener(IPC.DIRECTOR_PIT_LOSS, listener)
  },

  // null = the favorite car.
  setPitWindowCar: (carIdx: number | null): Promise<DirectorState> =>
    ipcRenderer.invoke(IPC.DIRECTOR_PIT_WINDOW_CAR_SET, carIdx),
  setPitWindowExtra: (sec: number): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_PIT_WINDOW_EXTRA_SET, sec),
  // null = the camera car.
  setLiveLapCar: (carIdx: number | null): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_LIVE_LAP_CAR_SET, carIdx),
  // null = the favorite car.
  setStintsCar: (carIdx: number | null): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_STINTS_CAR_SET, carIdx),
  getStints: (): Promise<DirectorCarStints | null> => ipcRenderer.invoke(IPC.DIRECTOR_STINTS_GET),
  setHistoryCars: (carIdxs: number[] | null): Promise<DirectorState> =>
    ipcRenderer.invoke(IPC.DIRECTOR_HISTORY_CARS_SET, carIdxs),
  toggleRival: (carIdx: number): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_RIVAL_TOGGLE, carIdx),
  clearRivals: (): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_RIVALS_CLEAR),
  setCameraHold: (hold: boolean): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_CAMERA_HOLD_SET, hold),
  obs: {
    getStatus: (): Promise<ObsStatus> => ipcRenderer.invoke(IPC.DIRECTOR_OBS_STATUS_GET),
    setConnection: (update: ObsConnectionUpdate): Promise<ObsStatus> => ipcRenderer.invoke(IPC.DIRECTOR_OBS_CONNECTION_SET, update),
    // Error text, null = switched.
    setScene: (scene: string): Promise<string | null> => ipcRenderer.invoke(IPC.DIRECTOR_OBS_SCENE_SET, scene),
    dismissResult: (): Promise<void> => ipcRenderer.invoke(IPC.DIRECTOR_OBS_RESULT_DISMISS),
    onStatus: (cb: (status: ObsStatus) => void) => {
      const listener = (_e: Electron.IpcRendererEvent, status: ObsStatus) => cb(status)
      ipcRenderer.on(IPC.DIRECTOR_OBS_STATUS, listener)
      return () => ipcRenderer.removeListener(IPC.DIRECTOR_OBS_STATUS, listener)
    }
  },
  getSunCorrection: (): Promise<SunCorrectionConfig> => ipcRenderer.invoke(IPC.DIRECTOR_SUN_CORRECTION_GET),
  // Hours added to the time zone estimated for the track. 0 removes it.
  setSunCorrection: (trackId: number, hours: number): Promise<SunCorrectionConfig> =>
    ipcRenderer.invoke(IPC.DIRECTOR_SUN_CORRECTION_SET, trackId, hours),
  onSunCorrection: (cb: (config: SunCorrectionConfig) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, config: SunCorrectionConfig) => cb(config)
    ipcRenderer.on(IPC.DIRECTOR_SUN_CORRECTION, listener)
    return () => ipcRenderer.removeListener(IPC.DIRECTOR_SUN_CORRECTION, listener)
  },
  getTeamDrivers: (): Promise<TeamDriversConfig> => ipcRenderer.invoke(IPC.DIRECTOR_TEAM_DRIVERS_GET),
  // Empty list removes the car.
  setTeamDrivers: (carNumber: string, names: string[]): Promise<TeamDriversConfig> =>
    ipcRenderer.invoke(IPC.DIRECTOR_TEAM_DRIVERS_SET, carNumber, names),
  // Only on preset switch. setTeamDrivers() returns the saved config itself.
  onTeamDrivers: (cb: (config: TeamDriversConfig) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, config: TeamDriversConfig) => cb(config)
    ipcRenderer.on(IPC.DIRECTOR_TEAM_DRIVERS, listener)
    return () => ipcRenderer.removeListener(IPC.DIRECTOR_TEAM_DRIVERS, listener)
  },
  getVideoFeeds: (): Promise<VideoFeed[]> => ipcRenderer.invoke(IPC.DIRECTOR_VIDEO_FEEDS_GET),
  // The saved feeds come back over onVideoFeeds().
  setVideoFeeds: (feeds: VideoFeed[]): Promise<void> => ipcRenderer.invoke(IPC.DIRECTOR_VIDEO_FEEDS_SET, feeds),
  onVideoFeeds: (cb: (feeds: VideoFeed[]) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, feeds: VideoFeed[]) => cb(feeds)
    ipcRenderer.on(IPC.DIRECTOR_VIDEO_FEEDS, listener)
    return () => ipcRenderer.removeListener(IPC.DIRECTOR_VIDEO_FEEDS, listener)
  },
  // Whether the page may be shown inside the graphic.
  checkVideoFeed: (url: string): Promise<EmbedCheck> => ipcRenderer.invoke(IPC.DIRECTOR_VIDEO_FEED_CHECK, url),
  openVideoFeed: (url: string): Promise<void> => ipcRenderer.invoke(IPC.DIRECTOR_VIDEO_FEED_OPEN, url),
  onStints: (cb: (stints: DirectorCarStints | null) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, stints: DirectorCarStints | null) => cb(stints)
    ipcRenderer.on(IPC.DIRECTOR_STINTS, listener)
    return () => ipcRenderer.removeListener(IPC.DIRECTOR_STINTS, listener)
  },

  // groupId null = keep the current camera group.
  focusCamera: (carIdx: number, groupId: number | null = null): Promise<void> =>
    ipcRenderer.invoke(IPC.DIRECTOR_FOCUS_CAMERA, carIdx, groupId),

  setOverlaysHidden: (hidden: boolean): Promise<DirectorState> =>
    ipcRenderer.invoke(IPC.DIRECTOR_OVERLAYS_HIDDEN_SET, hidden),

  // Special camera, see CAMERA_TARGETS.
  focusCameraTarget: (target: CameraTarget): Promise<void> => ipcRenderer.invoke(IPC.DIRECTOR_CAMERA_TARGET, target),

  // Clean feed: hides the sim's own UI.
  setSimUiHidden: (hidden: boolean): Promise<void> => ipcRenderer.invoke(IPC.DIRECTOR_SIM_UI_SET, hidden),

  // Cache folder of the car and helmet images.
  openImagesFolder: (): Promise<void> => ipcRenderer.invoke(IPC.DIRECTOR_IMAGES_OPEN_FOLDER),
  clearImages: (): Promise<void> => ipcRenderer.invoke(IPC.DIRECTOR_IMAGES_CLEAR),

  // Drops the data restored for this session and starts fresh.
  discardRestored: (): Promise<DirectorState> => ipcRenderer.invoke(IPC.DIRECTOR_RESTORE_DISCARD),

  onState: (cb: (state: DirectorState) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, state: DirectorState) => cb(state)
    ipcRenderer.on(IPC.DIRECTOR_STATE, listener)
    return () => ipcRenderer.removeListener(IPC.DIRECTOR_STATE, listener)
  },

  onFrame: (cb: (frame: DirectorFrame | null) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, frame: DirectorFrame | null) => cb(frame)
    ipcRenderer.on(IPC.DIRECTOR_FRAME, listener)
    return () => ipcRenderer.removeListener(IPC.DIRECTOR_FRAME, listener)
  }
}

const api = {
  director,

  // --- one-off queries ---
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke(IPC.CONFIG_GET),

  getConnectionStatus: (): Promise<ConnectionStatus> => ipcRenderer.invoke(IPC.CONNECTION_STATUS_GET),

  getUpdateStatus: (): Promise<UpdateStatus> => ipcRenderer.invoke(IPC.UPDATE_STATUS_GET),

  getTrackShape: (): Promise<TrackShape | null> => ipcRenderer.invoke(IPC.TRACK_SHAPE_GET),

  openReleasePage: (url: string): Promise<void> => ipcRenderer.invoke(IPC.UPDATE_OPEN_RELEASE, url),

  getNews: (): Promise<NewsEntry[]> => ipcRenderer.invoke(IPC.NEWS_GET),

  markNewsSeen: (ids: string[]): Promise<void> => ipcRenderer.invoke(IPC.NEWS_MARK_SEEN, ids),

  openNewsLink: (url: string): Promise<void> => ipcRenderer.invoke(IPC.NEWS_OPEN_LINK, url),

  getScreenshotsEnabled: (): Promise<boolean> => ipcRenderer.invoke(IPC.OVERLAY_SCREENSHOTS_ENABLED_GET),

  takeOverlayScreenshot: (id: OverlayId): Promise<OverlayScreenshotResult> =>
    ipcRenderer.invoke(IPC.OVERLAY_SCREENSHOT, id),

  // --- actions from the Control Center ---
  setOverlay: (id: OverlayId, patch: Partial<{ enabled: boolean; bounds: OverlayBounds }>) =>
    ipcRenderer.invoke(IPC.CONFIG_SET_OVERLAY, id, patch),

  setEditMode: (enabled: boolean) => ipcRenderer.invoke(IPC.EDIT_MODE_SET, enabled),

  setAccentColor: (color: string): Promise<AppConfig> => ipcRenderer.invoke(IPC.ACCENT_COLOR_SET, color),

  setColorCorrectionMode: (mode: ColorCorrectionMode): Promise<AppConfig> =>
    ipcRenderer.invoke(IPC.COLOR_CORRECTION_MODE_SET, mode),

  setUpdateMode: (mode: UpdateMode): Promise<AppConfig> => ipcRenderer.invoke(IPC.UPDATE_MODE_SET, mode),

  setTargetLapTimeSec: (targetLapTimeSec: number): Promise<AppConfig> =>
    ipcRenderer.invoke(IPC.TARGET_LAP_TIME_SET, targetLapTimeSec),

  setSimulator: (simulator: SimulatorId): Promise<AppConfig> => ipcRenderer.invoke(IPC.SIMULATOR_SET, simulator),

  copyToClipboard: (text: string): Promise<void> => ipcRenderer.invoke(IPC.CLIPBOARD_WRITE, text),

  setupCover: {
    get: (): Promise<SetupCoverState> => ipcRenderer.invoke(IPC.SETUP_COVER_GET),
    chooseImage: (): Promise<SetupCoverImageResult> => ipcRenderer.invoke(IPC.SETUP_COVER_IMAGE_CHOOSE),
    resetImage: (): Promise<SetupCoverState> => ipcRenderer.invoke(IPC.SETUP_COVER_IMAGE_RESET)
  },

  setOverlayBounds: (id: OverlayId, bounds: OverlayBounds) =>
    ipcRenderer.invoke(IPC.OVERLAY_BOUNDS_SET, id, bounds),

  setOverlayContentSize: (id: OverlayId, width: number, height: number, force?: boolean) =>
    ipcRenderer.invoke(IPC.OVERLAY_CONTENT_SIZE_SET, id, width, height, force),

  getOverlaySettings: (id: OverlayId): Promise<AnyOverlaySettings> =>
    ipcRenderer.invoke(IPC.OVERLAY_SETTINGS_GET, id),

  setOverlaySettings: (id: OverlayId, patch: Partial<AnyOverlaySettings>): Promise<AnyOverlaySettings> =>
    ipcRenderer.invoke(IPC.OVERLAY_SETTINGS_SET, id, patch),

  centerAllOverlays: (): Promise<AppConfig> => ipcRenderer.invoke(IPC.OVERLAYS_CENTER),

  // Presets of the active simulator.
  presets: presetApi(OVERLAY_PRESET_CHANNELS),

  onOverlaySettings: (id: OverlayId, cb: (settings: AnyOverlaySettings) => void) => {
    const channel = overlaySettingsChannel(id)
    const listener = (_e: Electron.IpcRendererEvent, settings: AnyOverlaySettings) => cb(settings)
    ipcRenderer.on(channel, listener)
    return () => ipcRenderer.removeListener(channel, listener)
  },

  // --- subscriptions (return an unsubscribe function) ---
  onTelemetry: (cb: (data: TelemetryData) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: TelemetryData) => cb(data)
    ipcRenderer.on(IPC.TELEMETRY_UPDATE, listener)
    return () => ipcRenderer.removeListener(IPC.TELEMETRY_UPDATE, listener)
  },

  onStandings: (cb: (data: StandingsData) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: StandingsData) => cb(data)
    ipcRenderer.on(IPC.STANDINGS_UPDATE, listener)
    return () => ipcRenderer.removeListener(IPC.STANDINGS_UPDATE, listener)
  },

  onRelative: (cb: (data: RelativeData) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: RelativeData) => cb(data)
    ipcRenderer.on(IPC.RELATIVE_UPDATE, listener)
    return () => ipcRenderer.removeListener(IPC.RELATIVE_UPDATE, listener)
  },

  onTrackMap: (cb: (data: TrackMapData) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: TrackMapData) => cb(data)
    ipcRenderer.on(IPC.TRACKMAP_UPDATE, listener)
    return () => ipcRenderer.removeListener(IPC.TRACKMAP_UPDATE, listener)
  },

  onTrackShape: (cb: (data: TrackShape | null) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: TrackShape | null) => cb(data)
    ipcRenderer.on(IPC.TRACK_SHAPE_UPDATE, listener)
    return () => ipcRenderer.removeListener(IPC.TRACK_SHAPE_UPDATE, listener)
  },

  onFlags: (cb: (data: FlagsData) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, data: FlagsData) => cb(data)
    ipcRenderer.on(IPC.FLAGS_UPDATE, listener)
    return () => ipcRenderer.removeListener(IPC.FLAGS_UPDATE, listener)
  },

  onConnectionStatus: (cb: (status: ConnectionStatus) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, status: ConnectionStatus) => cb(status)
    ipcRenderer.on(IPC.CONNECTION_STATUS, listener)
    return () => ipcRenderer.removeListener(IPC.CONNECTION_STATUS, listener)
  },

  onUpdateStatus: (cb: (status: UpdateStatus) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, status: UpdateStatus) => cb(status)
    ipcRenderer.on(IPC.UPDATE_STATUS, listener)
    return () => ipcRenderer.removeListener(IPC.UPDATE_STATUS, listener)
  },

  onNews: (cb: (news: NewsEntry[]) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, news: NewsEntry[]) => cb(news)
    ipcRenderer.on(IPC.NEWS, listener)
    return () => ipcRenderer.removeListener(IPC.NEWS, listener)
  },

  onConfigUpdated: (cb: (config: AppConfig) => void) => {
    const listener = (_e: Electron.IpcRendererEvent, config: AppConfig) => cb(config)
    ipcRenderer.on(IPC.CONFIG_UPDATED, listener)
    return () => ipcRenderer.removeListener(IPC.CONFIG_UPDATED, listener)
  }
}

export type OverlayApi = typeof api

// Overlay windows only show data. Extend the list if an overlay needs more.
const OVERLAY_WINDOW_API = [
  'getConfig',
  'getConnectionStatus',
  'getOverlaySettings',
  'getTrackShape',
  'setOverlayContentSize',
  'onConfigUpdated',
  'onConnectionStatus',
  'onFlags',
  'onOverlaySettings',
  'onRelative',
  'onStandings',
  'onTelemetry',
  'onTrackMap',
  'onTrackShape'
] as const satisfies readonly (keyof OverlayApi)[]

const isOverlayWindow = process.argv.includes(OVERLAY_WINDOW_ARG)

contextBridge.exposeInMainWorld(
  'overlayApi',
  isOverlayWindow ? Object.fromEntries(OVERLAY_WINDOW_API.map((key) => [key, api[key]])) : api
)
