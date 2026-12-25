import {
  FLAG_BITS,
  type DamageData,
  type DamageLevel,
  type TireWheelData,
  type TiresData,
  type TrackLimits,
  type TrackSurfaceStatus,
  type WheelDamage
} from '../../../shared/types'
import type {
  SimCamera,
  SimCar,
  SimPlayerCar,
  SimSession,
  SimSessionState,
  SimShiftLights,
  SimSkies,
  SimSnapshot,
  SimSource,
  SimWeather
} from '../snapshot'
import { LmuSharedMemory } from './lmuSharedMemory'
import { parseFrame, type LmuFrame, type LmuScoringInfo, type LmuTelemetry, type LmuVec3, type LmuVehicleScoring, type LmuWheel } from './lmuParse'
import {
  isRestReachable,
  LMU_CAMERA_GROUPS,
  LmuFocusPoller,
  LmuGameState,
  LmuPitMenu,
  LmuSessionWatcher,
  LmuStandings,
  LmuTrackShapeLoader,
  LmuVehicles,
  toMapPoint
} from './lmuRest'
import { sleepSync } from '../../sleepSync'

// LMU sends telemetry at 100 Hz. Overlays don't need more than this.
const FRAME_INTERVAL_MS = 1000 / 30
// Waiting for the next 100 Hz frame adds up to one frame on top of the pause.
const LMU_FRAME_MS = 10

// IP_VehicleClass from the LMU header.
const VEHICLE_CLASS_PACE_CAR = 8
const VEHICLE_CLASS_UNKNOWN = 0xff

// Before the player gets in the car, LMU still has the telemetry of the last session, with other cars per ID.
const STALE_TELEMETRY_SEC = 5

// Class by scoring name, for cars without telemetry.
const CLASS_ID_BY_NAME: Record<string, number> = { Hyper: 0, LMP2_ELMS: 2, LMP2: 3, LMP3: 4, GTE: 5, GT3: 6 }

// Class colors close to the WEC/ELMS liveries. LMU itself provides none.
const CLASS_COLORS: Record<number, string> = {
  0: '#d7261e', // Hypercar
  2: '#1e6fd9', // LMP2 (ELMS)
  3: '#1e6fd9', // LMP2
  4: '#8a3ffc', // LMP3
  5: '#2e9e44', // GTE
  6: '#f08a00' // GT3
}
const DEFAULT_CLASS_COLOR = '#828287'

// Scoring class names that differ from the usual name.
const CLASS_DISPLAY_NAMES: Record<string, string> = {
  Hyper: 'Hypercar',
  LMP2_ELMS: 'LMP2'
}

// No shift points in LMU, only the rev limit. Approximated as fractions of it.
const SHIFT_LIGHT_FIRST = 0.8
const SHIFT_LIGHT_SHIFT = 0.96
const SHIFT_LIGHT_BLINK = 0.99

const KELVIN_OFFSET = 273.15
const UNLIMITED_LAPS_THRESHOLD = 100_000
const MAX_EXTRAPOLATION_SEC = 0.5
const FLAG_BLUE = 6
// Live: 11 without yellow, 1 with yellow.
const SECTOR_FLAG_YELLOW = 1
const YELLOW_STATE_PENDING = 1
const FINISH_STATUS_FINISHED = 1
const FINISH_STATUS_DNF = 2
const PIT_STATE_STOPPED = 4
const FINISH_STATUS_DQ = 3
const FIRST_RACE_SESSION = 10
const GREEN_FLAG_SEC = 5

const GAME_PHASE = { gridWalk: 2, countdown: 4, green: 5, fullCourseYellow: 6, stopped: 7, over: 8, paused: 9 } as const
const DRY_PATH_WETNESS = 0.02
const WETNESS_LEVELS = 6
const MPS_TO_KPH = 3.6

export type VehicleLookup = Pick<LmuVehicles, 'nationality' | 'carModel'>
export type StandingsLookup = Pick<LmuStandings, 'carNumber' | 'teamName'>
export type PitMenuState = Pick<LmuPitMenu, 'veTargetPct' | 'pitStopTimeSec'>
export type GameStateInfo = Pick<LmuGameState, 'isReplay' | 'windMps'>

