import { manufacturerLogoKey } from '../../manufacturerLogos'
import type {
  BattlePair,
  DirectorCar,
  DirectorCarStints,
  DirectorClass,
  DirectorDriverGaps,
  DirectorFrame,
  DirectorHistory,
  DirectorLiveLap,
  DirectorOnboard,
  DirectorPitWindow,
  DirectorRival,
  DirectorSunTimes,
  DirectorTeamCar,
  SunCorrectionConfig,
  HistoryCarsRequest,
  TeamCarRequest,
  LiveLapRequest,
  PitWindowRequest
} from '../../../shared/director'
import type { SimCar, SimSnapshot } from '../snapshot'
import { assignDriverCodes } from './driverCodes'
import { computeClassPositions, computeStrengthOfField, isRaceSession, raceProgress, withFallbacks } from './standings'
import { BattleTracker } from './battles'
import { LiveRaceOrder } from './raceOrder'
import { TimingLoops } from './timingLoops'
import { LapHistory, type LapEntry } from './lapHistory'
import { IntervalTrends } from './intervalTrends'
import { PitStallTimer } from './pitStall'
import { IncidentWatch } from './incidents'
import { PitLossLearner } from './pitLoss'
import { predictPitWindow, referenceLapSec } from './pitPrediction'
import { SectorTiming, type SectorTimingState } from './sectorTiming'
import { OnboardTracker } from './onboard'
import { CameraGroupMemory } from './cameraGroup'
import { StintTracker, type StintState } from './stints'
import { FinishTracker, type FinishState } from './finish'
import { RaceHistory, resolveHistoryCars, type RaceHistoryState } from './raceHistory'
import { ReplayRecorder, type ReplayRecordState } from './replaySync'
import { pitInLaps, raceLapsLeft, rivalEntry, teamDrivers } from './teamCar'
import { raceElapsed } from './raceClock'
import { FuelUse } from './fuelUse'
import { buildPace } from './pace'
import { estimatedUtcOffsetHours, localSunTimes } from '../../../shared/sun'
import { flagKind } from '../../../shared/directorFormat'
import { avgLapTimeSec, exportLapStats, importLapStats, resetLapStats, stintLaps, type LapStatsState } from './tracking'
import { SessionWatch } from '../../../shared/sessionWatch'
import { groupBy } from '../../../shared/utils'

// Only runs while the TV director mode is active (see simWorker.ts).

const pitStopsByCarIdx = new Map<number, number>()
const wasInStallByCarIdx = new Map<number, boolean>()
const startClassPositionByCarIdx = new Map<number, number>()
let greenTimeSec: number | null = null
const trackedSession = new SessionWatch()
let lastSessionState: string | undefined
// Car number per car slot at the last tick, to check saved data against.
let carNumbers = new Map<number, string>()
let pendingImport: DirectorTrackingData | null = null
let pendingCarNumbers = new Map<number, string>()
// Counts tracker resets. The event detector starts fresh when it changes, also after a restart of the worker.
let trackingEpoch = Date.now()

// Seek in a replay file: session time goes back, or forward more than in one tick.
const REPLAY_JUMP_BACK_SEC = 1
const REPLAY_JUMP_FORWARD_SEC = 2

export function isReplayJump(previousTimeSec: number, timeSec: number): boolean {
  return timeSec < previousTimeSec - REPLAY_JUMP_BACK_SEC || timeSec > previousTimeSec + REPLAY_JUMP_FORWARD_SEC
}

// After a longer gap in the session time the measured laps can be wrong by one. LMU keeps the time at 0
// in the menu while the race already runs, then it jumps (live, Monza 25.12.2026).
const TIME_GAP_SEC = 10

// Tracker data saved per session (dev-docs/tv-director-features/session-persistence.md).
export interface DirectorTrackingData extends LapStatsState {
  pitStops: [carIdx: number, stops: number][]
  startClassPositions: [carIdx: number, position: number][]
  lapHistory: [carIdx: number, laps: LapEntry[]][]
  // Missing in files saved before 01.12.2026.
  greenTimeSec?: number | null
  // Learned pit loss samples per class. Missing in files saved before 19.12.2026.
  pitLoss?: [classId: number, samples: number[]][]
  // Best sectors and reference laps. Missing in files saved before 19.12.2026.
  sectorTiming?: SectorTimingState
  // Highest rpm per car model. Missing in files saved before 20.12.2026.
  onboardRpmMax?: [carId: number, rpm: number][]
  // Missing in files saved before 20.12.2026.
  stints?: StintState
  // Missing in files saved before 21.12.2026.
  raceHistory?: RaceHistoryState
  // Coarse record of the car values for the replay sync. An export holds only the new entries.
  replayRecord?: ReplayRecordState
  // Cars that took the chequered flag. Missing in files saved before 25.12.2026.
  finishedCars?: FinishState
}

export interface DirectorTrackingExport {
  sessionKey: string
  sessionTimeSec: number
  cars: { carIdx: number; carNumber: string }[]
  data: DirectorTrackingData
}

