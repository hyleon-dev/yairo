import type { CameraTarget, DamageData, SimulatorId, TiresData, TrackLimits, TrackShape, TrackSurfaceStatus } from '../../shared/types'

// Simulator-independent view of one tick. Each SimSource maps its own SDK onto this,
// and all overlay payloads are built from it (see sim/core).

export interface SimSession {
  // Changes when a new session starts. Used to reset per-session tracking.
  sessionNum: number
  // Names the session for saved director data. In LMU a new event with the same settings gets the same key.
  sessionKey: string
  // Same for practice, qualifying and race of one event.
  eventKey: string
  sessionType: string // e.g. "Race", "Practice", "Qualify"
  trackId: number // -1 if unknown
  trackName: string
  trackLengthM: number // 0 if unknown
  sessionTimeSec: number
  timeRemainSec: number | null
  // Length of a timed session. null = no time limit. Undefined if the sim does not say.
  timeTotalSec?: number | null
  // Game time of day at the track, seconds since midnight.
  timeOfDaySec?: number
  // iRacing irsdk_PaceMode: 0/1 single/double file start, 2/3 single/double file restart, 4 not pacing.
  paceMode?: number
  // For sunrise and sunset. Undefined if the sim does not say.
  trackCoords?: { latDeg: number; lonDeg: number }
  // Day of the event, "YYYY-MM-DD".
  eventDate?: string
  lapsRemain: number | null
  // null = no lap limit. Undefined if the sim does not provide it.
  lapsTotal?: number | null
  state?: SimSessionState
  airTemp: number
  airTempUnit: string
  trackTemp: number
  trackTempUnit: string
  grip: string
  flags: number // FLAG_BITS bitmask
  // Undefined if the sim does not provide it.
  trackInfo?: SimTrackInfo
  weather?: SimWeather
  // Own car/team, regardless of camera focus. -1 = not available.
  currentDriverIncidentCount: number
  teamIncidentCount: number
  incidentLimit: string
  // Overall P1, -1 if unknown.
  leaderCarIdx: number
  // Sector start points as lap fractions, ascending, first is 0. Undefined: thirds of the lap.
  sectorStartPcts?: number[]
  // Undefined if the sim does not say.
  isTeamRace?: boolean
  // iRacing: driver change rules of the event, e.g. "DriveFairShare_AllMustDrive". Undefined without rules.
  driverRules?: { ruleSet: string; minDrivers: number; maxDrivers: number }
}

export type SimSessionState = 'get-in-car' | 'warmup' | 'parade' | 'racing' | 'checkered' | 'cooldown'

// Official session classification. Stays for a driver even after they left the server.
export interface SimOfficialResult {
  position: number
  lapsCompleted: number
  bestLapTime: number
  lastLapTime: number
  // Deficit to the overall leader in s. Only set in races.
  gapToLeaderSec?: number
}

// Values from DriverInfo for the image render of the local iRacing service.
export interface CarAppearance {
  userId: number
  teamId: number
  carPath: string
  carDesign: string
  numberDesign: string
  helmetDesign: string
  number: number
  sponsors: [number, number]
}

export interface SimCar {
  carIdx: number
  // In the live roster (connected, not a spectator or pace car). False for cars only
  // known from `official`.
  isLive: boolean
  surface: TrackSurfaceStatus | null // null = not in world
  driverId: number | undefined
  driverName: string
  teamName: string
  carNumber: string
  carId: number
  carName: string
  classId: number
  className: string
  classColorHex: string
  classEstLapTime: number // s, -1 if unknown
  // null if the sim has no driver ratings.
  iRating: number | null
  licString: string | null
  licColorHex: string | null
  flagIsoCode: string | null
  incidentCount: number // -1 = not available
  position: number // live overall position, 0 = not classified
  lap: number
  lapsCompleted: number
  lapDistPct: number
  // Laps plus lap fraction without a jump at the line, negative before the start. Undefined if the sim has none.
  raceProgress?: number
  // Overall grid place, 1-based. Undefined if unknown.
  gridPosition?: number
  // Between the pit lane cones. Undefined if the sim has no such value.
  onPitRoad?: boolean
  // Index into the car's tire compounds, -1 = unknown.
  tireCompound?: number
  // Undefined if unknown.
  tireCompoundName?: string
  // Push-to-pass (iRacing). count = seconds left in a race, usage count in other sessions. -1 = unknown.
  p2p?: { count: number; active: boolean }
  // Look of car and helmet for rendered images (iRacing).
  appearance?: CarAppearance
  // Place behind the pace car (iRacing). row/line -1 = not in the pace line. flags: irsdk_PaceFlags.
  pace?: { row: number; line: number; flags: number }
  gapToLeaderSec: number
  bestLapTime: number // s, <= 0 if none
  lastLapTime: number // s, <= 0 if none
  currentLapTime: number // s, -1 if unknown
  rpm: number
  gear: number
  // Undefined if the sim has no per-car speed. Then it is estimated from lapDistPct.
  speedKph?: number
  // Steering angle, left positive. Undefined if the sim has none.
  steerRad?: number
  // TrackShape coordinates. Undefined if the sim has no world positions.
  worldPos?: { x: number; y: number }
  // Undefined if the sim has inputs and fuel only for the own car (iRacing).
  inputs?: { throttlePct: number; brakePct: number; clutchPct: number }
  shiftLights?: SimShiftLights
  fuel?: { fuelLevelL: number; virtualEnergyPct: number | null }
  tires?: TiresData
  // Undefined if the sim doesn't provide them.
  pitStops?: number
  penalties?: number
  // Took the chequered flag. Undefined if the sim does not say (iRacing).
  finished?: boolean
  official?: SimOfficialResult
}