export interface LmuRestData {
  focusCarId: number
  cameraGroupId: number
  vehicles: VehicleLookup
  standings: StandingsLookup
  pitMenu: PitMenuState
  gameState: GameStateInfo
}


export class LmuSource implements SimSource {
  readonly name = 'lmu'
  private readonly shm = new LmuSharedMemory()
  private readonly focus = new LmuFocusPoller()
  private readonly standings = new LmuStandings()
  private readonly gameState = new LmuGameState()
  private readonly pitMenu = new LmuPitMenu()
  private readonly vehicles = new LmuVehicles()
  private readonly trackShape = new LmuTrackShapeLoader()
  private readonly session = new LmuSessionWatcher()
  private readonly greenFlag = new GreenFlagTimer()
  private lastFrameAt = 0
  private probingRest = false
  needsSetup = false

  constructor() {
    this.attach()
  }

  attach(): void {
    if (this.shm.isOpen && this.shm.isGameRunning()) return
    if (this.shm.open()) {
      this.needsSetup = false
      this.focus.start()
      this.standings.start()
      this.gameState.start()
      this.pitMenu.start()
      this.vehicles.start()
      this.session.start()
    } else {
      this.focus.stop()
      this.standings.stop()
      this.gameState.stop()
      this.pitMenu.stop()
      this.vehicles.stop()
      this.session.stop()
      void this.probeRest()
    }
  }

  // REST answers while LMU runs, LMU_Data only exists with "Enable Plugins" on.
  private async probeRest(): Promise<void> {
    if (this.probingRest) return
    this.probingRest = true
    try {
      const reachable = await isRestReachable()
      this.needsSetup = reachable && !this.shm.isOpen
    } finally {
      this.probingRest = false
    }
  }

  waitForFrame(timeoutMs: number): boolean {
    const pauseMs = FRAME_INTERVAL_MS - LMU_FRAME_MS - (Date.now() - this.lastFrameAt)
    sleepSync(pauseMs)

    if (!this.shm.isOpen) return false
    // Like a lost connection, so all overlays clear. The wait keeps the worker loop from spinning.
    if (!this.session.inSession) {
      sleepSync(timeoutMs)
      return false
    }
    // No new frame while paused. Keep publishing as long as the game runs.
    if (!this.shm.waitForFrame(timeoutMs) && !this.shm.isGameRunning()) return false

    this.lastFrameAt = Date.now()
    return true
  }

  close(): void {
    this.focus.stop()
    this.standings.stop()
    this.gameState.stop()
    this.pitMenu.stop()
    this.vehicles.stop()
    this.session.stop()
    this.trackShape.reset()
    this.shm.close()
  }

  focusCamera(carIdx: number, groupId: number | null): void {
    void this.focus.focus(carIdx, groupId)
  }

  read(): SimSnapshot | null {
    const buf = this.shm.copy()
    if (!buf) return null
    const frame = parseFrame(buf)
    const { trackName, lapDist } = frame.scoring
    this.trackShape.update(trackName ? `${trackName}|${lapDist.toFixed(0)}` : '', lapDist)
    const showGreen = this.greenFlag.update(frame.scoring.gamePhase, frame.scoring.currentET)
    const rest: LmuRestData = {
      focusCarId: this.focus.focusCarId,
      cameraGroupId: this.focus.cameraGroupId,
      vehicles: this.vehicles,
      standings: this.standings,
      pitMenu: this.pitMenu,
      gameState: this.gameState
    }
    return { ...buildSnapshot(frame, rest, showGreen), trackShape: this.trackShape.shape }
  }
}

function buildCamera(carIdx: number, groupId: number): SimCamera {
  return { carIdx, groupId, groups: [...LMU_CAMERA_GROUPS] }
}

// LMU has no green flag of its own. Green shows for a moment when the session goes green, like in iRacing.
export class GreenFlagTimer {
  private lastPhase = -1
  private lastET = 0
  private greenUntilET = -Infinity