// Null before the first tracked tick. Holds the replay entries only once, so call it only to save.
export function exportDirectorTracking(
  sessionKey = trackedSession.currentKey,
  sessionTimeSec = trackedSession.lastTimeSec
): DirectorTrackingExport | null {
  if (sessionKey === null) return null
  return {
    sessionKey,
    sessionTimeSec,
    cars: [...carNumbers].map(([carIdx, carNumber]) => ({ carIdx, carNumber })),
    data: {
      pitStops: [...pitStopsByCarIdx],
      startClassPositions: [...startClassPositionByCarIdx],
      lapHistory: lapHistory.exportState(),
      greenTimeSec,
      pitLoss: pitLoss.exportState(),
      sectorTiming: sectorTiming.exportState(),
      onboardRpmMax: onboard.exportState(),
      stints: stints.exportState(),
      raceHistory: raceHistory.exportState(),
      replayRecord: replayRecorder.takeNewEntries(),
      finishedCars: finish.exportState(),
      ...exportLapStats()
    }
  }
}

// Applied at the next tick, so cars can be checked against the car numbers saved with the data.
export function importDirectorTracking(data: DirectorTrackingData, cars: { carIdx: number; carNumber: string }[]): void {
  pendingImport = data
  pendingCarNumbers = new Map(cars.map((car) => [car.carIdx, car.carNumber]))
}

function applyImport(data: DirectorTrackingData): void {
  const keep = (carIdx: number): boolean => {
    const saved = pendingCarNumbers.get(carIdx)
    return saved !== undefined && saved === carNumbers.get(carIdx)
  }
  for (const [carIdx, stops] of data.pitStops) if (keep(carIdx)) pitStopsByCarIdx.set(carIdx, stops)
  for (const [carIdx, position] of data.startClassPositions) {
    if (keep(carIdx)) startClassPositionByCarIdx.set(carIdx, position)
  }
  lapHistory.importState(data.lapHistory.filter(([carIdx]) => keep(carIdx)))
  if (typeof data.greenTimeSec === 'number') greenTimeSec = data.greenTimeSec
  if (Array.isArray(data.pitLoss)) pitLoss.importState(data.pitLoss)
  if (data.sectorTiming) sectorTiming.importState(data.sectorTiming, keep)
  if (Array.isArray(data.onboardRpmMax)) onboard.importState(data.onboardRpmMax)
  if (data.stints) stints.importState(data.stints, keep)
  if (data.raceHistory) raceHistory.importState(data.raceHistory, keep)
  if (data.replayRecord) replayRecorder.importState(data.replayRecord, keep)
  if (Array.isArray(data.finishedCars)) finish.importState(data.finishedCars.filter((entry) => Array.isArray(entry) && keep(entry[0])))
  importLapStats(data, keep)
}

function resetTracking(): void {
  trackingEpoch++
  pitStopsByCarIdx.clear()
  wasInStallByCarIdx.clear()
  startClassPositionByCarIdx.clear()
  greenTimeSec = null
  lastSessionState = undefined
  timing.reset()
  raceOrder.reset()
  battles.reset()
  lapHistory.reset()
  intervalTrends.reset()
  pitStall.reset()
  incidents.reset()
  pitLoss.reset()
  sectorTiming.reset()
  onboard.reset()
  stints.reset()
  fuelUse.reset()
  raceHistory.reset()
  replayRecorder.reset()
  finish.reset()
  cooldownSinceSec = null
}

// Measures the order again from the sim's positions. Stops, stints and history stay.
function resetMeasurements(): void {
  trackingEpoch++
  lastSessionState = undefined
  timing.reset()
  raceOrder.reset()
  battles.reset()
  intervalTrends.reset()
  incidents.reset()
}

// "Discard" in the director window. Also clears the overlay lap stats, they came back with the import.
export function discardDirectorTracking(): void {
  pendingImport = null
  resetTracking()
  resetLapStats()
}
const timing = new TimingLoops()
const lapHistory = new LapHistory()
const intervalTrends = new IntervalTrends()
const pitStall = new PitStallTimer()
const incidents = new IncidentWatch(timing)
const pitLoss = new PitLossLearner(timing)
let pitWindowRequest: PitWindowRequest = { carIdx: null, manualLossBySimName: {}, extraSec: 0 }
const sectorTiming = new SectorTiming(timing)
const onboard = new OnboardTracker(timing)
const stints = new StintTracker()
const fuelUse = new FuelUse()
const raceHistory = new RaceHistory()
const replayRecorder = new ReplayRecorder()
const cameraGroup = new CameraGroupMemory()
const finish = new FinishTracker()
let cooldownSinceSec: number | null = null
// The last car finishes just before the cooldown, its official result comes up to 3 s later.
const OFFICIAL_RESULT_DELAY_SEC = 5
let liveLapRequest: LiveLapRequest = { carIdx: null, reference: 'class', holdSec: 4 }

const raceOrder = new LiveRaceOrder(timing)
const battles = new BattleTracker(timing, raceOrder)

export function setBattles(pair: BattlePair | null, focusCarIdx: number | null, trendLaps: number): void {
  battles.configure(pair, focusCarIdx, trendLaps)
}

let sunCorrections: SunCorrectionConfig = {}

export function setSunCorrections(config: SunCorrectionConfig): void {
  sunCorrections = config
}

