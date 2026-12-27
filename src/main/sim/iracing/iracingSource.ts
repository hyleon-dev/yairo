import { FakeIRacingSDK } from './irsdkFake'
import { IrsdkClient } from './irsdkClient'
import type {
  CameraInfo,
  SplitTimeInfo,
  Driver,
  DriverInfo,
  SessionInfo,
  SessionList,
  SessionResultsPosition,
  TelemetryVarList,
  WeekendInfo
} from './irsdkTypes'
import { flairNameToIsoCode } from '../../nationFlags'
import {
  FLAG_BITS,
  type CameraTarget,
  type TireWheelData,
  type TiresData,
  type TrackSurfaceStatus
} from '../../../shared/types'
import { CAMERA_STATE_UI_HIDDEN } from './irsdkBroadcast'
import { parseDegrees, parseEventDate, timeLimitSec } from '../core/raceClock'
import type {
  CarAppearance,
  SimCamera,
  SimCameraGroup,
  SimCar,
  SimPlayerCar,
  SimSession,
  SimSessionState,
  SimSkies,
  SimReplayCommand,
  SimSnapshot,
  SimSource,
  SimWeather
} from '../snapshot'

const appearances = new WeakMap<Driver, CarAppearance | undefined>()

// Cached per DriverInfo object, which only changes with a session update.
function carAppearance(driver: Driver): CarAppearance | undefined {
  if (appearances.has(driver)) return appearances.get(driver)
  const appearance = driver.CarPath
    ? {
        userId: driver.UserID,
        teamId: driver.TeamID ?? 0,
        carPath: String(driver.CarPath),
        carDesign: String(driver.CarDesignStr ?? ''),
        numberDesign: String(driver.CarNumberDesignStr ?? ''),
        helmetDesign: String(driver.HelmetDesignStr ?? ''),
        number: driver.CarNumberRaw ?? 0,
        sponsors: [driver.CarSponsor_1 ?? 0, driver.CarSponsor_2 ?? 0] as [number, number]
      }
    : undefined
  appearances.set(driver, appearance)
  return appearance
}

export interface IrsdkLike {
  startSDK(): boolean
  stopSDK?(): void
  waitForData(timeoutMs?: number): boolean
  getTelemetry(): TelemetryVarList
  getDriverInfo(): DriverInfo | null
  getWeekendInfo(): WeekendInfo | null
  getSessionInfo(): SessionList | null
  getCameraInfo?(): CameraInfo | null
  getSplitTimeInfo?(): SplitTimeInfo | null
  switchCamera?(carNumber: string, groupNum: number): void
  switchCameraTarget?(target: CameraTarget, groupNum: number): void
  setCameraState?(state: number): void
  replay?(command: SimReplayCommand): void
}

export function createIrsdk(): IrsdkLike {
  if (process.env.IRSDK_MOCK === '1') {
    console.log('[iracing] IRSDK_MOCK=1 - using FakeIRacingSDK instead of the real iRacing connection')
    return new FakeIRacingSDK()
  }
  return new IrsdkClient()
}

export class IracingSource implements SimSource {
  readonly name = 'iracing'

  constructor(private readonly sdk: IrsdkLike = createIrsdk()) {
    sdk.startSDK()
  }

  attach(): void {
    this.sdk.startSDK()
  }

  waitForFrame(timeoutMs: number): boolean {
    return this.sdk.waitForData(timeoutMs)
  }

  close(): void {
    this.sdk.stopSDK?.()
  }

  focusCamera(carIdx: number, groupId: number | null): void {
    const driver = this.sdk.getDriverInfo()?.Drivers?.find((d) => d.CarIdx === carIdx)
    if (!driver) return
    const group = groupId ?? this.sdk.getTelemetry().CamGroupNumber?.value?.[0] ?? 0
    this.sdk.switchCamera?.(String(driver.CarNumber), group)
  }

  focusCameraTarget(target: CameraTarget, groupId: number | null): void {
    this.sdk.switchCameraTarget?.(target, groupId ?? this.sdk.getTelemetry().CamGroupNumber?.value?.[0] ?? 0)
  }

  setSimUiHidden(hidden: boolean): void {
    const state = this.sdk.getTelemetry().CamCameraState?.value?.[0]
    if (state === undefined) return
    this.sdk.setCameraState?.(hidden ? state | CAMERA_STATE_UI_HIDDEN : state & ~CAMERA_STATE_UI_HIDDEN)
  }

