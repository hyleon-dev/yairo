// Shared types for the TV director mode (see dev-docs/plan-tv-director.md).

import { isHexColor } from './color'
import type { NumberRange } from './types'
import { clamp, isRecord } from './utils'

export type BroadcastGraphicId =
  | 'tower'
  | 'battle'
  | 'gaps'
  | 'banner'
  | 'lowerThird'
  | 'replay'
  | 'intro'
  | 'classification'
  | 'compare'
  | 'laps'
  | 'trackmap'
  | 'sessionBar'
  | 'cameraCar'
  | 'classLeaders'
  | 'raceControl'
  | 'radio'
  | 'pitWindow'
  | 'liveLap'
  | 'onboard'
  | 'videoFeed'
  | 'stints'
  | 'positionChart'
  | 'stintPace'
  | 'conditions'
  | 'teamCar'
  | 'rivals'
  | 'restart'

export interface BroadcastGraphicInfo {
  id: BroadcastGraphicId
  name: string
  // Reference size in px. The graphic scales itself to fit any OBS source with this aspect ratio.
  width: number
  height: number
}

// Order of the director window: often switched first, mostly always on next, once per session last.
export const BROADCAST_GRAPHICS: readonly BroadcastGraphicInfo[] = [
  { id: 'battle', name: 'Battle', width: 1000, height: 200 },
  { id: 'gaps', name: 'Driver Gaps', width: 1120, height: 200 },
  { id: 'compare', name: 'Head to Head', width: 1000, height: 380 },
  // High enough for the maximum lap count.
  { id: 'laps', name: 'Lap Times', width: 1000, height: 660 },
  { id: 'lowerThird', name: 'Driver Lower Third', width: 900, height: 160 },
  // Six values in a race, long names included.
  { id: 'cameraCar', name: 'Camera Car', width: 1080, height: 160 },
  // Four classes.
  { id: 'classLeaders', name: 'Class Leaders', width: 600, height: 480 },
  { id: 'tower', name: 'Timing Tower', width: 480, height: 1080 },
  { id: 'banner', name: 'Event Banner', width: 900, height: 160 },
  { id: 'sessionBar', name: 'Session Bar', width: 1100, height: 80 },
  { id: 'raceControl', name: 'Race Control', width: 600, height: 380 },
  { id: 'trackmap', name: 'Track Map', width: 800, height: 450 },
  { id: 'radio', name: 'Radio', width: 760, height: 150 },
  { id: 'pitWindow', name: 'Pit Window', width: 800, height: 200 },
  { id: 'liveLap', name: 'Live Lap', width: 900, height: 180 },
  { id: 'onboard', name: 'Onboard', width: 640, height: 180 },
  { id: 'videoFeed', name: 'Video Feed', width: 640, height: 360 },
  { id: 'stints', name: 'Stint History', width: 1600, height: 160 },
  { id: 'positionChart', name: 'Position Chart', width: 1600, height: 600 },
  { id: 'stintPace', name: 'Stint Pace', width: 1200, height: 500 },
  { id: 'conditions', name: 'Conditions', width: 1200, height: 400 },
  { id: 'teamCar', name: 'Team Car', width: 1200, height: 220 },
  { id: 'rivals', name: 'Rivals', width: 1000, height: 320 },
  // 48 cars single file in three columns, 64 double file in two.
  { id: 'restart', name: 'Restart Order', width: 1000, height: 600 },
  { id: 'replay', name: 'Replay Badge', width: 240, height: 80 },
  { id: 'intro', name: 'Session Intro', width: 1200, height: 520 },
  { id: 'classification', name: 'Grid / Result', width: 1920, height: 1080 }
]

export function isBroadcastGraphicId(value: unknown): value is BroadcastGraphicId {
  return BROADCAST_GRAPHICS.some((graphic) => graphic.id === value)
}

export function broadcastGraphicPath(id: BroadcastGraphicId): string {
  return `/director/${id}`
}

// Zoom that fits a reference box completely into the page (the OBS source), like object-fit: contain.
// The page renders at the source size, so the graphic stays sharp at any size.
export function fitScale(viewport: { width: number; height: number }, box: { width: number; height: number }): number {
  return Math.min(viewport.width / box.width, viewport.height / box.height)
}

// Full 1920 x 1080 layouts with all graphics at fixed places. On air still per graphic.
export type BroadcastSceneId = 'race' | 'duel' | 'endurance'

export interface BroadcastSceneInfo {
  id: BroadcastSceneId
  name: string
  description: string
}

export const BROADCAST_SCENE_SIZE = { width: 1920, height: 1080 } as const

export const BROADCAST_SCENES: readonly BroadcastSceneInfo[] = [
  {
    id: 'race',
    name: 'Race Broadcast',
    description: 'Tower left, banner top, battle, gaps and lower third bottom center, map, video feed and replay badge top right.'
  },
  {
    id: 'duel',
    name: 'Battle Focus',
    description: 'For the A/B pair: big battle on top, head to head and lap times at the bottom, map with the pair.'
  },
  {
    id: 'endurance',
    name: 'Multiclass / Endurance',
    description: 'Tower, session bar, class leaders, map, race control feed and camera car card.'
  }
]

export function broadcastScenePath(id: BroadcastSceneId): string {
  return `/director/scene/${id}`
}

export interface BattlePair {
  aCarIdx: number
  bCarIdx: number
}