function buildSunTimes(session: SimSnapshot['session']): DirectorSunTimes | null {
  const { trackCoords, eventDate } = session
  if (!trackCoords || !eventDate) return null
  const correction = sunCorrections[String(session.trackId)] ?? 0
  const times = localSunTimes(eventDate, trackCoords.latDeg, trackCoords.lonDeg, correction)
  return times && { ...times, utcOffsetHours: estimatedUtcOffsetHours(trackCoords.lonDeg) + correction }
}

// Sims without a total (LMU): race time plus time left, whole seconds.
function sessionTotalSec(session: SimSnapshot['session'], elapsedSec: number | null): number | null {
  if (session.timeTotalSec !== undefined) return session.timeTotalSec
  const remain = session.timeRemainSec
  return elapsedSec !== null && remain !== null && remain > 0 ? Math.round(elapsedSec + remain) : null
}

let teamCarRequest: TeamCarRequest = { carIdx: null, rivalCarIdxs: [], manualDrivers: [] }

export function setTeamCar(request: TeamCarRequest): void {
  teamCarRequest = request
  battles.setRivals(request.carIdx, request.rivalCarIdxs)
}

let stintsCarIdx: number | null = null
let sentStintsKey: string | null = null

export function setStintsCar(carIdx: number | null): void {
  stintsCarIdx = carIdx
  sentStintsKey = null
}

// Stints of the chosen car if they changed since the last call, otherwise undefined.
export function takeStintsUpdate(): DirectorCarStints | null | undefined {
  const key = stintsCarIdx === null ? 'none' : `${stintsCarIdx}:${trackingEpoch}:${stints.version(stintsCarIdx)}`
  if (key === sentStintsKey) return undefined
  sentStintsKey = key
  return stintsCarIdx === null ? null : stints.get(stintsCarIdx)
}

let historyRequest: HistoryCarsRequest = { carIdxs: null, favoriteCarIdx: null, battle: null, classId: null }
// Resolved at each frame, see resolveHistoryCars().
let historyCarIdxs: number[] = []
let sentHistoryKey: string | null = null
let sentHistoryAtMs = -Infinity
let historyTempUnit = ''
// The charts need no faster updates, the payload can be large late in a long race.
const HISTORY_MIN_INTERVAL_MS = 5000

export function setHistoryCars(request: HistoryCarsRequest): void {
  historyRequest = request
}

// History of the chosen cars if it changed, otherwise undefined. A new car choice is sent at once.
export function takeHistoryUpdate(nowMs: number): DirectorHistory | undefined {
  const cars = historyCarIdxs.join(',')
  const key = `${cars}|${trackingEpoch}|${raceHistory.version(historyCarIdxs)}`
  if (key === sentHistoryKey) return undefined
  const carsChanged = sentHistoryKey?.split('|')[0] !== cars
  if (!carsChanged && nowMs - sentHistoryAtMs < HISTORY_MIN_INTERVAL_MS) return undefined
  sentHistoryKey = key
  sentHistoryAtMs = nowMs
  return {
    carIdxs: historyCarIdxs,
    cars: historyCarIdxs.map((carIdx) => ({ carIdx, laps: raceHistory.laps(carIdx) })),
    conditions: raceHistory.allConditions(),
    tempUnit: historyTempUnit,
    greenTimeSec
  }
}

export function setPitWindow(request: PitWindowRequest): void {
  pitWindowRequest = request
}

export function setLiveLap(request: LiveLapRequest): void {
  liveLapRequest = request
}