  replay(command: SimReplayCommand): void {
    this.sdk.replay?.(command)
  }

  read(): SimSnapshot | null {
    const raw = this.sdk.getTelemetry()
    if (!raw) return null

    const driverInfo = this.sdk.getDriverInfo()
    const weekendInfo = this.sdk.getWeekendInfo()
    const sessionInfo = this.sdk.getSessionInfo()

    const ownCarIdx = raw.PlayerCarIdx?.value?.[0] ?? -1
    const isDriving = raw.IsOnTrack?.value?.[0] ?? false
    const isReplayFile = weekendInfo?.SimMode === 'replay'

    return {
      sim: 'iracing',
      session: { ...buildSession(raw, driverInfo, weekendInfo, sessionInfo), sectorStartPcts: sectorStarts(this.sdk.getSplitTimeInfo?.() ?? null), isTeamRace: weekendInfo ? weekendInfo.TeamRacing === 1 : undefined, driverRules: driverRules(weekendInfo) },
      ownCarIdx,
      focusCarIdx: resolveFocusCarIdx(raw, ownCarIdx),
      camera: buildCamera(raw, this.sdk.getCameraInfo?.() ?? null),
      isDriving,
      isSetupVisible: raw.IsGarageVisible?.value?.[0] ?? false,
      isReplay: isReplay(raw),
      isReplayFile,
      pictureTimeSec: pictureTime(raw, isReplayFile),
      positionTimeSec: isReplayFile ? replayFrameTime(raw) : undefined,
      radioCarIdx: raw.RadioTransmitCarIdx?.value?.[0] ?? -1,
      simUiHidden: simUiHidden(raw),
      player: isDriving ? buildPlayerCar(raw, driverInfo) : null,
      cars: buildCars(raw, driverInfo, sessionInfo, ownCarIdx)
    }
  }
}

// When not actively driving our own car, Standings and Relative should focus
// on the car the camera is following (CamCarIdx).
// While driving, focus always stays on our own car.
function resolveFocusCarIdx(raw: TelemetryVarList, rawPlayerCarIdx: number): number {
  const isDriving = raw.IsOnTrack?.value?.[0] ?? false
  if (isDriving) return rawPlayerCarIdx

  const camCarIdx = raw.CamCarIdx?.value?.[0] ?? -1
  return camCarIdx >= 0 ? camCarIdx : rawPlayerCarIdx
}

function currentSession(raw: TelemetryVarList, sessionInfo: SessionList | null): SessionInfo | undefined {
  const currentSessionNum = raw.SessionNum?.value?.[0] ?? 0
  return sessionInfo?.Sessions?.find((s) => s.SessionNum === currentSessionNum)
}

// Sector start points as lap fractions, first is 0. Undefined if iRacing sends none.
export function sectorStarts(info: SplitTimeInfo | null): number[] | undefined {
  const starts = (info?.Sectors ?? [])
    .map((sector) => Number(sector.SectorStartPct))
    .filter((pct) => Number.isFinite(pct) && pct >= 0 && pct < 1)
    .sort((a, b) => a - b)
  if (starts.length < 2) return undefined
  return starts[0] === 0 ? starts : [0, ...starts]
}