// Runtime state of the director mode. onAir and overlaysHidden are copies of the active preset.
export interface DirectorState {
  active: boolean
  onAir: Record<BroadcastGraphicId, boolean>
  battle: BattlePair | null
  // Trend lines of the battle and driver gaps graphics, switched in the director window.
  battleTrendVisible: boolean
  gapsTrendVisible: boolean
  // Driver for the "driver gaps" graphic (car ahead and behind in the class).
  focusCarIdx: number | null
  // Copy of settings.overlays.hidden of the active preset.
  overlaysHidden: boolean
  // Main class of the timing tower. null = strongest class.
  towerClassId: number | null
  // Event shown in the banner graphic right now.
  banner: DirectorEvent | null
  // Driver of the lower third graphic, unless it follows the camera.
  lowerThirdCarIdx: number | null
  // Favorite car: camera shortcut, events always shown, highlighted in the tower.
  favoriteCarIdx: number | null
  // Save time (ms) of the data restored for this session, for the notice in the director window.
  restoredAt: number | null
  // Instant replay that plays right now. null = live.
  replay: DirectorReplayState | null
  // Events ticked for "Play highlights".
  highlightIds: number[]
  // Car of the pit window prediction. null = the favorite car.
  pitWindowCarIdx: number | null
  // Added to the pit loss, e.g. for a stop with tyres.
  pitWindowExtraSec: number
  // Car of the live lap graphic. null = the camera car.
  liveLapCarIdx: number | null
  // Car of the stint history. null = the favorite car.
  stintsCarIdx: number | null
  // Shown in the lower third for a while after a driver change, before the picked driver.
  driverChangeCarIdx: number | null
  // Cars of the history charts picked by hand. null = automatic (frame.historyCarIdxs has the result).
  historyCarIdxs: number[] | null
  // Rivals of the favorite car, at most MAX_RIVALS.
  rivalCarIdxs: number[]
  // Stops the camera return to the favorite.
  cameraHold: boolean
  // Wall clock time (ms) of the next camera return. null = none pending.
  cameraReturnAtMs: number | null
}

export const PIT_WINDOW_EXTRA_RANGE = { min: -30, max: 60 } as const
export const PIT_LOSS_RANGE = { min: 5, max: 300 } as const
const PIT_LOSS_MAX_ENTRIES = 500

// Manual pit loss in the director preset: seconds per track id and class name of the sim.
export type PitLossConfig = Record<string, Record<string, number>>

// Own preset file, but it can be imported. Drops wrong entries, clamps the seconds.
export function sanitizePitLossConfig(value: unknown): PitLossConfig {
  if (!isRecord(value)) return {}
  const result: PitLossConfig = {}
  let count = 0
  for (const [trackId, classes] of Object.entries(value)) {
    if (!/^\d+$/.test(trackId) || !isRecord(classes)) continue
    for (const [simName, sec] of Object.entries(classes)) {
      if (simName === '' || typeof sec !== 'number' || !Number.isFinite(sec) || count >= PIT_LOSS_MAX_ENTRIES) continue
      result[trackId] ??= {}
      result[trackId][simName.slice(0, 100)] = clamp(sec, PIT_LOSS_RANGE.min, PIT_LOSS_RANGE.max)
      count++
    }
  }
  return result
}

export interface DirectorReplayState {
  eventId: number
  // Wall clock time (ms) when this event's replay ends.
  endsAtMs: number
  // Events that play after this one.
  queue: number[]
  // Car for the lower third graphic during the replay. null = normal lower third.
  lowerThirdCarIdx: number | null
}

function allOff(): Record<BroadcastGraphicId, boolean> {
  return Object.fromEntries(BROADCAST_GRAPHICS.map((graphic) => [graphic.id, false])) as Record<
    BroadcastGraphicId,
    boolean
  >
}

export function inactiveDirectorState(): DirectorState {
  return {
    active: false,
    onAir: allOff(),
    battle: null,
    battleTrendVisible: true,
    gapsTrendVisible: true,
    focusCarIdx: null,
    overlaysHidden: false,
    towerClassId: null,
    banner: null,
    lowerThirdCarIdx: null,
    favoriteCarIdx: null,
    restoredAt: null,
    replay: null,
    highlightIds: [],
    pitWindowCarIdx: null,
    pitWindowExtraSec: 0,
    liveLapCarIdx: null,
    stintsCarIdx: null,
    driverChangeCarIdx: null,
    historyCarIdxs: null,
    rivalCarIdxs: [],
    cameraHold: false,
    cameraReturnAtMs: null
  }
}

export const ALIGN_X = ['left', 'center', 'right'] as const
export const ALIGN_Y = ['top', 'middle', 'bottom'] as const
export type AlignX = (typeof ALIGN_X)[number]
export type AlignY = (typeof ALIGN_Y)[number]

// Keys of the "align" settings group, e.g. "towerX" and "towerY".
// Graphics that can show the car and helmet rendered by iRacing (car-helmet-images.md).
export const IMAGE_GRAPHICS = ['lowerThird', 'battle', 'compare', 'cameraCar', 'onboard', 'classification'] as const satisfies readonly BroadcastGraphicId[]
export type ImageGraphicId = (typeof IMAGE_GRAPHICS)[number]

export function imageKeys(id: ImageGraphicId): { car: string; helmet: string } {
  return { car: `${id}Car`, helmet: `${id}Helmet` }
}

export interface ImageChoice {
  car: boolean
  helmet: boolean
}

export function imageChoice(settings: DirectorSettings | null, id: ImageGraphicId): ImageChoice {
  const keys = imageKeys(id)
  return { car: settings?.images[keys.car] ?? true, helmet: settings?.images[keys.helmet] ?? true }
}

export function alignKeys(id: BroadcastGraphicId): { x: string; y: string } {
  return { x: `${id}X`, y: `${id}Y` }
}

export interface DirectorEnergy {
  vePct: number | null
  fuelL: number | null
  // Virtual energy in % per lap if the car has it, else liters per lap. null before the first clean lap.
  perLap: number | null
  lapsLeft: number | null
}

export const TOWER_MODES = ['interval', 'gap', 'last', 'best', 'pits', 'positions', 'tires', 'p2p', 'energy'] as const
export type TowerMode = (typeof TOWER_MODES)[number]