// Runs every tick, so short state changes are not missed between two frames.
// Returns the data of the session that just ended, so it can be saved before the reset.
export function updateDirectorTracking(snap: SimSnapshot): DirectorTrackingExport | null {
  const { sessionKey, sessionTimeSec, state } = snap.session
  const previousKey = trackedSession.currentKey
  const previousTimeSec = trackedSession.lastTimeSec
  let ended: DirectorTrackingExport | null = null
  if (trackedSession.changed(sessionKey, sessionTimeSec, snap.isReplay === true)) {
    ended = exportDirectorTracking(previousKey, previousTimeSec)
    resetTracking()
  } else if (snap.isReplayFile === true && isReplayJump(previousTimeSec, sessionTimeSec)) {
    // The replay file shows another moment now. Nothing to save, it is not live data.
    resetTracking()
  } else if (sessionTimeSec - previousTimeSec > TIME_GAP_SEC) {
    resetMeasurements()
  }
  carNumbers = new Map(snap.cars.map((car) => [car.carIdx, car.carNumber]))
  if (pendingImport) {
    applyImport(pendingImport)
    pendingImport = null
  }

  const liveCars = snap.cars.filter((car) => car.isLive)
  const onTrackCars = liveCars.filter((car) => car.surface !== null)
  timing.update(
    sessionTimeSec,
    onTrackCars.map((car) => ({ carIdx: car.carIdx, lapsCompleted: car.lapsCompleted, lapDistPct: car.lapDistPct }))
  )

  const yellow = isYellow(snap)
  // Under caution or red everybody is slow, after the flag cars cruise.
  const green = isGreenRacing(snap)
  const pitSamples = liveCars.map((car) => ({
    carIdx: car.carIdx,
    classId: car.classId,
    surface: car.surface,
    inPits: inPitArea(car)
  }))
  incidents.update(sessionTimeSec, green, pitSamples)
  fuelUse.update(
    liveCars
      .filter((car) => car.fuel)
      .map((car) => ({
        carIdx: car.carIdx,
        lapsCompleted: car.lapsCompleted,
        inPits: inPitArea(car),
        vePct: car.fuel?.virtualEnergyPct ?? null,
        fuelL: car.fuel?.fuelLevelL ?? null
      })),
    yellow
  )
  pitLoss.update(green, pitSamples)
  onboard.update(sessionTimeSec, liveCars, snap.session.trackLengthM, snap.ownCarIdx, snap.player)
  sectorTiming.setSectorStarts(snap.session.sectorStartPcts)
  sectorTiming.update(
    sessionTimeSec,
    liveCars.map((car) => ({
      carIdx: car.carIdx,
      classId: car.classId,
      inPits: inPit(car),
      bestLapTime: withFallbacks(car).bestLapTime
    }))
  )

  const raceSession = isRaceSession(snap)
  finish.update(raceSession && (state === 'checkered' || state === 'cooldown'), onTrackCars)
  for (const [carIdx, laps] of finish.exportState()) timing.setFinish(carIdx, laps)
  if (state !== 'cooldown') cooldownSinceSec = null
  else cooldownSinceSec ??= sessionTimeSec

  // Cars side by side in the formation swap for a moment, that must not stay until the green flag.
  const beforeStart = raceSession && (state === 'get-in-car' || state === 'warmup' || state === 'parade')
  if (beforeStart && snap.cars.every((car) => car.position > 0)) raceOrder.reset()
  raceOrder.update(
    snap.cars.map((car) => {
      const values = withFallbacks(car)
      return { carIdx: car.carIdx, officialPosition: values.position, distance: car.raceProgress ?? values.lapsCompleted + Math.max(0, car.lapDistPct), finish: finish.get(car.carIdx) }
    })
  )
  battles.track(snap)
  lapHistory.update(
    liveCars.map((car) => ({
      carIdx: car.carIdx,
      lapsCompleted: car.lapsCompleted,
      lastLapTime: car.lastLapTime,
      inPit: inPit(car)
    }))
  )

  const recording = raceSession && (state === 'racing' || state === 'checkered')
  let classPositions: Map<number, { position: number }> | null = null
  const classPosition = (carIdx: number): number | null => {
    classPositions ??= computeClassPositions(snap)
    const position = classPositions.get(carIdx)?.position ?? 0
    return position > 0 ? position : null
  }
  // Same order as in the tower. The official position is from the crossing before, spectators in iRacing
  // have no other. It stays for the start, the order on track is not reliable there.
  const livePositionByCar = useLiveOrder(snap) ? livePositions(snap) : null
  const lapClassPosition = (carIdx: number, lap: number): number | null =>
    (lap > 0 ? livePositionByCar?.get(carIdx)?.classPosition : undefined) ?? classPosition(carIdx)
  stints.update(
    {
      timeSec: sessionTimeSec,
      racing: recording,
      finished: raceSession && state === 'cooldown',
      classPosition,
      stallSec: (carIdx) => pitStall.get(carIdx)
    },
    onTrackCars.map((car) => ({
      carIdx: car.carIdx,
      driverId: car.driverId ?? null,
      driverName: car.driverName,
      lapsCompleted: withFallbacks(car).lapsCompleted,
      lastLapTime: car.lastLapTime,
      inPits: inPit(car)
    }))
  )

  raceHistory.update(
    {
      timeSec: sessionTimeSec,
      recordLaps: recording,
      recordConditions: recording,
      yellow,
      classPosition: lapClassPosition,
      conditions: () => ({
        airTemp: snap.session.airTemp,
        trackTemp: snap.session.trackTemp,
        trackWetness: snap.session.weather?.trackWetness ?? 0,
        rain: snap.session.weather?.rain ?? 0,
        yellow
      })
    },
    onTrackCars.map((car) => ({
      carIdx: car.carIdx,
      driverId: car.driverId ?? null,
      lapsCompleted: withFallbacks(car).lapsCompleted,
      lastLapTime: car.lastLapTime,
      inPits: inPitArea(car)
    }))
  )
  historyTempUnit = snap.session.airTempUnit

  // A stop counts when the car arrives in its pit stall. Cars that already stand there are not counted.
  // After the chequered flag cars drive into the pits to park, that is no stop.
  const stopsCount = state === undefined || state === 'racing'
  for (const car of liveCars) {
    const inStall = car.surface === 'in-pit-stall'
    pitStall.update(car.carIdx, car.surface, inPit(car), sessionTimeSec)
    const wasInStall = wasInStallByCarIdx.get(car.carIdx)
    if (stopsCount && inStall && wasInStall === false) {
      pitStopsByCarIdx.set(car.carIdx, (pitStopsByCarIdx.get(car.carIdx) ?? 0) + 1)
    }
    wasInStallByCarIdx.set(car.carIdx, inStall)
  }

  // Grid = class order at the green flag. Only known if the director ran at that moment.
  if (state === 'racing' && lastSessionState !== undefined && lastSessionState !== 'racing' && raceSession) {
    greenTimeSec = sessionTimeSec
    for (const [carIdx, info] of computeClassPositions(snap)) {
      if (info.position > 0) startClassPositionByCarIdx.set(carIdx, info.position)
    }
  }
  // The order on track at the green flag can be wrong: iRacing counts the laps of the cars
  // before and after the line differently. The official grid replaces it as soon as it is there.
  const grid = state === 'racing' && raceSession ? officialGrid(snap.cars) : null
  if (grid) {
    startClassPositionByCarIdx.clear()
    for (const [carIdx, position] of grid) startClassPositionByCarIdx.set(carIdx, position)
  }
  if (recording && startClassPositionByCarIdx.size === 0) {
    for (const [carIdx, position] of simGrid(snap.cars)) startClassPositionByCarIdx.set(carIdx, position)
  }
  if (state !== undefined) lastSessionState = state
  return ended
}