function buildSession(
  raw: TelemetryVarList,
  driverInfo: DriverInfo | null,
  weekendInfo: WeekendInfo | null,
  sessionInfo: SessionList | null
): SimSession {
  const sessionNum = raw.SessionNum?.value?.[0] ?? 0
  // Despite the declared string type, the YAML parser underneath can hand back
  // a plain number here (e.g. a bare 17 instead of "17x").
  // This broke fmtLimit()'s string methods in IncidentsOverlay.tsx. Coerced
  // explicitly here rather than trusting the SDK type.
  const rawIncidentLimit = weekendInfo?.WeekendOptions?.IncidentLimit

  return {
    sessionNum,
    sessionKey: `${eventKey(weekendInfo)}|${sessionNum}`,
    eventKey: eventKey(weekendInfo),
    sessionType: currentSession(raw, sessionInfo)?.SessionType ?? '',
    trackId: weekendInfo?.TrackID ?? -1,
    trackName: weekendInfo?.TrackDisplayName ?? '',
    trackLengthM: trackLengthMeters(weekendInfo),
    sessionTimeSec: raw.SessionTime?.value?.[0] ?? 0,
    timeRemainSec: raw.SessionTimeRemain?.value?.[0] ?? null,
    timeTotalSec: timeLimitSec(raw.SessionTimeTotal?.value?.[0]),
    timeOfDaySec: raw.SessionTimeOfDay?.value?.[0],
    paceMode: raw.PaceMode?.value?.[0],
    trackCoords: trackCoords(weekendInfo),
    eventDate: parseEventDate(weekendInfo?.WeekendOptions?.Date),
    lapsRemain: raw.SessionLapsRemainEx?.value?.[0] ?? null,
    lapsTotal: lapsTotal(raw.SessionLapsTotal?.value?.[0]),
    state: sessionState(raw.SessionState?.value?.[0]),
    airTemp: raw.AirTemp?.value?.[0] ?? 0,
    airTempUnit: raw.AirTemp?.unit ?? '',
    trackTemp: raw.TrackTempCrew?.value?.[0] ?? 0,
    trackTempUnit: raw.TrackTempCrew?.unit ?? '',
    grip: resolveGripState(sessionInfo?.Sessions, sessionNum),
    flags: raw.SessionFlags?.value?.[0] ?? 0,
    trackInfo: {
      configName: weekendInfo?.TrackConfigName ?? '',
      city: weekendInfo?.TrackCity ?? '',
      country: weekendInfo?.TrackCountry ?? '',
      turns: typeof weekendInfo?.TrackNumTurns === 'number' ? weekendInfo.TrackNumTurns : null
    },
    weather: buildWeather(raw),
    currentDriverIncidentCount: raw.PlayerCarDriverIncidentCount?.value?.[0] ?? -1,
    teamIncidentCount: raw.PlayerCarTeamIncidentCount?.value?.[0] ?? -1,
    incidentLimit: rawIncidentLimit != null ? String(rawIncidentLimit) : '',
    leaderCarIdx: raw.CarIdxPosition?.value?.findIndex((p) => p === 1) ?? -1
  }
}

function trackCoords(info: WeekendInfo | null): { latDeg: number; lonDeg: number } | undefined {
  const latDeg = parseDegrees(info?.TrackLatitude)
  const lonDeg = parseDegrees(info?.TrackLongitude)
  return latDeg === null || lonDeg === null ? undefined : { latDeg, lonDeg }
}

function simUiHidden(raw: TelemetryVarList): boolean | undefined {
  const state = raw.CamCameraState?.value?.[0]
  return state === undefined ? undefined : (state & CAMERA_STATE_UI_HIDDEN) !== 0
}

function eventKey(weekendInfo: WeekendInfo | null): string {
  const subSessionId = weekendInfo?.SubSessionID ?? 0
  if (subSessionId > 0) return String(subSessionId)
  return `offline|${weekendInfo?.TrackID ?? -1}|${weekendInfo?.TrackConfigName ?? ''}`
}

// irsdk_EngineWarnings bit for "pit speed limiter engaged"
const ENGINE_WARNING_PIT_SPEED_LIMITER = 16

