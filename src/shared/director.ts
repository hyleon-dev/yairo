// Shared types for the TV director mode (see dev-docs/plan-tv-director.md).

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

export interface BroadcastGraphicInfo {
  id: BroadcastGraphicId
  name: string
  // Reference size in px. The graphic scales itself to fit any OBS source with this aspect ratio.
  width: number
  height: number
}

// Order of the director window: often switched first, mostly always on next, once per session last.
export const BROADCAST_GRAPHICS: readonly BroadcastGraphicInfo[] = [
  { id: 'battle', name: 'Battle', width: 760, height: 200 },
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
    description: 'Tower left, banner top, battle, gaps and lower third bottom center, map and replay badge top right.'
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

export function isBroadcastSceneId(value: unknown): value is BroadcastSceneId {
  return BROADCAST_SCENES.some((scene) => scene.id === value)
}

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
    favoriteCarIdx: null
  }
}

export const ALIGN_X = ['left', 'center', 'right'] as const
export const ALIGN_Y = ['top', 'middle', 'bottom'] as const
export type AlignX = (typeof ALIGN_X)[number]
export type AlignY = (typeof ALIGN_Y)[number]

// Keys of the "align" settings group, e.g. "towerX" and "towerY".
export function alignKeys(id: BroadcastGraphicId): { x: string; y: string } {
  return { x: `${id}X`, y: `${id}Y` }
}

export const TOWER_MODES = ['interval', 'gap', 'last', 'best', 'pits', 'positions'] as const
export type TowerMode = (typeof TOWER_MODES)[number]

// mixed: main class plus the top cars of the other classes. single: only one class.
export const TOWER_CLASS_VIEWS = ['mixed', 'single'] as const
export type TowerClassView = (typeof TOWER_CLASS_VIEWS)[number]

export const DIRECTOR_EVENT_TYPES = ['fastestLap', 'overtake', 'leader', 'pit', 'flag', 'winner', 'retire'] as const
export type DirectorEventType = (typeof DIRECTOR_EVENT_TYPES)[number]

// Event types with a car. Flags concern all cars.
export const FAVORITE_EVENT_TYPES = ['fastestLap', 'overtake', 'leader', 'pit', 'winner', 'retire'] as const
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
  }
  lowerThird: {
    // Shows the car on camera instead of the picked driver.
    followCamera: boolean
    // With followCamera: seconds after each camera change. 0 = stays.
    showSec: number
  }
  // true per event type = events of the favorite car always go into the banner,
  // whatever the mode and filters of that type say.
  favorite: Record<FavoriteEventType, boolean> & {
    towerHighlight: boolean
  }
  events: Record<DirectorEventType, EventMode> & {
    // Overtakes only for this class position and better.
    overtakeTopN: number
    // Overtakes only if the car on camera passes or is passed.
    overtakeCameraOnly: boolean
    // Seconds before the same two cars can make another overtake event. 0 = off.
    overtakeCooldownSec: number
    bannerSec: number
  }
}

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
  lapTimes: { lapCount: 5 },
  tower: { mode: 'interval', classView: 'mixed', maxRows: 22, otherClassCars: 3, classRotation: false, classRotationSec: 20 },
  lowerThird: { followCamera: false, showSec: 8 },
  favorite: {
    towerHighlight: true,
    fastestLap: false,
    overtake: false,
    leader: false,
    pit: false,
    winner: false,
    retire: false
  },
  events: {
    fastestLap: 'suggest',
    overtake: 'suggest',
    leader: 'suggest',
    pit: 'suggest',
    flag: 'suggest',
    winner: 'suggest',
    retire: 'suggest',
    overtakeTopN: 10,
    overtakeCameraOnly: false,
    overtakeCooldownSec: 30,
    bannerSec: 6
  }
}

// Allowed number ranges per setting key, used by the import check and the UI.
export const DIRECTOR_SETTING_RANGES: Partial<Record<string, { min: number; max: number }>> = {
  trendLaps: { min: 1, max: 10 },
  // Upper limit = laps kept by LapHistory (sim/core/lapHistory.ts).
  lapCount: { min: 2, max: 10 },
  maxRows: { min: 5, max: 26 },
  otherClassCars: { min: 0, max: 5 },
  classRotationSec: { min: 5, max: 120 },
  overtakeTopN: { min: 1, max: 60 },
  overtakeCooldownSec: { min: 0, max: 300 },
  bannerSec: { min: 3, max: 20 },
  showSec: { min: 0, max: 60 },
  ...Object.fromEntries(SOURCE_SCALE_KEYS.map((key) => [key, { min: SOURCE_SCALE_RANGE.min, max: SOURCE_SCALE_RANGE.max }]))
}

// Allowed values per text setting key. Text settings not listed here accept any text.
export const DIRECTOR_SETTING_OPTIONS: Partial<Record<string, readonly string[]>> = {
  mode: TOWER_MODES,
  classView: TOWER_CLASS_VIEWS,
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

export function emptyClassConfig(): DirectorClassConfig {
  return { order: [], names: {} }
}

export function graphicAlign(settings: DirectorSettings | null, id: BroadcastGraphicId): { x: AlignX; y: AlignY } {
  const keys = alignKeys(id)
  return {
    x: (settings?.align[keys.x] as AlignX | undefined) ?? 'center',
    y: (settings?.align[keys.y] as AlignY | undefined) ?? 'top'
  }
}

export function isAllowedDirectorText(key: string, value: string): boolean {
  const options = DIRECTOR_SETTING_OPTIONS[key]
  return !options || options.includes(value)
}

// --- Live data for the director window and the graphics ----------------------

export type DirectorCarStatus = 'running' | 'pit' | 'out'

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
  status: DirectorCarStatus
  pitStops: number
  // -1 = unknown
  tireCompound: number
  // TrackShape coordinates, null if the sim has no world positions (iRacing).
  worldPos: { x: number; y: number } | null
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
}

export interface DirectorSession {
  // Changes when a new session starts.
  sessionNum: number
  timeSec: number
  type: string
  isRace: boolean
  // -1 = unknown
  trackId: number
  trackName: string
  state: string | null
  // Lap of the overall leader. 0 before the start.
  leaderLap: number
  lapsTotal: number | null
  timeRemainSec: number | null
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
  // Car of the person speaking on the radio, as far as the user hears it. -1 = nobody.
  // For a team car this is the car, the speaker can also be a teammate or spotter.
  radioCarIdx: number
  // null without a battle pair.
  battle: DirectorBattle | null
  // null without a focus driver.
  driverGaps: DirectorDriverGaps | null
  // Last laps of the battle pair, ahead car first. null without a pair.
  pairLaps: DirectorCarLaps[] | null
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

export type EventFlag = 'green' | 'caution' | 'red' | 'white' | 'checkered'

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
  type: DirectorEventType
  sessionTimeSec: number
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
  flag?: EventFlag
}