export function availableTowerModes(frame: DirectorFrame | null): TowerMode[] {
  const hasP2p = frame?.cars.some((car) => car.p2p) ?? false
  const hasEnergy = frame?.cars.some((car) => car.energy) ?? false
  return TOWER_MODES.filter((mode) => (mode !== 'p2p' || hasP2p) && (mode !== 'energy' || hasEnergy))
}

// mixed: main class plus the top cars of the other classes. single: only one class.
export const TOWER_CLASS_VIEWS = ['mixed', 'single'] as const
export type TowerClassView = (typeof TOWER_CLASS_VIEWS)[number]

export const DIRECTOR_EVENT_TYPES = ['fastestLap', 'overtake', 'leader', 'pit', 'incident', 'flag', 'lapsToGo', 'winner', 'retire', 'driverChange', 'pace'] as const
export type DirectorEventType = (typeof DIRECTOR_EVENT_TYPES)[number]
// Log entries also include bookmarks set by hand ("Mark"). They have no settings and no banner.
export type DirectorLogEventType = DirectorEventType | 'bookmark'

// Event types with a car. Flags concern all cars.
export const FAVORITE_EVENT_TYPES = ['fastestLap', 'overtake', 'leader', 'pit', 'incident', 'winner', 'retire', 'driverChange', 'pace'] as const
export type FavoriteEventType = (typeof FAVORITE_EVENT_TYPES)[number]

// auto: shown in the banner at once. suggest: only in the event log, with a show button.
export const EVENT_MODES = ['auto', 'suggest', 'off'] as const
export type EventMode = (typeof EVENT_MODES)[number]

// Saved in the active TV director preset. Grows with each feature, grouped like
// overlay settings ({ group: { key: value } }) so the same import check applies.
export interface DirectorSettings {
  // Normal overlay windows are hidden while the director runs.
  overlays: { hidden: boolean }
  // Graphics on air. Taken over on director start and preset switch.
  onAir: Record<BroadcastGraphicId, boolean>
  // Position of each graphic inside its OBS source, see alignKeys().
  align: Record<string, AlignX | AlignY>
  // Size calculator per graphic and scene in percent, see sourceScaleKey(). Only changes the size shown.
  sourceScale: Record<string, number>
  // Laps used for the gap trend.
  battle: { trendLaps: number }
  // Camera group set once at the director start and at each new session. Group name, empty = off.
  camera: { defaultGroupIracing: string; defaultGroupLmu: string }
  // Close battles list in the director window, see shared/battleFinder.ts.
  battleFinder: { maxGapSec: number; includeLapped: boolean; sortByGap: boolean }
  // Laps compared in the lap times graphic.
  lapTimes: { lapCount: number }
  tower: {
    mode: TowerMode
    classView: TowerClassView
    // All rows of the tower, cars of the other classes included.
    maxRows: number
    // Top cars of each other class below the main class. Only in the mixed class view.
    otherClassCars: number
    classRotation: boolean
    classRotationSec: number
    // Strength of field in the header (one class) or in each class header.
    towerSof: boolean
    // Time since the green flag below "LAP x / y". Lap races only.
    towerElapsed: boolean
    // "5 TO GO" instead of "LAP 46 / 50" from towerLapsToGoFrom laps left. Also in the session bar.
    towerLapsToGo: boolean
    towerLapsToGoFrom: number
    // New lap time slides out of the row for lapFlyoutSec.
    lapFlyout: boolean
    lapFlyoutSec: number
    // Team name instead of the driver code in team races.
    towerTeamNames: boolean
    // "REPLAY" in tower and session bar while they show a recorded moment.
    towerReplayBadge: boolean
    // Session, lap or time and flag on top. Can double the session bar.
    towerHeader: boolean
  }
  lowerThird: {
    // Shows the car on camera instead of the picked driver.
    followCamera: boolean
    // With followCamera: seconds after each camera change. 0 = stays.
    showSec: number
    // After a driver change of the favorite car, the new driver for driverChangeSec.
    showDriverChange: boolean
    driverChangeSec: number
  }
  // true per event type = events of the favorite car always go into the banner,
  // whatever the mode and filters of that type say.
  favorite: Record<FavoriteEventType, boolean> & {
    towerHighlight: boolean
    // Seconds on another car before the camera goes back to the favorite. 0 = off.
    cameraReturnSec: number
  }
  // Driver gaps use the favorite while no focus driver is set.
  gaps: { followFavorite: boolean }
  // EFF column: gap with the open pit stops counted in.
  rivals: { effectiveGap: boolean }
  // Race clock in the session bar (endurance-clock.md).
  clock: {
    // Lap, race time or "HOUR x / y" with the progress bar.
    clockRace: boolean
    clockTimeOfDay: boolean
    clockSunTimes: boolean
    // "HOUR x / y" from this race length in hours, shorter races show the time.
    clockHoursFrom: number
  }
  // Car and helmet image per graphic (iRacing), keys from imageKeys().
  images: Record<string, boolean>
  // OBS scenes switched by the director (obs-control.md). Empty scene name = off.
  obs: {
    obsReplayScene: string
    // Transition to and from the replay scene, e.g. a stinger. Empty = the current one.
    obsReplayTransition: string
    // On air while the user drives.
    obsDrivingScene: string
    // After the stint. Empty = back to the scene before the stint.
    obsAfterDrivingScene: string
    obsResultScene: string
    obsResultDelaySec: number
    obsResultMode: EventMode
    // Scenes shown as buttons, one name per line, in OBS order. Empty = all.
    obsButtonScenes: string
  }
  events: Record<DirectorEventType, EventMode> & {
    // Overtakes only for this class position and better.
    overtakeTopN: number
    // Overtakes only if the car on camera passes or is passed.
    overtakeCameraOnly: boolean
    // Seconds before the same two cars can make another overtake event. 0 = off.
    overtakeCooldownSec: number
    // "5 LAPS TO GO" at this many laps left, with lapsToGoEachLap also at each lap after.
    lapsToGoAt: number
    lapsToGoEachLap: boolean
    bannerSec: number
  }
  replay: {
    // Seconds the replay starts before the event, and how much of the race it shows.
    preRollSec: number
    replayDurationSec: number
    // Half speed. The replay then takes twice as long.
    replaySlowMotion: boolean
    // Lower third shows the event car during the replay, if it is on air.
    replayLowerThird: boolean
  }
  pitWindow: {
    // Ghost dot on the track map graphic where the car would rejoin.
    ghostOnMap: boolean
  }
  trackMap: {
    // Driving direction next to the start/finish line.
    directionArrows: boolean
  }
  onboard: {
    speedUnit: SpeedUnit
  }
  // Webcam of the driver on camera. The feeds are next to the settings in the preset (videoFeeds.ts).
  videoFeed: {
    videoFeedName: boolean
    // The page stays loaded while the graphic is off air or a replay plays.
    videoFeedKeepConnected: boolean
  }
  liveLap: {
    // Delta to the fastest lap of the class or to the car's own best lap.
    liveLapReference: LiveLapReference
    // Seconds the time of a finished lap stays.
    liveLapHoldSec: number
  }
  history: {
    // x axis of the position chart: laps of the leader or race time.
    historyAxis: HistoryAxis
  }
  // Drive time rules of the event per driver, in minutes. 0 = no rule.
  stints: {
    minDriveMin: number
    maxDriveMin: number
  }
  // Look of the OBS graphics. Independent of the Control Center accent color.
  graphics: { accentColor: string }
}