function buildPlayerCar(raw: TelemetryVarList, driver: DriverInfo | null): SimPlayerCar {
  const engineWarnings = raw.EngineWarnings?.value?.[0] ?? 0

  // DriverCarMaxFuelPct despite its "%" unit label is a 0..1 fraction (like
  // FuelLevelPct, see irsdkFake.ts). 0 means the event doesn't restrict fuel
  // load below the car's physical tank size.
  const tankMaxL = driver?.DriverCarFuelMaxLtr ?? 0
  const maxFuelPct = driver?.DriverCarMaxFuelPct ?? 0

  return {
    speedKph: (raw.Speed?.value?.[0] ?? 0) * 3.6, // irsdk gives m/s
    rpm: raw.RPM?.value?.[0] ?? 0,
    rpmIdle: driver?.DriverCarIdleRPM ?? -1,
    rpmSLFirst: driver?.DriverCarSLFirstRPM ?? -1,
    rpmSLShift: driver?.DriverCarSLShiftRPM ?? -1,
    rpmSLLast: driver?.DriverCarSLLastRPM ?? -1,
    rpmSLBlink: driver?.DriverCarSLBlinkRPM ?? -1,
    gear: raw.Gear?.value?.[0] ?? 0,
    throttlePct: raw.Throttle?.value?.[0] ?? 0,
    brakePct: raw.Brake?.value?.[0] ?? 0,
    // SDK gives Clutch as "how engaged" (0=disengaged/pressed, 1=fully engaged/released)
    // here inverted to match the throttlePct/brakePct convention.
    clutchPct: 1 - (raw.Clutch?.value?.[0] ?? 1),
    fuelLevelL: raw.FuelLevel?.value?.[0] ?? 0,
    fuelLevelPct: raw.FuelLevelPct?.value?.[0] ?? 1,
    fuelCapacityL: maxFuelPct > 0 ? tankMaxL * maxFuelPct : tankMaxL,
    // Own car only. Straight passthrough of iRacing's own pit service menu value.
    // Live-tracks "Auto Fill" if the driver enabled it there. Otherwise
    // whatever amount is currently dialed in manually.
    nextPitFill: raw.PitSvFuel?.value?.[0] ?? null,
    virtualEnergyPct: null,
    lap: raw.Lap?.value?.[0] ?? 0,
    lapDistPct: raw.LapDistPct?.value?.[0] ?? 0,
    lapCurrentTime: raw.LapCurrentLapTime?.value?.[0] ?? -1,
    lapLastTime: raw.LapLastLapTime?.value?.[0] ?? -1,
    lapBestTime: raw.LapBestLapTime?.value?.[0] ?? -1,
    // Not LapDeltaToBestLap. Live, its reference did not follow a new best lap in the session.
    lapDeltaToBest: raw.LapDeltaToSessionBestLap?.value?.[0] ?? 0,
    lapDeltaToBestValid: raw.LapDeltaToSessionBestLap_OK?.value?.[0] ?? false,
    isOnPitRoad: raw.OnPitRoad?.value?.[0] ?? false,
    pitLimiterActive: (engineWarnings & ENGINE_WARNING_PIT_SPEED_LIMITER) !== 0,
    incidentCount: raw.PlayerCarMyIncidentCount?.value?.[0] ?? 0,
    tires: buildTires(raw)
  }
}