  update(phase: number, currentET: number): boolean {
    if (currentET < this.lastET) this.greenUntilET = -Infinity
    this.lastET = currentET
    if (phase === GAME_PHASE.paused) return false
    if (phase === GAME_PHASE.green && this.lastPhase !== -1 && this.lastPhase !== GAME_PHASE.green) {
      this.greenUntilET = currentET + GREEN_FLAG_SEC
    }
    this.lastPhase = phase
    return phase === GAME_PHASE.green && currentET < this.greenUntilET
  }
}

export function buildSnapshot(frame: LmuFrame, rest: LmuRestData, showGreen: boolean): SimSnapshot {
  const { focusCarId, pitMenu } = rest
  const { scoring, vehicles } = frame
  const telemetryById = new Map(
    frame.telemetry.filter((t) => Math.abs(t.elapsedTime - scoring.currentET) < STALE_TELEMETRY_SEC).map((t) => [t.id, t])
  )
  const own = vehicles.find((v) => v.isPlayer)
  const ownCarIdx = own?.id ?? -1
  const ownTelemetry = telemetryById.get(ownCarIdx)
  // mControl switches to AI (1) when the player watches another car.
  const isDriving = !!own && !!ownTelemetry && frame.playerHasVehicle && scoring.inRealtime && own.control === 0
  const focusIsKnown = vehicles.some((v) => v.id === focusCarId)

  return {
    sim: 'lmu',
    session: buildSession(frame, own, showGreen, rest.gameState),
    ownCarIdx,
    focusCarIdx: isDriving || !focusIsKnown ? ownCarIdx : focusCarId,
    camera: buildCamera(focusIsKnown ? focusCarId : -1, rest.cameraGroupId),
    isDriving,
    isReplay: rest.gameState.isReplay,
    player: isDriving && own && ownTelemetry ? buildPlayerCar(own, ownTelemetry, scoring, pitMenu) : null,
    cars: buildCars(frame, telemetryById, rest)
  }
}

function sessionType(session: number): string {
  if (session === 0) return 'Test Day'
  if (session <= 4) return 'Practice'
  if (session <= 8) return 'Qualify'
  if (session === 9) return 'Warmup'
  return 'Race'
}

function isLastLap(frame: LmuFrame, leader: LmuVehicleScoring | undefined): boolean {
  const { scoring } = frame
  if (scoring.session < FIRST_RACE_SESSION || scoring.gamePhase !== GAME_PHASE.green) return false
  if (!leader || leader.finishStatus !== 0) return false
  if (hasLapLimit(scoring.maxLaps)) return leader.totalLaps === scoring.maxLaps - 1
  // Timed race: the leader's next crossing after the time runs out ends it.
  return scoring.sessionTimeRemaining <= 0
}

// Yellow in the current or the next sector counts.
function hasLocalYellow(frame: LmuFrame, own: LmuVehicleScoring): boolean {
  const { sectorFlags } = frame.scoring
  // own.sector is 0 = sector 3, 1 = sector 1, 2 = sector 2. sectorFlags start at sector 1.
  const current = (own.sector + 2) % 3
  const next = (current + 1) % 3
  return sectorFlags[current] === SECTOR_FLAG_YELLOW || sectorFlags[next] === SECTOR_FLAG_YELLOW
}

function sessionFlags(
  frame: LmuFrame,
  own: LmuVehicleScoring | undefined,
  leader: LmuVehicleScoring | undefined,
  showGreen: boolean
): number {
  const { gamePhase, yellowFlagState } = frame.scoring
  let flags = 0
  if (gamePhase === GAME_PHASE.fullCourseYellow) {
    flags |= yellowFlagState === YELLOW_STATE_PENDING ? FLAG_BITS.cautionWaving : FLAG_BITS.caution
  }
  if (gamePhase === GAME_PHASE.stopped) flags |= FLAG_BITS.red
  if (gamePhase === GAME_PHASE.over || frame.vehicles.some((v) => v.finishStatus === FINISH_STATUS_FINISHED)) {
    flags |= FLAG_BITS.checkered
  }
  if (isLastLap(frame, leader)) flags |= FLAG_BITS.white
  if (showGreen) flags |= FLAG_BITS.green
  if (own) {
    if (own.flag === FLAG_BLUE) flags |= FLAG_BITS.blue
    if (own.numPenalties > 0) flags |= FLAG_BITS.black
    if (own.finishStatus === FINISH_STATUS_DQ) flags |= FLAG_BITS.disqualify
    if (hasLocalYellow(frame, own)) flags |= FLAG_BITS.yellow
  }
  return flags
}