// iRacing posts the race results in grid order right after the start. They stay the grid
// until the first car completes a lap. LMU has no official results, so null.
export function officialGrid(cars: SimCar[]): Map<number, number> | null {
  const entries = cars.flatMap((car) => (car.official && car.official.position > 0 ? [{ car, official: car.official }] : []))
  if (entries.length === 0 || entries.some(({ official }) => official.lapsCompleted > 0)) return null
  return classGrid(entries.map(({ car, official }) => ({ car, overall: official.position })))
}

// Grid from the sim (LMU), for a director that did not see the start.
export function simGrid(cars: SimCar[]): Map<number, number> {
  return classGrid(cars.flatMap((car) => (car.gridPosition !== undefined ? [{ car, overall: car.gridPosition }] : [])))
}

function classGrid(entries: { car: SimCar; overall: number }[]): Map<number, number> {
  const grid = new Map<number, number>()
  const countByClassId = new Map<number, number>()
  for (const { car } of entries.sort((a, b) => a.overall - b.overall)) {
    const position = (countByClassId.get(car.classId) ?? 0) + 1
    countByClassId.set(car.classId, position)
    grid.set(car.carIdx, position)
  }
  return grid
}

function isYellow(snap: SimSnapshot): boolean {
  const flag = flagKind(snap.session.flags)
  return flag === 'caution' || flag === 'red'
}

function isGreenRacing(snap: SimSnapshot): boolean {
  const flag = flagKind(snap.session.flags)
  return isRaceSession(snap) && snap.session.state === 'racing' && flag !== 'caution' && flag !== 'red' && flag !== 'checkered'
}

function buildPitWindow(snap: SimSnapshot, cars: DirectorCar[], classes: DirectorClass[]): DirectorPitWindow | null {
  const { carIdx, manualLossBySimName, extraSec } = pitWindowRequest
  const car = carIdx === null ? undefined : cars.find((entry) => entry.carIdx === carIdx)
  if (!car || !isGreenRacing(snap)) return null
  const carClass = classes.find((entry) => entry.classId === car.classId)
  const learned = carClass?.pitLossSec ?? null
  const manual = carClass ? manualLossBySimName[carClass.simName] : undefined
  const baseSec = learned ?? manual
  const refLap = referenceLapSec(lapHistory.get(car.carIdx), car.lastLapTime)
  if (baseSec === undefined || refLap === null) return null
  const lossSec = Math.max(0, baseSec + extraSec)
  const result = predictPitWindow(cars, car.carIdx, lossSec, refLap)
  if (!result) return null
  return {
    ...result,
    lossSource: learned !== null ? 'learned' : 'manual',
    ghostLapDistPct: timing.positionAt(car.carIdx, snap.session.sessionTimeSec - lossSec)
  }
}

// Pit loss of a class: learned first, like the pit window.
function classPitLossSec(classes: DirectorClass[], classId: number): number | null {
  const carClass = classes.find((entry) => entry.classId === classId)
  if (!carClass) return null
  return carClass.pitLossSec ?? pitWindowRequest.manualLossBySimName[carClass.simName] ?? null
}

function buildRivals(cars: DirectorCar[], classes: DirectorClass[]): DirectorRival[] {
  const favorite = cars.find((car) => car.carIdx === teamCarRequest.carIdx)
  if (!favorite) return []
  const lossSec = classPitLossSec(classes, favorite.classId)
  return battles.buildRivals().flatMap(({ carIdx, battle }) => {
    const rival = cars.find((car) => car.carIdx === carIdx)
    return rival ? [rivalEntry(carIdx, battle, rival.pitStops, favorite.pitStops, lossSec)] : []
  })
}

// Laps until the energy is gone, whole laps. Before the stint lengths, they do not know the tank.
function energyPitInLaps(car: DirectorCar): number | null {
  const lapsLeft = car.energy?.lapsLeft
  return lapsLeft === null || lapsLeft === undefined ? null : Math.max(0, Math.floor(lapsLeft))
}