function buildCars(
  raw: TelemetryVarList,
  driverInfo: DriverInfo | null,
  sessionInfo: SessionList | null,
  ownCarIdx: number
): SimCar[] {
  const positions = raw.CarIdxPosition?.value ?? []
  const laps = raw.CarIdxLap?.value ?? []
  const lapsCompleted = raw.CarIdxLapCompleted?.value ?? []
  const lapDistPct = raw.CarIdxLapDistPct?.value ?? []
  const trackSurface = raw.CarIdxTrackSurface?.value ?? []
  const onPitRoad = raw.CarIdxOnPitRoad?.value ?? []
  const tireCompounds = raw.CarIdxTireCompound?.value ?? []
  const p2pCounts = raw.CarIdxP2P_Count?.value ?? []
  const p2pActive = raw.CarIdxP2P_Status?.value ?? []
  const paceRows = raw.CarIdxPaceRow?.value ?? []
  const paceLines = raw.CarIdxPaceLine?.value ?? []
  const paceFlags = raw.CarIdxPaceFlags?.value ?? []
  const tireNames = new Map((driverInfo?.DriverTires ?? []).map((tire) => [tire.TireIndex, tire.TireCompoundType]))
  // TODO SDK doc only says "race time behind leader". Not verified whether
  //  this is scoped to the car's own class or the overall race leader in a
  //  multiclass session.
  const gapToLeader = raw.CarIdxF2Time?.value ?? []
  const bestLapTimes = raw.CarIdxBestLapTime?.value ?? []
  const lastLapTimes = raw.CarIdxLastLapTime?.value ?? []
  const estTimes = raw.CarIdxEstTime?.value ?? []
  const rpms = raw.CarIdxRPM?.value ?? []
  const gears = raw.CarIdxGear?.value ?? []
  const steers = raw.CarIdxSteer?.value ?? []
  // Black flag = drive-through penalty. Unverified whether iRacing fills this for other cars.
  const sessionFlags = raw.CarIdxSessionFlags?.value ?? []
  const playerCarPosition = raw.PlayerCarPosition?.value?.[0] ?? 0

  // Official session results stays for a driver once they've
  // set a valid time, even after they've left the server
  const session = currentSession(raw, sessionInfo)
  const isRace = (session?.SessionType ?? '').toLowerCase().includes('race')
  // After the chequered flag only the official results count. PlayerCarPosition
  // can show a registered car that never started as P1.
  const state = sessionState(raw.SessionState?.value?.[0])
  const raceOver = isRace && (state === 'checkered' || state === 'cooldown')
  const resultsByCarIdx = new Map<number, SessionResultsPosition>(
    (session?.ResultsPositions ?? []).map((r) => [r.CarIdx, r])
  )

  const driverByCarIdx = new Map((driverInfo?.Drivers ?? []).map((d) => [d.CarIdx, d]))

  // Roster = all currently connected drivers (excluding spectators/pace car),
  // UNION all CarIdx from the session results.
  // This adds back drivers missing from the live roster (e.g. IsSpectator),
  // with less data available for them.
  const liveCarIdxs = new Set<number>()
  for (const driver of driverInfo?.Drivers ?? []) {
    if (!driver.IsSpectator && !driver.CarIsPaceCar) liveCarIdxs.add(driver.CarIdx)
  }
  const carIdxs = new Set(liveCarIdxs)
  for (const carIdx of resultsByCarIdx.keys()) carIdxs.add(carIdx)

  return Array.from(carIdxs).map((carIdx) => {
    const driver = driverByCarIdx.get(carIdx)
    const result = resultsByCarIdx.get(carIdx)
    // "PlayerCarPosition" always refers to own car
    const livePosition = carIdx === ownCarIdx && playerCarPosition > 0 ? playerCarPosition : (positions[carIdx] ?? 0)
    const position = raceOver ? (result?.Position ?? 0) : livePosition

    return {
      carIdx,
      isLive: liveCarIdxs.has(carIdx),
      surface: trackSurfaceStatus(trackSurface[carIdx] ?? -1),
      driverId: driver?.UserID,
      driverName: driver?.UserName ?? '',
      // TeamName mirrors UserName in non-team sessions, so this also covers solo events.
      teamName: driver?.TeamName ?? '',
      carNumber: driver?.CarNumber ?? '?',
      carId: driver?.CarID ?? -1,
      carName: driver?.CarScreenName ?? '',
      classId: driver?.CarClassID ?? 0,
      className: driver?.CarClassShortName ?? '?',
      classColorHex: sdkColorHex(driver?.CarClassColor),
      classEstLapTime: driver?.CarClassEstLapTime ?? -1,
      iRating: driver?.IRating ?? 0,
      licString: driver?.LicString ?? '',
      licColorHex: licenseColorHex(driver?.LicString),
      flagIsoCode: flairNameToIsoCode(driver?.FlairName),
      // iRacing reports CurDriverIncidentCount as -1 for other drivers. Pass -1
      // through rather than normalizing to 0.
      // This lets the UI tell "unavailable" apart from "0 incidents".
      incidentCount: driver?.CurDriverIncidentCount ?? -1,
      position,
      lap: laps[carIdx] ?? 0,
      lapsCompleted: lapsCompleted[carIdx] ?? 0,
      lapDistPct: lapDistPct[carIdx] ?? 0,
      onPitRoad: onPitRoad[carIdx] ?? false,
      tireCompound: tireCompounds[carIdx] ?? -1,
      tireCompoundName: tireNames.get(tireCompounds[carIdx] ?? -1),
      p2p: { count: p2pCounts[carIdx] ?? -1, active: p2pActive[carIdx] ?? false },
      pace: { row: paceRows[carIdx] ?? -1, line: paceLines[carIdx] ?? -1, flags: paceFlags[carIdx] ?? 0 },
      appearance: driver ? carAppearance(driver) : undefined,
      gapToLeaderSec: gapToLeader[carIdx] ?? 0,
      bestLapTime: bestLapTimes[carIdx] ?? -1,
      lastLapTime: lastLapTimes[carIdx] ?? -1,
      // No exact "current lap time" available per vehicle. Time since the
      // last start/finish crossing is the closest approximation.
      currentLapTime: estTimes[carIdx] ?? -1,
      rpm: rpms[carIdx] ?? 0,
      gear: gears[carIdx] ?? 0,
      steerRad: steers[carIdx],
      penalties: ((sessionFlags[carIdx] ?? 0) & FLAG_BITS.black) !== 0 ? 1 : 0,
      official: result
        ? {
            position: result.Position,
            lapsCompleted: result.LapsComplete,
            bestLapTime: result.FastestTime,
            lastLapTime: result.LastTime,
            gapToLeaderSec: isRace && typeof result.Time === 'number' ? result.Time : undefined
          }
        : undefined
    }
  })
}