export const DEFAULT_BROADCAST_ACCENT = '#2ec4b6'

export const HISTORY_AXES = ['laps', 'time'] as const
export type HistoryAxis = (typeof HISTORY_AXES)[number]

export const SPEED_UNITS = ['kph', 'mph'] as const
export type SpeedUnit = (typeof SPEED_UNITS)[number]

export const LIVE_LAP_REFERENCES = ['class', 'own'] as const
export type LiveLapReference = (typeof LIVE_LAP_REFERENCES)[number]

export const SOURCE_SCALE_RANGE = { min: 25, max: 400, step: 5 } as const

export function sourceScaleKey(id: BroadcastGraphicId | BroadcastSceneId, kind: 'graphic' | 'scene'): string {
  return kind === 'scene' ? `scene-${id}` : id
}

const SOURCE_SCALE_KEYS = [
  ...BROADCAST_GRAPHICS.map((graphic) => sourceScaleKey(graphic.id, 'graphic')),
  ...BROADCAST_SCENES.map((scene) => sourceScaleKey(scene.id, 'scene'))
]

export const DEFAULT_DIRECTOR_SETTINGS: DirectorSettings = {
  overlays: { hidden: false },
  onAir: allOff(),
  align: Object.fromEntries(
    BROADCAST_GRAPHICS.flatMap((graphic) => [
      [alignKeys(graphic.id).x, 'center'],
      [alignKeys(graphic.id).y, 'top']
    ])
  ),
  sourceScale: Object.fromEntries(SOURCE_SCALE_KEYS.map((key) => [key, 100])),
  battle: { trendLaps: 3 },
  camera: { defaultGroupIracing: '', defaultGroupLmu: '' },
  battleFinder: { maxGapSec: 1, includeLapped: false, sortByGap: false },
  lapTimes: { lapCount: 5 },
  tower: {
    mode: 'interval',
    classView: 'mixed',
    maxRows: 22,
    otherClassCars: 3,
    classRotation: false,
    classRotationSec: 20,
    towerSof: false,
    towerElapsed: false,
    towerLapsToGo: true,
    towerLapsToGoFrom: 5,
    lapFlyout: false,
    lapFlyoutSec: 5,
    towerTeamNames: false,
    towerReplayBadge: true,
    towerHeader: true
  },
  lowerThird: { followCamera: false, showSec: 8, showDriverChange: false, driverChangeSec: 8 },
  favorite: {
    towerHighlight: true,
    fastestLap: false,
    overtake: false,
    leader: false,
    pit: false,
    incident: false,
    winner: false,
    retire: false,
    driverChange: false,
    pace: false,
    cameraReturnSec: 0
  },
  gaps: { followFavorite: true },
  rivals: { effectiveGap: false },
  clock: { clockRace: true, clockTimeOfDay: true, clockSunTimes: false, clockHoursFrom: 3 },
  images: Object.fromEntries(IMAGE_GRAPHICS.flatMap((id) => Object.values(imageKeys(id)).map((key) => [key, true]))),
  obs: {
    obsReplayScene: '',
    obsReplayTransition: '',
    obsDrivingScene: '',
    obsAfterDrivingScene: '',
    obsResultScene: '',
    obsResultDelaySec: 10,
    obsResultMode: 'suggest',
    obsButtonScenes: ''
  },
  events: {
    fastestLap: 'suggest',
    overtake: 'suggest',
    leader: 'suggest',
    pit: 'suggest',
    incident: 'suggest',
    flag: 'suggest',
    lapsToGo: 'suggest',
    winner: 'suggest',
    retire: 'suggest',
    driverChange: 'suggest',
    pace: 'suggest',
    overtakeTopN: 10,
    overtakeCameraOnly: false,
    overtakeCooldownSec: 30,
    lapsToGoAt: 5,
    lapsToGoEachLap: false,
    bannerSec: 6
  },
  replay: { preRollSec: 6, replayDurationSec: 12, replaySlowMotion: false, replayLowerThird: true },
  pitWindow: { ghostOnMap: true },
  trackMap: { directionArrows: true },
  liveLap: { liveLapReference: 'class', liveLapHoldSec: 4 },
  onboard: { speedUnit: 'kph' },
  videoFeed: { videoFeedName: false, videoFeedKeepConnected: false },
  stints: { minDriveMin: 0, maxDriveMin: 0 },
  history: { historyAxis: 'laps' },
  graphics: { accentColor: DEFAULT_BROADCAST_ACCENT }
}