function buildTeamCar(snap: SimSnapshot, cars: DirectorCar[]): DirectorTeamCar | null {
  const car = cars.find((entry) => entry.carIdx === teamCarRequest.carIdx)
  if (!car) return null
  const data = stints.get(car.carIdx)
  const { lapsTotal, timeRemainSec } = snap.session
  const nextStop = isRaceSession(snap) ? energyPitInLaps(car) ?? pitInLaps(data, car.stintLaps) : null
  const lapsLeft = raceLapsLeft(lapsTotal ?? null, timeRemainSec, car)
  return {
    carIdx: car.carIdx,
    pitInLaps: nextStop !== null && lapsLeft !== null && nextStop >= lapsLeft ? null : nextStop,
    drivers: teamDrivers(data, teamCarRequest.manualDrivers, car, snap.session.sessionTimeSec)
  }
}

function buildOnboard(snap: SimSnapshot): DirectorOnboard | null {
  const carIdx = snap.camera?.carIdx
  if (carIdx === undefined || snap.pictureTimeSec === null) return null
  // The values match the picture only if it is in the buffer. An online replay further back has none.
  return onboard.build(snap.pictureTimeSec ?? snap.session.sessionTimeSec, carIdx)
}

function buildLiveLap(snap: SimSnapshot, cars: DirectorCar[]): DirectorLiveLap | null {
  const carIdx = liveLapRequest.carIdx ?? snap.camera?.carIdx ?? null
  const car = carIdx === null ? undefined : cars.find((entry) => entry.carIdx === carIdx)
  if (!car || car.status === 'out') return null
  const others = cars.filter((entry) => entry.classId === car.classId && entry.carIdx !== car.carIdx).map((entry) => entry.bestLapTime)
  const lap = sectorTiming.liveLap(snap.session.sessionTimeSec, car.carIdx, liveLapRequest.reference, liveLapRequest.holdSec, others)
  // In a race the order comes from the positions, not the best laps.
  return lap && isRaceSession(snap) ? { ...lap, projectedClassPosition: null } : lap
}

interface Row {
  car: SimCar
  position: number
  overallSortKey: number
  classPosition: number
  progress: number
  lapsCompleted: number
  bestLapTime: number
  lastLapTime: number
  gapToLeaderSec: number
}

function inPit(car: SimCar): boolean {
  return car.onPitRoad === true || car.surface === 'in-pit-stall'
}

// Also counts the pit entry.
function inPitArea(car: SimCar): boolean {
  return inPit(car) || car.surface === 'approaching-pits'
}

function positiveOrInfinity(value: number): number {
  return value > 0 ? value : Infinity
}

function buildDriverGaps(): DirectorDriverGaps | null {
  const focus = battles.focus
  const neighbors = battles.buildNeighbors()
  return focus === null || !neighbors ? null : { carIdx: focus, ...neighbors }
}

// The live order is used until the race result is there. Before the start the sim's positions are right.
function isOut(car: SimCar): boolean {
  return !car.isLive || car.surface === null
}

function hasFinished(car: SimCar): boolean {
  return car.finished ?? finish.get(car.carIdx) !== null
}

// Sims with a finish status per car (LMU) also have the right positions from the chequered flag on.
function useLiveOrder(snap: SimSnapshot): boolean {
  const { state, sessionTimeSec } = snap.session
  if (!isRaceSession(snap)) return false
  if (state === undefined || state === 'racing') return true
  if (snap.cars.some((car) => car.finished !== undefined)) return false
  if (state === 'checkered') return true
  return state === 'cooldown' && cooldownSinceSec !== null && sessionTimeSec - cooldownSinceSec < OFFICIAL_RESULT_DELAY_SEC
}

// Overall and class position per car from the live race order.
function livePositions(snap: SimSnapshot): Map<number, { position: number; classPosition: number }> {
  const classById = new Map(snap.cars.map((car) => [car.carIdx, car.classId]))
  const classCounts = new Map<number, number>()
  const result = new Map<number, { position: number; classPosition: number }>()
  raceOrder.get().forEach((carIdx, index) => {
    const classId = classById.get(carIdx)
    if (classId === undefined) return
    const classPosition = (classCounts.get(classId) ?? 0) + 1
    classCounts.set(classId, classPosition)
    result.set(carIdx, { position: index + 1, classPosition })
  })
  return result
}

// iRacing has no lap estimate in timed races (SessionLapsRemainEx stays 32767), so lap races only.
export function lapsToGo(isRace: boolean, state: string | undefined, lapsTotal: number | null, leaderLap: number): number | null {
  if (!isRace || state !== 'racing' || lapsTotal === null || lapsTotal <= 0 || leaderLap < 1) return null
  return Math.max(0, lapsTotal - leaderLap + 1)
}

function pitLossOf(classId: number): { pitLossSec: number | null; pitLossSamples: number } {
  const info = pitLoss.get(classId)
  return { pitLossSec: info.lossSec, pitLossSamples: info.samples }
}

// Frame for the broadcast graphics at the moment of the picture. Returns the live frame when they match.
export function buildDisplayFrame(live: DirectorFrame, snap: SimSnapshot): DirectorFrame {
  // A replay file moves the data with the picture already.
  if (snap.isReplayFile === true) return live
  replayRecorder.record(live)
  return replayRecorder.displayFrame(live, snap.pictureTimeSec)
}