// Cached, the YAML only changes with a session update.
let lastCameraInfo: CameraInfo | null = null
let lastCameraGroups: SimCameraGroup[] = []

function buildCamera(raw: TelemetryVarList, info: CameraInfo | null): SimCamera {
  if (info !== lastCameraInfo) {
    lastCameraInfo = info
    lastCameraGroups = (info?.Groups ?? [])
      .filter((group) => !group.IsScenic && typeof group.GroupNum === 'number')
      .map((group) => ({ id: group.GroupNum, name: String(group.GroupName ?? group.GroupNum) }))
  }
  const groupId = raw.CamGroupNumber?.value?.[0] ?? -1
  return {
    carIdx: raw.CamCarIdx?.value?.[0] ?? -1,
    groupId,
    groups: lastCameraGroups,
    unlistedGroupName: info?.Groups?.find((group) => group.IsScenic && group.GroupNum === groupId)?.GroupName
  }
}

// SessionLapsTotal is 32767 for sessions without a lap limit.
const UNLIMITED_LAPS = 32767

function lapsTotal(raw: number | undefined): number | null | undefined {
  if (raw === undefined) return undefined
  return raw <= 0 || raw >= UNLIMITED_LAPS ? null : raw
}

// irsdk_SessionState from irsdk_defines.h.
const SESSION_STATES: Record<number, SimSessionState> = {
  1: 'get-in-car',
  2: 'warmup',
  3: 'parade',
  4: 'racing',
  5: 'checkered',
  6: 'cooldown'
}

function sessionState(raw: number | undefined): SimSessionState | undefined {
  return raw === undefined ? undefined : SESSION_STATES[raw]
}

// Maps irsdk_TrkLoc (see irsdk_defines.h) to internal states.
function trackSurfaceStatus(raw: number): TrackSurfaceStatus | null {
  switch (raw) {
    case 0:
      return 'off-track'
    case 1:
      return 'in-pit-stall'
    case 2:
      return 'approaching-pits'
    case 3:
      return 'on-track'
    default:
      return null
  }
}

// Wear/temp are only exposed by the SDK for our own car,
// and each corner comes as 3 separate zones (inner/middle/outer).
// Averaged here into one value per corner.
function buildTireWheel(raw: TelemetryVarList, prefix: 'LF' | 'RF' | 'LR' | 'RR'): TireWheelData {
  const wearL = raw[`${prefix}wearL`]?.value?.[0] ?? 0
  const wearM = raw[`${prefix}wearM`]?.value?.[0] ?? 0
  const wearR = raw[`${prefix}wearR`]?.value?.[0] ?? 0
  const tempL = raw[`${prefix}tempCL`]?.value?.[0] ?? 0
  const tempM = raw[`${prefix}tempCM`]?.value?.[0] ?? 0
  const tempR = raw[`${prefix}tempCR`]?.value?.[0] ?? 0
  const tempUnit = raw[`${prefix}tempCL`]?.unit ?? 'C'

  return {
    wearPct: ((wearL + wearM + wearR) / 3) * 100, // SDK gives 0..1 despite its "%" unit label
    tempC: (tempL + tempM + tempR) / 3,
    tempUnit: tempUnit
  }
}

function buildTires(raw: TelemetryVarList): TiresData {
  return {
    lf: buildTireWheel(raw, 'LF'),
    rf: buildTireWheel(raw, 'RF'),
    lr: buildTireWheel(raw, 'LR'),
    rr: buildTireWheel(raw, 'RR')
  }
}

// e.g. Driver.CarClassColor
function sdkColorHex(raw: number | undefined): string {
  return '#' + ((raw ?? 0) & 0xffffff).toString(16).padStart(6, '0')
}