export interface SimShiftLights {
  rpmSLFirst: number
  rpmSLShift: number
  rpmSLLast: number
  rpmSLBlink: number
}

// Own car while actively driving it.
export interface SimPlayerCar {
  speedKph: number
  rpm: number
  rpmIdle: number
  rpmSLFirst: number
  rpmSLShift: number
  rpmSLLast: number
  rpmSLBlink: number
  gear: number
  throttlePct: number
  brakePct: number
  clutchPct: number // 1 = fully pressed
  fuelLevelL: number
  fuelLevelPct: number // 0..1
  fuelCapacityL: number // 0 if unknown
  nextPitFill: number | null // liters, or % VE if virtualEnergyPct is set
  pitStopTimeSec?: number | null
  virtualEnergyPct: number | null // 0..100, null if the car has no virtual energy
  lap: number
  lapDistPct: number
  lapCurrentTime: number
  lapLastTime: number
  lapBestTime: number
  lapDeltaToBest: number
  lapDeltaToBestValid: boolean
  isOnPitRoad: boolean
  pitLimiterActive: boolean
  incidentCount: number
  tires: TiresData
  damage?: DamageData
  trackLimits?: TrackLimits
}

export interface SimTrackInfo {
  configName: string
  city: string
  country: string
  turns: number | null
}

export type SimSkies = 'clear' | 'partly-cloudy' | 'mostly-cloudy' | 'overcast'

export interface SimWeather {
  skies: SimSkies | null
  // At the start/finish line, 0..1.
  rain: number
  windKph: number
  // irsdk_TrackWetness: 0 = unknown, 1 = dry ... 7 = extremely wet.
  trackWetness: number
  declaredWet: boolean
}

export interface SimSnapshot {
  sim: SimulatorId
  session: SimSession
  ownCarIdx: number // -1 if none
  // Own car while driving, else the car the camera follows.
  focusCarIdx: number
  // Undefined if the sim has no camera data.
  camera?: SimCamera
  isDriving: boolean
  // The car setup may be on the user's screen.
  isSetupVisible: boolean
  // A replay plays instead of the live session. Undefined if the sim does not provide it.
  isReplay?: boolean
  // A replay file plays (iRacing offline replay). Session time and all values follow the replay there.
  isReplayFile?: boolean
  // Session time of the picture the sim shows, if it differs from sessionTimeSec. null = another session.
  pictureTimeSec?: number | null
  // Even clock for the car positions. Only set if sessionTimeSec is uneven (iRacing replay file).
  positionTimeSec?: number
  // Car of the person speaking on the radio, only what the user can hear. -1 = nobody.
  // Undefined if the sim does not provide it.
  radioCarIdx?: number
  // The sim's own UI is hidden (clean feed). Undefined if the sim can't hide it.
  simUiHidden?: boolean
  player: SimPlayerCar | null // null while not driving
  cars: SimCar[]
  // Same object until the layout changes. Undefined if the sim has no track outline.
  trackShape?: TrackShape | null
}

export interface SimCameraGroup {
  id: number
  name: string
}

export interface SimCamera {
  // Car the camera shows, also while driving. -1 = unknown.
  carIdx: number
  groupId: number
  // Only groups that follow a car.
  groups: SimCameraGroup[]
  // Name of the active group if it is not in groups.
  unlistedGroupName?: string
}

// Replay remote control. timeSec is the session time of the target moment.
export type SimReplayCommand =
  | { action: 'seek'; sessionNum: number; timeSec: number }
  | { action: 'speed'; speed: number; slowMotion: boolean }
  | { action: 'live' }

export interface SimSource {
  readonly name: SimulatorId
  // Sim runs but provides no data (e.g. LMU without "Enable Plugins").
  readonly needsSetup?: boolean
  // (Re)tries to attach to the sim. Called periodically while disconnected.
  attach(): void
  // Blocks until a new frame is available. False on timeout or when not connected.
  waitForFrame(timeoutMs: number): boolean
  read(): SimSnapshot | null
  // Releases native handles. Called between frames, never during a blocking wait.
  close(): void
  // Points the sim camera at a car. groupId null = keep the current camera group.
  focusCamera?(carIdx: number, groupId: number | null): void
  // Special camera of the sim, see SIM_FEATURES.cameraTargets.
  focusCameraTarget?(target: CameraTarget, groupId: number | null): void
  setSimUiHidden?(hidden: boolean): void
  replay?(command: SimReplayCommand): void
}