// Paused (9) is a heartbeat, the real phase is unknown then.
function sessionState(frame: LmuFrame): SimSessionState | undefined {
  const { gamePhase } = frame.scoring
  if (gamePhase === GAME_PHASE.paused) return undefined
  if (gamePhase <= GAME_PHASE.gridWalk) return 'get-in-car'
  if (gamePhase <= GAME_PHASE.countdown) return 'parade'
  // Live: 8 starts when the leader takes the chequered flag (GPHASE_CHECKERED over REST), not when all cars are done.
  if (gamePhase === GAME_PHASE.over) return 'checkered'
  if (frame.vehicles.some((v) => v.finishStatus === FINISH_STATUS_FINISHED)) return 'checkered'
  return 'racing'
}

function hasLapLimit(maxLaps: number): boolean {
  return maxLaps > 0 && maxLaps < UNLIMITED_LAPS_THRESHOLD
}

// LMU sky scale: 0 clear, 1 light clouds, 2 partially cloudy, 3 mostly cloudy, 4 overcast.
// Higher values are overcast with rain.
function skies(cloudCoverage: number): SimSkies {
  if (cloudCoverage === 0) return 'clear'
  if (cloudCoverage <= 2) return 'partly-cloudy'
  if (cloudCoverage === 3) return 'mostly-cloudy'
  return 'overcast'
}

// To irsdk_TrackWetness: 1 = dry ... 7 = extremely wet.
function trackWetness(avgPathWetness: number): number {
  if (avgPathWetness <= DRY_PATH_WETNESS) return 1
  return Math.min(7, 2 + Math.floor(avgPathWetness * WETNESS_LEVELS))
}

function buildWeather(scoring: LmuScoringInfo, gameState: GameStateInfo): SimWeather {
  return {
    skies: skies(scoring.cloudCoverage),
    rain: scoring.raining,
    windKph: (gameState.windMps ?? 0) * MPS_TO_KPH,
    trackWetness: trackWetness(scoring.avgPathWetness),
    declaredWet: false
  }
}

function buildSession(
  frame: LmuFrame,
  own: LmuVehicleScoring | undefined,
  showGreen: boolean,
  gameState: GameStateInfo
): SimSession {
  const { scoring, vehicles } = frame
  const leader = vehicles.find((v) => v.place === 1)

  return {
    sessionNum: scoring.session,
    // LMU has no session ID. A new event with the same settings gets the same key (live check 29.11.2026).
    sessionKey: `${scoring.trackName}|${scoring.session}|${scoring.serverName}`,
    eventKey: `${scoring.trackName}|${scoring.serverName}`,
    sessionType: sessionType(scoring.session),
    trackId: -1,
    trackName: scoring.trackName,
    trackLengthM: scoring.lapDist,
    sessionTimeSec: scoring.currentET,
    timeRemainSec: scoring.sessionTimeRemaining >= 0 ? scoring.sessionTimeRemaining : null,
    timeOfDaySec: scoring.timeOfDay,
    lapsRemain: hasLapLimit(scoring.maxLaps) ? Math.max(0, scoring.maxLaps - (leader?.totalLaps ?? 0)) : null,
    lapsTotal: hasLapLimit(scoring.maxLaps) ? scoring.maxLaps : null,
    state: sessionState(frame),
    weather: buildWeather(scoring, gameState),
    airTemp: scoring.ambientTemp,
    airTempUnit: 'C',
    trackTemp: scoring.trackTemp,
    trackTempUnit: 'C',
    // mTrackGripLevel exists but its scale is undocumented, hidden via SIM_FEATURES.trackGrip.
    grip: '',
    flags: sessionFlags(frame, own, leader, showGreen),
    currentDriverIncidentCount: -1,
    teamIncidentCount: -1,
    incidentLimit: '',
    leaderCarIdx: leader?.id ?? -1
  }
}