// Official iRacing license class colors, keyed by LicString's first letter (e.g. "A 4.99" -> "A").
// Driver.LicColor from the SDK is not used for this. Seen live: an "A"-license
// driver reported green (the actual B color) instead of blue.
// No consistent pattern found, other "A" drivers in the same session had the correct color.
const LICENSE_COLORS: Record<string, string> = {
  R: '#E1251B',
  D: '#FF6600',
  C: '#FFCC00',
  B: '#33CC00',
  A: '#006EFF',
  P: '#7C00FF'
}

const SKIES: SimSkies[] = ['clear', 'partly-cloudy', 'mostly-cloudy', 'overcast']

function buildWeather(raw: TelemetryVarList): SimWeather {
  return {
    skies: SKIES[raw.Skies?.value?.[0] ?? -1] ?? null,
    rain: raw.Precipitation?.value?.[0] ?? 0,
    windKph: (raw.WindVel?.value?.[0] ?? 0) * 3.6,
    trackWetness: raw.TrackWetness?.value?.[0] ?? 0,
    declaredWet: raw.WeatherDeclaredWet?.value?.[0] ?? false
  }
}

// iRacing shows the live picture through the replay system too, e.g. while spectating.
// IsReplayPlaying is then true, but the tape stays at its end.
const LIVE_REPLAY_MAX_FRAMES_FROM_END = 60

// Watching online, iRacing shows even the live race through the replay system, about 1 s behind
// the telemetry (live check 20.12.2026). Undefined while driving and in replay files.
function pictureTime(raw: TelemetryVarList, replayFile: boolean): number | null | undefined {
  if (replayFile || !(raw.IsReplayPlaying?.value?.[0] ?? false)) return undefined
  const time = raw.ReplaySessionTime?.value?.[0]
  if (time === undefined) return undefined
  return raw.ReplaySessionNum?.value?.[0] === raw.SessionNum?.value?.[0] ? time : null
}

const REPLAY_FRAMES_PER_SEC = 60

// The session time of a replay file stumbles, about every 8th step is 13 or 23 ms instead of 17 (live check 27.12.2026).
function replayFrameTime(raw: TelemetryVarList): number | undefined {
  const frame = raw.ReplayFrameNum?.value?.[0]
  return frame === undefined ? undefined : frame / REPLAY_FRAMES_PER_SEC
}

function driverRules(info: WeekendInfo | null | undefined): SimSession['driverRules'] {
  if (!info || info.TeamRacing !== 1) return undefined
  const ruleSet = String(info.DCRuleSet ?? '')
  return { ruleSet: ruleSet === 'None' ? '' : ruleSet, minDrivers: Number(info.MinDrivers) || 0, maxDrivers: Number(info.MaxDrivers) || 0 }
}

function isReplay(raw: TelemetryVarList): boolean {
  if (!(raw.IsReplayPlaying?.value?.[0] ?? false)) return false
  return (raw.ReplayFrameNumEnd?.value?.[0] ?? 0) > LIVE_REPLAY_MAX_FRAMES_FROM_END
}

function licenseColorHex(licString: string | undefined): string {
  const letter = (licString ?? '').trim().charAt(0).toUpperCase()
  return LICENSE_COLORS[letter] ?? '#828287'
}

// "Carry Over" as a session's SessionTrackRubberState just means "same as the
// previous session ended at", not an actual grip level. Walks backwards
// through the weekend's sessions (Practice/Qualify/Race, ...) until a concrete
// (non carry-over) state is found.
function resolveGripState(sessions: SessionInfo[] | undefined, sessionNum: number): string {
  const bySessionNum = new Map((sessions ?? []).map((s) => [s.SessionNum, s]))
  for (let num = sessionNum; num >= 0; num--) {
    const state = bySessionNum.get(num)?.SessionTrackRubberState ?? ''
    if (state.trim().toLowerCase() !== 'carry over') return state
  }
  return ''
}

function trackLengthMeters(weekendInfo: WeekendInfo | null): number {
  const match = (weekendInfo?.TrackLength ?? '').match(/([\d.]+)\s*(km|mi)/i)
  if (!match) return 0
  const value = parseFloat(match[1])
  return match[2].toLowerCase() === 'mi' ? value * 1609.344 : value * 1000
}