// Values between 0 and the minimum are raised to the minimum, 0 = off.
export const CAMERA_RETURN_MIN_SEC = 5
export const CAMERA_RETURN_MAX_SEC = 300
export const MAX_RIVALS = 3

// Highest "laps to go" the event detector reports.
export const LAPS_TO_GO_MAX = 20

// Allowed number ranges per setting key, used by the import check and the UI.
export const DIRECTOR_SETTING_RANGES: Partial<Record<string, NumberRange>> = {
  trendLaps: { min: 1, max: 10 },
  // Upper limit = laps kept by LapHistory (sim/core/lapHistory.ts).
  lapCount: { min: 2, max: 10 },
  maxGapSec: { min: 0.2, max: 3 },
  maxRows: { min: 5, max: 26 },
  otherClassCars: { min: 0, max: 5 },
  classRotationSec: { min: 5, max: 120 },
  lapFlyoutSec: { min: 2, max: 15 },
  minDriveMin: { min: 0, max: 1440 },
  maxDriveMin: { min: 0, max: 1440 },
  overtakeTopN: { min: 1, max: 60 },
  overtakeCooldownSec: { min: 0, max: 300 },
  lapsToGoAt: { min: 2, max: LAPS_TO_GO_MAX },
  towerLapsToGoFrom: { min: 2, max: 99 },
  bannerSec: { min: 3, max: 20 },
  showSec: { min: 0, max: 60 },
  driverChangeSec: { min: 3, max: 30 },
  preRollSec: { min: 0, max: 30 },
  replayDurationSec: { min: 3, max: 60 },
  liveLapHoldSec: { min: 0, max: 10 },
  cameraReturnSec: { min: 0, max: CAMERA_RETURN_MAX_SEC },
  clockHoursFrom: { min: 1, max: 24 },
  obsResultDelaySec: { min: 0, max: 120 },
  ...Object.fromEntries(SOURCE_SCALE_KEYS.map((key) => [key, { min: SOURCE_SCALE_RANGE.min, max: SOURCE_SCALE_RANGE.max }]))
}

// Allowed values per text setting key. Text settings not listed here accept any text.
export const DIRECTOR_SETTING_OPTIONS: Partial<Record<string, readonly string[]>> = {
  mode: TOWER_MODES,
  classView: TOWER_CLASS_VIEWS,
  liveLapReference: LIVE_LAP_REFERENCES,
  speedUnit: SPEED_UNITS,
  historyAxis: HISTORY_AXES,
  obsResultMode: EVENT_MODES,
  ...Object.fromEntries(DIRECTOR_EVENT_TYPES.map((type) => [type, EVENT_MODES])),
  ...Object.fromEntries(
    BROADCAST_GRAPHICS.flatMap((graphic) => [
      [alignKeys(graphic.id).x, ALIGN_X],
      [alignKeys(graphic.id).y, ALIGN_Y]
    ])
  )
}

// Class order and own class names, saved in the preset next to the settings.
// Keyed by the class name from the sim, so it also fits later sessions.
export interface DirectorClassConfig {
  // First = top. Classes not listed follow, strongest first.
  order: string[]
  // Sim name -> shown name. Empty = sim name.
  names: Record<string, string>
}

export const CLASS_NAME_MAX_LENGTH = 24
// Limits the preset size, also for imported files.
export const CLASS_CONFIG_MAX_ENTRIES = 50

export function graphicAlign(settings: DirectorSettings | null, id: BroadcastGraphicId): { x: AlignX; y: AlignY } {
  const keys = alignKeys(id)
  return {
    x: (settings?.align[keys.x] as AlignX | undefined) ?? 'center',
    y: (settings?.align[keys.y] as AlignY | undefined) ?? 'top'
  }
}

export function isAllowedDirectorText(key: string, value: string): boolean {
  if (key === 'accentColor') return isHexColor(value)
  const options = DIRECTOR_SETTING_OPTIONS[key]
  return !options || options.includes(value)
}

// --- Live data for the director window and the graphics ----------------------

export type DirectorCarStatus = 'running' | 'pit' | 'out'

// slow: far slower than the class in this part of the track. offTrack: slow and off the track (iRacing only).
export type DirectorIncident = 'slow' | 'stopped' | 'offTrack'

export interface DirectorCar {
  carIdx: number
  driverId: number | null
  // 3-letter code like on TV, unique in the session.
  code: string
  name: string
  teamName: string
  carNumber: string
  carName: string
  classId: number
  className: string
  classColorHex: string
  manufacturerLogoKey: string | null
  flagIsoCode: string | null
  iRating: number | null
  licString: string | null
  licColorHex: string | null
  // Overall and class position. 0 = not classified yet.
  position: number
  classPosition: number
  // Class position when the race went green. null = not seen (e.g. director started later).
  startClassPosition: number | null
  lapsCompleted: number
  lapDistPct: number
  // Race: time behind the class leader / the car ahead in the class.
  // Practice/qualify: best lap difference. null = no value (leader, no time).
  gapToClassLeaderSec: number | null
  intervalSec: number | null
  // Race: change of intervalSec per lap, negative = closing in. null = car ahead changed recently.
  intervalTrendPerLapSec: number | null
  // Standing time of the last stop in the current or last pit visit. null if not timed.
  lastStallSec: number | null
  // Only in races under green. null = no incident.
  incident: DirectorIncident | null
  // Sector times from the timing loops. null before the first measured line.
  sectors: DirectorSectors | null
  // Full laps behind the class leader / the car ahead. Shown instead of the time if > 0.
  lapsDownToLeader: number
  lapsDownToAhead: number
  lastLapTime: number // s, <= 0 if none
  bestLapTime: number // s, <= 0 if none
  isClassFastestLap: boolean
  // Session average of the driver, <= 0 if none.
  avgLapTime: number
  // Laps since the last pit stop.
  stintLaps: number
  // Seconds in the running stint. null outside of a stint (pits, before the start).
  stintSec: number | null
  // Stints so far, the running one included.
  stintCount: number
  driverChanges: number
  status: DirectorCarStatus
  // Race: crossed the line after the chequered flag.
  finished: boolean
  pitStops: number
  // -1 = unknown
  tireCompound: number
  // e.g. "Medium" or "Wet". null if unknown.
  tireCompoundName: string | null
  // Push-to-pass, only in races of series that have it. remainingSec counts down while active.
  p2p: { remainingSec: number; active: boolean } | null
  // LMU. null without fuel or virtual energy data (iRacing).
  energy: DirectorEnergy | null
  // TrackShape coordinates, null if the sim has no world positions (iRacing).
  worldPos: { x: number; y: number } | null
  // URLs of the images rendered by iRacing, set in the main process. null = not (yet) there.
  carImage?: string | null
  helmetImage?: string | null
}