// Cars not yet placed in the world report (0, 0, 0).
function worldPos(telemetry: LmuTelemetry | undefined): { x: number; y: number } | undefined {
  if (!telemetry) return undefined
  const { x, y, z } = telemetry.pos
  if (x === 0 && y === 0 && z === 0) return undefined
  return toMapPoint(x, z)
}

function virtualEnergyPct(telemetry: LmuTelemetry): number | null {
  return telemetry.virtualEnergy > 0 ? telemetry.virtualEnergy * 100 : null
}

function speedMs(vel: LmuVec3): number {
  return Math.hypot(vel.x, vel.y, vel.z)
}

function wrapLapDistPct(lapDist: number, trackLength: number): number {
  if (trackLength <= 0) return 0
  return (((lapDist % trackLength) + trackLength) % trackLength) / trackLength
}

// Scoring (with lapDist) only comes at 5 Hz. Moves the car forward with its
// 100 Hz telemetry speed, so positions don't jump in steps.
function extrapolatedLapDist(vehicle: LmuVehicleScoring, telemetry: LmuTelemetry | undefined, scoringET: number): number {
  if (!telemetry) return vehicle.lapDist
  const age = Math.min(Math.max(0, telemetry.elapsedTime - scoringET), MAX_EXTRAPOLATION_SEC)
  return vehicle.lapDist + speedMs(telemetry.localVel) * age
}

// A retired car is moved to its garage stall, so it counts as out, not as a pit stop.
// mInGarageStall stays false during a pit stop, only mPitState shows the stop.
function surfaceStatus(vehicle: LmuVehicleScoring): TrackSurfaceStatus | null {
  if (vehicle.finishStatus === FINISH_STATUS_DNF || vehicle.finishStatus === FINISH_STATUS_DQ) return null
  if (vehicle.inGarageStall || vehicle.pitState === PIT_STATE_STOPPED) return 'in-pit-stall'
  if (vehicle.inPits) return 'approaching-pits'
  return 'on-track'
}