export function buildDirectorFrame(snap: SimSnapshot): DirectorFrame {
  const isRace = isRaceSession(snap)
  const sinceGreenSec = greenTimeSec !== null ? Math.max(0, snap.session.sessionTimeSec - greenTimeSec) : null
  const elapsedSec =
    isRace && snap.session.state === 'racing'
      ? raceElapsed(snap.session.timeTotalSec ?? null, snap.session.timeRemainSec, sinceGreenSec)
      : null
  // Series without push-to-pass report 0 for all cars (IndyCar on ovals).
  const hasP2p = isRace && snap.cars.some((car) => (car.p2p?.count ?? -1) > 0)
  const live = useLiveOrder(snap) ? livePositions(snap) : null
  const classPositions = computeClassPositions(snap)
  const names = new Map(
    snap.cars.map((car) => [
      car.carIdx,
      car.driverName || car.teamName || `Driver #${car.carIdx}`
    ])
  )
  const codes = assignDriverCodes([...names].map(([carIdx, name]) => ({ carIdx, name })))

  const rows: Row[] = snap.cars.map((car) => {
    const values = withFallbacks(car)
    return {
      car,
      position: live?.get(car.carIdx)?.position ?? values.position,
      overallSortKey: isRace
        ? positiveOrInfinity(live?.get(car.carIdx)?.position ?? values.position)
        : positiveOrInfinity(values.bestLapTime),
      classPosition: live?.get(car.carIdx)?.classPosition ?? classPositions.get(car.carIdx)?.position ?? 0,
      progress: raceProgress(car),
      lapsCompleted: values.lapsCompleted,
      bestLapTime: values.bestLapTime,
      lastLapTime: values.lastLapTime,
      gapToLeaderSec: values.gapToLeaderSec
    }
  })

  const finishLaps = (row: Row): number | null =>
    hasFinished(row.car) ? (finish.get(row.car.carIdx)?.laps ?? row.lapsCompleted) : null

  const rowsByClass = groupBy(rows, (row) => row.car.classId)

  battles.setNeighbors({ ahead: null, behind: null })
  const carsByIdx = new Map<number, DirectorCar>()
  const classes: DirectorClass[] = []

  for (const [classId, classRows] of rowsByClass) {
    classRows.sort((a, b) => positiveOrInfinity(a.classPosition) - positiveOrInfinity(b.classPosition))
    const leader = classRows[0]
    const classBest = Math.min(...classRows.map((row) => positiveOrInfinity(row.bestLapTime)))

    const focusIndex = classRows.findIndex((row) => row.car.carIdx === battles.focus)
    if (focusIndex >= 0) {
      battles.setNeighbors({
        ahead: classRows[focusIndex - 1]?.car.carIdx ?? null,
        behind: classRows[focusIndex + 1]?.car.carIdx ?? null
      })
    }

    classRows.forEach((row, index) => {
      const ahead = index > 0 ? classRows[index - 1] : null
      const { car } = row
      const timeGap = (other: Row | null): number | null => {
        if (!other || other === row) return null
        if (isRace) {
          if (row.classPosition <= 0) return null
          // Measured gap first. The sim's gap to the leader covers the time before the first crossings.
          // A car can be a nose in front before the overtake counts, that shows as 0.
          const measured = timing.gap(car.carIdx, other.car.carIdx)
          if (measured !== null) return Math.max(0, measured)
          if ((timing.lead(car.carIdx, other.car.carIdx) ?? -1) >= 0) return 0
          if (row.gapToLeaderSec < 0 || other.gapToLeaderSec < 0) return null
          return Math.max(0, row.gapToLeaderSec - other.gapToLeaderSec)
        }
        return row.bestLapTime > 0 && other.bestLapTime > 0 ? row.bestLapTime - other.bestLapTime : null
      }
      // At the finish only whole laps count, not where the car is after the line.
      const lapsDown = (other: Row | null): number => {
        if (!isRace || !other) return 0
        const otherLaps = finishLaps(other)
        const ownLaps = finishLaps(row) ?? (otherLaps !== null && isOut(car) ? row.lapsCompleted : row.progress)
        return Math.max(0, Math.floor((otherLaps ?? other.progress) - ownLaps))
      }

      const intervalSec = timeGap(ahead)
      if (isRace) intervalTrends.sample(car.carIdx, ahead?.car.carIdx ?? null, row.lapsCompleted, intervalSec)

      carsByIdx.set(car.carIdx, {
        carIdx: car.carIdx,
        driverId: car.driverId ?? null,
        code: codes.get(car.carIdx) ?? '???',
        name: names.get(car.carIdx) ?? '',
        teamName: car.teamName,
        carNumber: car.carNumber,
        carName: car.carName,
        classId,
        className: car.className,
        classColorHex: car.classColorHex,
        manufacturerLogoKey: manufacturerLogoKey(car.carName, snap.sim),
        flagIsoCode: car.flagIsoCode,
        iRating: car.iRating,
        licString: car.licString,
        licColorHex: car.licColorHex,
        position: row.position,
        classPosition: row.classPosition,
        startClassPosition: startClassPositionByCarIdx.get(car.carIdx) ?? null,
        lapsCompleted: row.lapsCompleted,
        lapDistPct: car.lapDistPct,
        gapToClassLeaderSec: timeGap(leader),
        intervalSec,
        intervalTrendPerLapSec: isRace ? intervalTrends.trend(car.carIdx, battles.trendLapCount) : null,
        lapsDownToLeader: lapsDown(leader),
        lapsDownToAhead: lapsDown(ahead),
        lastLapTime: row.lastLapTime,
        bestLapTime: row.bestLapTime,
        isClassFastestLap: row.bestLapTime > 0 && row.bestLapTime === classBest,
        avgLapTime: avgLapTimeSec(car.driverId),
        stintLaps: stintLaps(car.carIdx, row.lapsCompleted),
        ...stints.summary(car.carIdx, snap.session.sessionTimeSec),
        status: isOut(car) ? 'out' : inPit(car) ? 'pit' : 'running',
        finished: isRace && hasFinished(car),
        pitStops: car.pitStops ?? pitStopsByCarIdx.get(car.carIdx) ?? 0,
        lastStallSec: pitStall.get(car.carIdx),
        incident: incidents.get(car.carIdx),
        sectors: sectorTiming.sectors(car.carIdx),
        tireCompound: car.tireCompound ?? -1,
        tireCompoundName: car.tireCompoundName?.trim() || null,
        p2p: hasP2p && car.p2p && car.p2p.count >= 0 ? { remainingSec: car.p2p.count, active: car.p2p.active } : null,
        worldPos: car.worldPos ?? null,
        energy: fuelUse.get(car.carIdx)
      })
    })

    classes.push({
      classId,
      className: leader?.car.className ?? '?',
      simName: leader?.car.className ?? '?',
      colorHex: leader?.car.classColorHex ?? '#ffffff',
      carCount: classRows.length,
      strengthOfField: computeStrengthOfField(classRows.map((row) => row.car.iRating)),
      ...pitLossOf(classId),
      bestSectors: sectorTiming.classBest(classId),
      idealLapSec: sectorTiming.idealLap(classId)
    })
  }

  classes.sort((a, b) => (b.strengthOfField ?? 0) - (a.strengthOfField ?? 0))
  const cars = rows
    .sort((a, b) => a.overallSortKey - b.overallSortKey || b.progress - a.progress)
    .map((row) => carsByIdx.get(row.car.carIdx)!)

  const leader = rows[0]?.car
  const { session } = snap
  const battle = battles.buildPair()
  historyCarIdxs = resolveHistoryCars(
    historyRequest,
    cars,
    classes.map((entry) => entry.classId)
  )
  return {
    sim: snap.sim,
    session: {
      sessionNum: session.sessionNum,
      sessionKey: session.sessionKey,
      eventKey: session.eventKey,
      timeSec: session.sessionTimeSec,
      type: session.sessionType,
      isRace,
      isTeamRace: session.isTeamRace ?? null,
      driverRules: session.driverRules ?? null,
      trackId: session.trackId,
      trackName: session.trackName,
      state: session.state ?? null,
      leaderLap: isRace && leader ? leader.lap : 0,
      lapsTotal: session.lapsTotal ?? null,
      lapsToGo: lapsToGo(isRace, session.state, session.lapsTotal ?? null, leader?.lap ?? 0),
      raceElapsedSec: elapsedSec,
      timeRemainSec: session.timeRemainSec,
      timeTotalSec: sessionTotalSec(session, elapsedSec),
      timeOfDaySec: session.timeOfDaySec ?? null,
      sun: buildSunTimes(session),
      flags: session.flags,
      trackConfig: session.trackInfo?.configName ?? '',
      trackLocation: [session.trackInfo?.city, session.trackInfo?.country].filter(Boolean).join(', '),
      trackLengthKm: session.trackLengthM > 0 ? session.trackLengthM / 1000 : null,
      turns: session.trackInfo?.turns ?? null,
      airTemp: session.airTemp,
      trackTemp: session.trackTemp,
      tempUnit: session.airTempUnit,
      weather: session.weather ?? null
    },
    classes,
    cars,
    camera: snap.camera ? cameraGroup.update(snap.camera) : null,
    isDriving: snap.isDriving,
    isReplay: snap.isReplay === true,
    trackingEpoch,
    radioCarIdx: snap.radioCarIdx ?? -1,
    simUiHidden: snap.simUiHidden ?? null,
    battle,
    driverGaps: buildDriverGaps(),
    pairLaps: battle
      ? [battle.aheadCarIdx, battle.behindCarIdx].map((carIdx) => ({ carIdx, laps: lapHistory.get(carIdx) }))
      : null,
    pitWindow: buildPitWindow(snap, cars, classes),
    liveLap: buildLiveLap(snap, cars),
    onboard: buildOnboard(snap),
    historyCarIdxs,
    sync: { mode: 'live', pictureTimeSec: null },
    rivals: buildRivals(cars, classes),
    teamCar: buildTeamCar(snap, cars),
    pace: isRace
      ? buildPace(
          snap.cars.flatMap((car) => (car.isLive && car.pace ? [{ carIdx: car.carIdx, ...car.pace }] : [])),
          snap.session.state === 'racing'
        )
      : null
  }
}