export interface DirectorClass {
  classId: number
  // Shown name, can be renamed in the preset.
  className: string
  // Name from the sim. Key for order and names in DirectorClassConfig.
  simName: string
  colorHex: string
  carCount: number
  strengthOfField: number | null
  // Learned time a pit stop costs (median of the last stops), null before the first stop.
  pitLossSec: number | null
  pitLossSamples: number
  // Best sector times of the class in this session, null = no time yet.
  bestSectors: (number | null)[]
  // Sum of the best sectors, null until every sector has a time.
  idealLapSec: number | null
}

export interface DirectorSession {
  // Changes when a new session starts.
  sessionNum: number
  // See SimSession.
  sessionKey: string
  eventKey: string
  timeSec: number
  type: string
  isRace: boolean
  // null = the sim does not say (LMU).
  isTeamRace: boolean | null
  // Driver change rules of the sim, null if none (iRacing only).
  driverRules: { ruleSet: string; minDrivers: number; maxDrivers: number } | null
  // -1 = unknown
  trackId: number
  trackName: string
  state: string | null
  // Lap of the overall leader. 0 before the start.
  leaderLap: number
  lapsTotal: number | null
  // Laps left for the overall leader, current lap included. Lap races while racing only.
  lapsToGo: number | null
  // Race time while racing: the clock of the sim, else since the green flag. null if not known.
  raceElapsedSec: number | null
  timeRemainSec: number | null
  // Length of a timed session, else null. LMU: race time plus time left.
  timeTotalSec: number | null
  // Game time of day at the track, seconds since midnight. null if the sim does not say.
  timeOfDaySec: number | null
  // Local sunrise and sunset at the track (iRacing only, see shared/sun.ts). null without coordinates.
  sun: DirectorSunTimes | null
  flags: number
  // For the session intro. Empty or null if the sim does not provide it.
  trackConfig: string
  trackLocation: string
  trackLengthKm: number | null
  turns: number | null
  airTemp: number
  trackTemp: number
  tempUnit: string
  weather: DirectorWeather | null
}

export interface DirectorSunTimes {
  // Seconds since midnight. null on a day without sunrise or sunset.
  sunriseSec: number | null
  sunsetSec: number | null
  polar: 'day' | 'night' | null
  // Time zone used: estimated from the longitude plus the correction.
  utcOffsetHours: number
}

export interface DirectorWeather {
  skies: 'clear' | 'partly-cloudy' | 'mostly-cloudy' | 'overcast' | null
  // 0..1
  rain: number
  windKph: number
  // 0 = unknown, 1 = dry ... 7 = extremely wet.
  trackWetness: number
  declaredWet: boolean
}

export interface DirectorCameraGroup {
  id: number
  name: string
}

export interface DirectorCamera {
  // -1 = unknown
  carIdx: number
  groupId: number
  groups: DirectorCameraGroup[]
  // Name of the active group if it is not in groups, e.g. "Scenic". null = listed or no name.
  unlistedGroupName: string | null
  // Last active group out of groups. -1 = none yet.
  lastGroupId: number
}

export interface DirectorBattle {
  aheadCarIdx: number
  behindCarIdx: number
  // Time the behind car is behind, measured. null until both crossed the same line.
  gapSec: number | null
  lapsDown: number
  // Gap change per lap over the last trend laps. Negative = the behind car closes in.
  trendPerLapSec: number | null
  // Gap at the last lap completions of the behind car, oldest first.
  history: number[]
  // Laps until the behind car catches up at the current trend. null if not closing.
  lapsToCatch: number | null
}

export interface DirectorRival {
  carIdx: number
  battle: DirectorBattle
  // Gap of the rival to the favorite, + = behind, - = ahead. null without a measured gap.
  gapSec: number | null
  // Rival stops minus favorite stops.
  stopDiff: number
  // Pit loss of the class, learned or entered. null = unknown.
  pitLossSec: number | null
  // gapSec with the open stops counted in. null without pit loss or gap.
  effectiveGapSec: number | null
}

export interface DirectorTeamDriver {
  name: string
  // Drive time in this session.
  driveSec: number
  driving: boolean
  // Seen in the car in this session. False = only entered by hand.
  seen: boolean
}

export interface DirectorTeamCar {
  carIdx: number
  // Laps until the next stop, from the length of the past stints. null without a full stint.
  pitInLaps: number | null
  drivers: DirectorTeamDriver[]
}

// Correction of the estimated time zone in hours per track id, saved in the director preset.
export type SunCorrectionConfig = Record<string, number>
export const SUN_CORRECTION_RANGE = { min: -12, max: 12 } as const
const SUN_CORRECTION_MAX_TRACKS = 500