// Fallback until REST answers, e.g. "Heart of Racing Team 2026 #27:WEC".
function carNumber(vehicle: LmuVehicleScoring, standings: StandingsLookup): string {
  return standings.carNumber(vehicle.id) ?? vehicle.vehicleName.match(/#(\d+)/)?.[1] ?? String(vehicle.id)
}

// LMU has no driver IDs (SteamID is 0 offline). Hash of the name, negative so it never
// collides with iRacing customer IDs in the shared driver stats.
function driverIdFromName(name: string): number {
  let hash = 0
  for (let i = 0; i < name.length; i++) hash = (Math.imul(hash, 31) + name.charCodeAt(i)) | 0
  return -(Math.abs(hash) + 1)
}

function classIdOf(vehicle: LmuVehicleScoring, telemetry: LmuTelemetry | undefined): number {
  return telemetry?.vehicleClass ?? CLASS_ID_BY_NAME[vehicle.vehicleClass] ?? VEHICLE_CLASS_UNKNOWN
}

function buildCars(
  frame: LmuFrame,
  telemetryById: Map<number, LmuTelemetry>,
  rest: Pick<LmuRestData, 'vehicles' | 'standings'>
): SimCar[] {
  const { scoring } = frame

  return frame.vehicles
    .map((vehicle) => ({ vehicle, telemetry: telemetryById.get(vehicle.id) }))
    .filter(({ telemetry }) => telemetry?.vehicleClass !== VEHICLE_CLASS_PACE_CAR)
    // Class order of the standings follows the order of first appearance. Hypercar comes first.
    .sort((a, b) => classIdOf(a.vehicle, a.telemetry) - classIdOf(b.vehicle, b.telemetry))
    .map(({ vehicle, telemetry }) => {
      const classId = classIdOf(vehicle, telemetry)
      const lapDist = extrapolatedLapDist(vehicle, telemetry, scoring.currentET)
      return {
        carIdx: vehicle.id,
        isLive: true,
        surface: surfaceStatus(vehicle),
        driverId: driverIdFromName(vehicle.driverName),
        driverName: vehicle.driverName,
        teamName: rest.standings.teamName(vehicle.id) ?? '',
        carNumber: carNumber(vehicle, rest.standings),
        carId: -1,
        // Shared memory cuts the model at 30 characters.
        carName: rest.vehicles.carModel(vehicle.vehFilename) || telemetry?.vehicleModel || '',
        classId,
        className: CLASS_DISPLAY_NAMES[vehicle.vehicleClass] ?? vehicle.vehicleClass,
        classColorHex: CLASS_COLORS[classId] ?? DEFAULT_CLASS_COLOR,
        classEstLapTime: vehicle.estimatedLapTime > 0 ? vehicle.estimatedLapTime : -1,
        iRating: null,
        licString: null,
        licColorHex: null,
        flagIsoCode: rest.vehicles.nationality(vehicle.vehFilename, vehicle.driverName, vehicle.isPlayer),
        incidentCount: -1,
        position: vehicle.place,
        lap: vehicle.totalLaps + 1,
        lapsCompleted: vehicle.totalLaps,
        lapDistPct: wrapLapDistPct(lapDist, scoring.lapDist),
        raceProgress: scoring.lapDist > 0 ? vehicle.totalLaps + lapDist / scoring.lapDist : undefined,
        gridPosition: vehicle.qualification > 0 ? vehicle.qualification : undefined,
        onPitRoad: vehicle.inPits,
        tireCompound: telemetry?.frontTireCompoundIndex ?? -1,
        tireCompoundName: telemetry?.frontTireCompoundName || undefined,
        gapToLeaderSec: vehicle.timeBehindLeader,
        bestLapTime: vehicle.bestLapTime,
        lastLapTime: vehicle.lastLapTime,
        currentLapTime: telemetry ? telemetry.elapsedTime - telemetry.lapStartET : -1,
        rpm: telemetry?.engineRPM ?? 0,
        gear: telemetry?.gear ?? 0,
        speedKph: telemetry ? speedMs(telemetry.localVel) * 3.6 : undefined,
        worldPos: worldPos(telemetry),
        shiftLights: telemetry && shiftLights(telemetry),
        inputs: telemetry && { throttlePct: telemetry.throttle, brakePct: telemetry.brake, clutchPct: telemetry.clutch },
        fuel: telemetry && { fuelLevelL: telemetry.fuel, virtualEnergyPct: virtualEnergyPct(telemetry) },
        tires: telemetry && hasTireData(telemetry) ? buildTires(telemetry) : undefined,
        pitStops: vehicle.numPitstops,
        penalties: vehicle.numPenalties,
        finished: vehicle.finishStatus === FINISH_STATUS_FINISHED
      }
    })
}

function buildWheel(wheel: LmuWheel | undefined): TireWheelData {
  if (!wheel) return { wearPct: 0, tempC: 0, tempUnit: 'C' }
  const [l, m, r] = wheel.temperatureK
  return {
    wearPct: wheel.wear * 100,
    tempC: (l + m + r) / 3 - KELVIN_OFFSET,
    tempUnit: 'C'
  }
}

// Online LMU sends 0 K for other drivers' tires.
function hasTireData(telemetry: LmuTelemetry): boolean {
  return telemetry.wheels.some((wheel) => wheel.temperatureK.some((k) => k > 0))
}

function buildTires(telemetry: LmuTelemetry): TiresData {
  const [fl, fr, rl, rr] = telemetry.wheels
  return { lf: buildWheel(fl), rf: buildWheel(fr), lr: buildWheel(rl), rr: buildWheel(rr) }
}

function shiftLights(telemetry: LmuTelemetry): SimShiftLights {
  const maxRpm = telemetry.engineMaxRPM
  const hasShiftLights = maxRpm > 0
  return {
    rpmSLFirst: hasShiftLights ? maxRpm * SHIFT_LIGHT_FIRST : -1,
    rpmSLShift: hasShiftLights ? maxRpm * SHIFT_LIGHT_SHIFT : -1,
    rpmSLLast: hasShiftLights ? maxRpm * SHIFT_LIGHT_SHIFT : -1,
    rpmSLBlink: hasShiftLights ? maxRpm * SHIFT_LIGHT_BLINK : -1
  }
}

// mDentSeverity index to zone, undocumented in the header. Verified live by hitting front, rear left, front right.
const DENT_ZONES: (keyof DamageData['body'])[] = [
  'frontRight',
  'front',
  'frontLeft',
  'left',
  'rearLeft',
  'rear',
  'rearRight',
  'right'
]

function wheelDamage(wheel: LmuWheel | undefined): WheelDamage {
  if (wheel?.detached) return 'detached'
  if (wheel?.flat) return 'flat'
  return 'ok'
}

function buildDamage(telemetry: LmuTelemetry): DamageData {
  const body = {} as DamageData['body']
  DENT_ZONES.forEach((zone, i) => {
    body[zone] = Math.min(2, telemetry.dentSeverity[i] ?? 0) as DamageLevel
  })
  const [fl, fr, rl, rr] = telemetry.wheels
  return {
    body,
    wheels: { lf: wheelDamage(fl), rf: wheelDamage(fr), lr: wheelDamage(rl), rr: wheelDamage(rr) },
    overheating: telemetry.overheating,
    partsDetached: telemetry.partsDetached
  }
}

function trackLimits(telemetry: LmuTelemetry, scoring: LmuScoringInfo): TrackLimits | undefined {
  const perPoint = scoring.trackLimitsStepsPerPoint
  if (perPoint <= 0) return undefined
  return { points: telemetry.trackLimitsSteps / perPoint, penaltyAtPoints: scoring.trackLimitsStepsPerPenalty / perPoint }
}

function nextPitFill(telemetry: LmuTelemetry, pitMenu: PitMenuState): number | null {
  const ve = virtualEnergyPct(telemetry)
  if (ve === null || pitMenu.veTargetPct === null) return null
  return Math.max(0, pitMenu.veTargetPct - ve)
}

function buildPlayerCar(
  vehicle: LmuVehicleScoring,
  telemetry: LmuTelemetry,
  scoring: LmuScoringInfo,
  pitMenu: PitMenuState
): SimPlayerCar {
  return {
    speedKph: speedMs(telemetry.localVel) * 3.6,
    rpm: telemetry.engineRPM,
    rpmIdle: -1,
    ...shiftLights(telemetry),
    gear: telemetry.gear,
    throttlePct: telemetry.throttle,
    brakePct: telemetry.brake,
    clutchPct: telemetry.clutch,
    fuelLevelL: telemetry.fuel,
    fuelLevelPct: telemetry.fuelCapacity > 0 ? telemetry.fuel / telemetry.fuelCapacity : 1,
    fuelCapacityL: telemetry.fuelCapacity,
    nextPitFill: nextPitFill(telemetry, pitMenu),
    pitStopTimeSec: pitMenu.pitStopTimeSec,
    virtualEnergyPct: virtualEnergyPct(telemetry),
    lap: vehicle.totalLaps + 1,
    lapDistPct: wrapLapDistPct(vehicle.lapDist, scoring.lapDist),
    lapCurrentTime: telemetry.elapsedTime - telemetry.lapStartET,
    lapLastTime: vehicle.lastLapTime,
    lapBestTime: vehicle.bestLapTime,
    lapDeltaToBest: telemetry.deltaBest,
    lapDeltaToBestValid: vehicle.bestLapTime > 0,
    isOnPitRoad: vehicle.inPits,
    pitLimiterActive: telemetry.speedLimiterActive,
    incidentCount: -1,
    tires: buildTires(telemetry),
    damage: buildDamage(telemetry),
    trackLimits: trackLimits(telemetry, scoring)
  }
}