export function sanitizeSunCorrectionConfig(value: unknown): SunCorrectionConfig {
  if (!isRecord(value)) return {}
  const result: SunCorrectionConfig = {}
  for (const [trackId, hours] of Object.entries(value)) {
    if (Object.keys(result).length >= SUN_CORRECTION_MAX_TRACKS) break
    if (!/^\d+$/.test(trackId) || typeof hours !== 'number' || !Number.isFinite(hours) || hours === 0) continue
    result[trackId] = clamp(Math.round(hours * 2) / 2, SUN_CORRECTION_RANGE.min, SUN_CORRECTION_RANGE.max)
  }
  return result
}

// Drivers entered by hand per car number, saved in the director preset.
export type TeamDriversConfig = Record<string, string[]>
export const TEAM_DRIVER_NAME_MAX_LENGTH = 60
export const TEAM_DRIVERS_MAX_PER_CAR = 10
const TEAM_DRIVERS_MAX_CARS = 200

// Own preset entry, but it can be imported. Drops wrong entries, trims and cuts the names.
export function sanitizeTeamDriversConfig(value: unknown): TeamDriversConfig {
  if (!isRecord(value)) return {}
  const result: TeamDriversConfig = {}
  for (const [carNumber, names] of Object.entries(value)) {
    if (Object.keys(result).length >= TEAM_DRIVERS_MAX_CARS) break
    if (!/^\d{1,3}$/.test(carNumber) || !Array.isArray(names)) continue
    const clean = names
      .filter((name): name is string => typeof name === 'string')
      .map((name) => name.trim().slice(0, TEAM_DRIVER_NAME_MAX_LENGTH))
      .filter((name, index, all) => name !== '' && all.findIndex((other) => sameDriverName(other, name)) === index)
      .slice(0, TEAM_DRIVERS_MAX_PER_CAR)
    if (clean.length > 0) result[carNumber] = clean
  }
  return result
}

export function sameDriverName(a: string, b: string): boolean {
  return a.trim().toLocaleLowerCase() === b.trim().toLocaleLowerCase()
}

export interface DirectorDriverGaps {
  carIdx: number
  // null for the class leader / the last car of the class.
  ahead: DirectorBattle | null
  behind: DirectorBattle | null
}

export interface DirectorFrame {
  sim: string
  session: DirectorSession
  // Strongest class first.
  classes: DirectorClass[]
  // Overall order.
  cars: DirectorCar[]
  // null if the sim has no camera data.
  camera: DirectorCamera | null
  // The user drives the own car. iRacing then only allows the driving cameras of that car.
  isDriving: boolean
  isReplay: boolean
  // Changes when the sim worker resets its trackers (new session, seek in a replay file).
  trackingEpoch: number
  // Car of the person speaking on the radio, as far as the user hears it. -1 = nobody.
  // For a team car this is the car, the speaker can also be a teammate or spotter.
  radioCarIdx: number
  // The sim's own UI is hidden (clean feed). null if the sim can't hide it.
  simUiHidden: boolean | null
  // null without a battle pair.
  battle: DirectorBattle | null
  // null without a focus driver.
  driverGaps: DirectorDriverGaps | null
  // Last laps of the battle pair, ahead car first. null without a pair.
  pairLaps: DirectorCarLaps[] | null
  // Pit stop prediction for one car. null without car or pit loss, outside of green racing.
  pitWindow: DirectorPitWindow | null
  // Running lap of one car (camera car or picked). null without timing data.
  liveLap: DirectorLiveLap | null
  // Telemetry of the camera car. null without camera car and during an online replay (values stay live).
  onboard: DirectorOnboard | null
  // Cars of the history charts, picked or automatic (race-history.md).
  historyCarIdxs: number[]
  // Favorite car against each rival. Empty without favorite or rivals.
  rivals: DirectorRival[]
  // Extra data of the favorite car. null without favorite.
  teamCar: DirectorTeamCar | null
  // Cars behind the pace car (iRacing). null while nobody is in the pace line.
  pace: DirectorPace | null
  // Which moment the frame shows (race-history.md, section 4).
  sync: DirectorSync
}

// live: the moment of the data, or the picture while watching live (about 1 s behind).
// replay: a recorded older moment. unrecorded: the picture is older than the record, the values are live.
export type DirectorSyncMode = 'live' | 'replay' | 'unrecorded'

export interface DirectorSync {
  mode: DirectorSyncMode
  // Session time of the picture, null if the sim does not say.
  pictureTimeSec: number | null
}

// One completed lap of a car in the race history (race-history.md).
export interface DirectorHistoryLap {
  lap: number
  // Session time at the line.
  timeSec: number
  classPosition: number
  // null if the sim gave no time for the lap.
  lapTimeSec: number | null
  // The car was in the pit lane during this lap (in-lap or out-lap).
  pit: boolean
  // Caution or red flag during this lap.
  yellow: boolean
  driverId: number | null
}

// Weather and flag, once per minute of the race.
export interface DirectorConditionsSample {
  timeSec: number
  airTemp: number
  trackTemp: number
  // 0 = unknown, 1 = dry ... 7 = extremely wet. 0 if the sim does not say.
  trackWetness: number
  // 0..1
  rain: number
  yellow: boolean
}

// Sent when the laps of the chosen cars or the conditions change.
export interface DirectorHistory {
  // Chosen cars in order, the first one is the car of the stint pace chart.
  carIdxs: number[]
  cars: { carIdx: number; laps: DirectorHistoryLap[] }[]
  conditions: DirectorConditionsSample[]
  tempUnit: string
  // Session time of the green flag, null if the director did not see it.
  greenTimeSec: number | null
}

export interface HistoryCarsRequest {
  // Picked by hand, null = automatic.
  carIdxs: number[] | null
  favoriteCarIdx: number | null
  battle: [number, number] | null
  // Main class of the tower, null = first class.
  classId: number | null
}

export const HISTORY_MAX_CARS = 6

// Favorite car with its rivals and the drivers entered by hand for it (team-car-rivals.md).
export interface TeamCarRequest {
  carIdx: number | null
  rivalCarIdxs: number[]
  manualDrivers: string[]
}

// Stint = time on track between two pit visits or driver changes (driver-stints.md).
export interface DirectorStint {
  driverId: number | null
  driverName: string
  startLap: number
  // null = running
  endLap: number | null
  startTimeSec: number
  endTimeSec: number | null
  startClassPosition: number | null
  endClassPosition: number | null
  laps: number
  // Without the first lap of the stint (out-lap or start).
  avgLapSec: number | null
  bestLapSec: number | null
  // Stop after this stint. null if there was none or it was not seen.
  pitLaneSec: number | null
  stallSec: number | null
  // Started before the director saw the car, so start values are not the real ones.
  incomplete: boolean
}

export interface DirectorStintDriver {
  driverId: number | null
  driverName: string
  // Finished stints only. Add the running stint from the frame time.
  driveSec: number
}

export interface DirectorCarStints {
  carIdx: number
  stints: DirectorStint[]
  // In the order they first drove the car.
  drivers: DirectorStintDriver[]
}

// Missing values are null, the graphic hides them.
export interface DirectorOnboard {
  carIdx: number
  gear: number
  rpm: number
  // Own car: shift light blink rpm. Other cars: highest rpm seen of this car model.
  rpmMax: number | null
  speedKph: number | null
  // Left positive.
  steerRad: number | null
  // 0..1
  throttlePct: number | null
  brakePct: number | null
}

// purple = best of the class, green = personal best, yellow = slower.
export type DirectorSectorColor = 'purple' | 'green' | 'yellow'

export interface DirectorSectors {
  current: (number | null)[]
  last: (number | null)[]
  best: (number | null)[]
}

export interface DirectorLiveLap {
  carIdx: number
  // Running lap time, or the time of the lap just finished while `finished`.
  lapTimeSec: number
  // To the reference lap at the last mini-sector. null without reference.
  deltaSec: number | null
  reference: 'class' | 'own'
  // Lap time of the reference. For 'class' the fastest lap measured while the director ran.
  referenceLapSec: number | null
  // Class position the lap would give, from the best laps of the class. null in races.
  projectedClassPosition: number | null
  // The lap just ended. Its time stays for a few seconds, like on TV.
  finished: boolean
  sectors: { time: number | null; color: DirectorSectorColor | null }[]
}

export interface LiveLapRequest {
  // null = camera car.
  carIdx: number | null
  reference: 'class' | 'own'
  holdSec: number
}

export interface DirectorPitWindow {
  carIdx: number
  // Pit loss used, extra time included.
  lossSec: number
  lossSource: 'learned' | 'manual'
  classPosition: number
  // Car the car would rejoin behind (ahead) and in front of (behind), gap in seconds.
  ahead: { carIdx: number; gapSec: number } | null
  behind: { carIdx: number; gapSec: number } | null
  // Where the car would be on the track after the stop. null if not known.
  ghostLapDistPct: number | null
}

// Sent to the sim worker. Manual pit loss per class name of the sim, for the current track.
export interface PitWindowRequest {
  carIdx: number | null
  manualLossBySimName: Record<string, number>
  extraSec: number
}

export interface DirectorLap {
  lap: number
  time: number
  // In-lap or out-lap.
  pit: boolean
}

export interface DirectorCarLaps {
  carIdx: number
  // Oldest first.
  laps: DirectorLap[]
}

// --- Events -----------------------------------------------------------------

// oneToGo: one lap to the restart.
export type EventFlag = 'green' | 'caution' | 'red' | 'white' | 'checkered' | 'oneToGo'

export const PACE_MARKS = ['freePass', 'waveAround', 'endOfLine'] as const
export type PaceMark = (typeof PACE_MARKS)[number]

export interface DirectorPaceCar {
  carIdx: number
  // 1 = first row. Rows without cars do not count.
  row: number
  // 0 = pole side. Always 0 in single file.
  line: number
  mark: PaceMark | null
}

export interface DirectorPace {
  // false = start of the race.
  restart: boolean
  doubleFile: boolean
  // By row, then line.
  cars: DirectorPaceCar[]
}

// Copy of the car at the time of the event. The car can leave the session later.
export interface DirectorEventCar {
  carIdx: number
  code: string
  name: string
  classPosition: number
  className: string
  classColorHex: string
  manufacturerLogoKey: string | null
}

export interface DirectorEvent {
  id: number
  type: DirectorLogEventType
  sessionTimeSec: number
  // Missing in logs saved before 19.12.2026. Saved logs belong to the current session anyway.
  sessionNum?: number
  // null for flags.
  car: DirectorEventCar | null
  // overtake: the passed car that held the new position. leader: the old leader.
  otherCar: DirectorEventCar | null
  // overtake: all passed cars, best old position first. Several when a car passes more at once.
  passedCars?: DirectorEventCar[]
  // fastestLap: lap time and gain on the old best (null for the first time).
  lapTime?: number
  improvementSec?: number | null
  // overtake/leader: class position before and after.
  fromPosition?: number
  toPosition?: number
  // pit: 'in' on arrival in the pit lane, 'out' on exit with the time in the pit lane.
  pit?: 'in' | 'out'
  pitLaneSec?: number | null
  // pit out: standing time in the stall, and a new fastest pit lane time in the class.
  stallSec?: number | null
  fastestStop?: boolean
  lapsToGo?: number
  // pit out: new tire compound name, only when it changed during the stop.
  newTireCompound?: string | null
  flag?: EventFlag
  // incident: kind of the first car, all cars at the same place, and where on the lap (0..1).
  incident?: DirectorIncident
  involvedCars?: DirectorEventCar[]
  lapDistPct?: number
  // driverChange: the driver before. The new one is car.name.
  fromDriverName?: string
  // pace: what the cars in involvedCars got.
  pace?: PaceMark
}
