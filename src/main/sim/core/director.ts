import { manufacturerLogoKey } from '../../manufacturerLogos'
import type {
  BattlePair,
  DirectorCar,
  DirectorClass,
  DirectorDriverGaps,
  DirectorFrame
} from '../../../shared/director'
import type { SimCar, SimSnapshot } from '../snapshot'
import { assignDriverCodes } from './driverCodes'
import { displayDriverName } from './driverNames'
import { computeClassPositions, computeStrengthOfField, isRaceSession } from './standings'
import { BattleTracker } from './battles'
import { LiveRaceOrder } from './raceOrder'
import { TimingLoops } from './timingLoops'
import { LapHistory } from './lapHistory'
import { avgLapTimeSec, stintLaps } from './tracking'

// Only runs while the TV director mode is active (see simWorker.ts).

const pitStopsByCarIdx = new Map<number, number>()
const wasInStallByCarIdx = new Map<number, boolean>()
const startClassPositionByCarIdx = new Map<number, number>()
let trackedSessionNum: number | null = null
let lastSessionState: string | undefined
const timing = new TimingLoops()
const lapHistory = new LapHistory()

const raceOrder = new LiveRaceOrder(timing)
const battles = new BattleTracker(timing, raceOrder)

export function setBattles(pair: BattlePair | null, focusCarIdx: number | null, trendLaps: number): void {
  battles.configure(pair, focusCarIdx, trendLaps)
}

// Runs every tick, so short state changes are not missed between two frames.
export function updateDirectorTracking(snap: SimSnapshot): void {
  const { sessionNum, state } = snap.session
  if (trackedSessionNum !== sessionNum) {
    pitStopsByCarIdx.clear()
    wasInStallByCarIdx.clear()
    startClassPositionByCarIdx.clear()
    lastSessionState = undefined
    timing.reset()
    raceOrder.reset()
    battles.reset()
    lapHistory.reset()
    trackedSessionNum = sessionNum
  }

  timing.update(
    snap.session.sessionTimeSec,
    snap.cars
      .filter((car) => car.isLive && car.surface !== null)
      .map((car) => ({ carIdx: car.carIdx, lapsCompleted: car.lapsCompleted, lapDistPct: car.lapDistPct }))
  )

  raceOrder.update(
    snap.cars.map((car) => ({
      carIdx: car.carIdx,
      officialPosition: withFallbacks(car).position,
      distance: withFallbacks(car).lapsCompleted + Math.max(0, car.lapDistPct)
    }))
  )
  battles.track(snap)
  lapHistory.update(
    snap.cars
      .filter((car) => car.isLive)
      .map((car) => ({
        carIdx: car.carIdx,
        lapsCompleted: car.lapsCompleted,
        lastLapTime: car.lastLapTime,
        inPit: car.onPitRoad === true || car.surface === 'in-pit-stall'
      }))
  )

  // A stop counts when the car arrives in its pit stall. Cars that already stand there are not counted.
  // After the chequered flag cars drive into the pits to park, that is no stop.
  const stopsCount = state === undefined || state === 'racing'
  for (const car of snap.cars) {
    if (!car.isLive) continue
    const inStall = car.surface === 'in-pit-stall'
    const wasInStall = wasInStallByCarIdx.get(car.carIdx)
    if (stopsCount && inStall && wasInStall === false) {
      pitStopsByCarIdx.set(car.carIdx, (pitStopsByCarIdx.get(car.carIdx) ?? 0) + 1)
    }
    wasInStallByCarIdx.set(car.carIdx, inStall)
  }

  // Grid = class order at the green flag. Only known if the director ran at that moment.
  if (state === 'racing' && lastSessionState !== undefined && lastSessionState !== 'racing' && isRaceSession(snap)) {
    for (const [carIdx, info] of computeClassPositions(snap)) {
      if (info.position > 0) startClassPositionByCarIdx.set(carIdx, info.position)
    }
  }
  if (state !== undefined) lastSessionState = state
}

// Seconds `behindIdx` is behind `aheadIdx`, null if not measured yet. For the battle graphic.
export function measuredGap(behindIdx: number, aheadIdx: number): number | null {
  return timing.gap(behindIdx, aheadIdx)
}

interface Row {
  car: SimCar
  position: number
  overallSortKey: number
  classPosition: number
  progress: number
  bestLapTime: number
  lastLapTime: number
}

function withFallbacks(car: SimCar): { position: number; lapsCompleted: number; bestLapTime: number; lastLapTime: number } {
  const official = car.official
  return {
    position: car.position > 0 ? car.position : (official?.position ?? 0),
    lapsCompleted: car.lapsCompleted > 0 ? car.lapsCompleted : (official?.lapsCompleted ?? car.lapsCompleted),
    bestLapTime: car.bestLapTime > 0 ? car.bestLapTime : (official?.bestLapTime ?? car.bestLapTime),
    lastLapTime: car.lastLapTime > 0 ? car.lastLapTime : (official?.lastLapTime ?? car.lastLapTime)
  }
}

function positiveOrInfinity(value: number): number {
  return value > 0 ? value : Infinity
}

function buildDriverGaps(): DirectorDriverGaps | null {
  const focus = battles.focus
  const neighbors = battles.buildNeighbors()
  return focus === null || !neighbors ? null : { carIdx: focus, ...neighbors }
}

// The live order is used while the race runs. Before the start and after the
// chequered flag the sim's positions are right (finish order, cool-down lap).
function useLiveOrder(snap: SimSnapshot): boolean {
  const { state } = snap.session
  return isRaceSession(snap) && (state === undefined || state === 'racing')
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

export function buildDirectorFrame(snap: SimSnapshot): DirectorFrame {
  const isRace = isRaceSession(snap)
  const live = useLiveOrder(snap) ? livePositions(snap) : null
  const classPositions = computeClassPositions(snap)
  const names = new Map(
    snap.cars.map((car) => [
      car.carIdx,
      displayDriverName(car.carIdx, snap.ownCarIdx, car.driverName || car.teamName || `Driver #${car.carIdx}`)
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
      progress: values.lapsCompleted + car.lapDistPct,
      bestLapTime: values.bestLapTime,
      lastLapTime: values.lastLapTime
    }
  })

  const rowsByClass = new Map<number, Row[]>()
  for (const row of rows) {
    const list = rowsByClass.get(row.car.classId) ?? []
    list.push(row)
    rowsByClass.set(row.car.classId, list)
  }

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
          if (timing.lead(car.carIdx, other.car.carIdx) !== null) return 0
          return Math.max(0, car.gapToLeaderSec - other.car.gapToLeaderSec)
        }
        return row.bestLapTime > 0 && other.bestLapTime > 0 ? row.bestLapTime - other.bestLapTime : null
      }
      const lapsDown = (other: Row | null): number =>
        isRace && other ? Math.max(0, Math.floor(other.progress - row.progress)) : 0

      const inPit = car.onPitRoad === true || car.surface === 'in-pit-stall'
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
        lapsCompleted: withFallbacks(car).lapsCompleted,
        lapDistPct: car.lapDistPct,
        gapToClassLeaderSec: timeGap(leader),
        intervalSec: timeGap(ahead),
        lapsDownToLeader: lapsDown(leader),
        lapsDownToAhead: lapsDown(ahead),
        lastLapTime: row.lastLapTime,
        bestLapTime: row.bestLapTime,
        isClassFastestLap: row.bestLapTime > 0 && row.bestLapTime === classBest,
        avgLapTime: avgLapTimeSec(car.driverId),
        stintLaps: stintLaps(car.carIdx, withFallbacks(car).lapsCompleted),
        status: !car.isLive || car.surface === null ? 'out' : inPit ? 'pit' : 'running',
        pitStops: car.pitStops ?? pitStopsByCarIdx.get(car.carIdx) ?? 0,
        tireCompound: car.tireCompound ?? -1,
        worldPos: car.worldPos ?? null
      })
    })

    classes.push({
      classId,
      className: leader?.car.className ?? '?',
      simName: leader?.car.className ?? '?',
      colorHex: leader?.car.classColorHex ?? '#ffffff',
      carCount: classRows.length,
      strengthOfField: computeStrengthOfField(classRows.map((row) => row.car.iRating))
    })
  }

  classes.sort((a, b) => (b.strengthOfField ?? 0) - (a.strengthOfField ?? 0))
  const cars = rows
    .sort((a, b) => a.overallSortKey - b.overallSortKey || b.progress - a.progress)
    .map((row) => carsByIdx.get(row.car.carIdx)!)

  const leader = rows[0]?.car
  const { session } = snap
  const battle = battles.buildPair()
  return {
    sim: snap.sim,
    session: {
      sessionNum: session.sessionNum,
      timeSec: session.sessionTimeSec,
      type: session.sessionType,
      isRace,
      trackId: session.trackId,
      trackName: session.trackName,
      state: session.state ?? null,
      leaderLap: isRace && leader ? leader.lap : 0,
      lapsTotal: session.lapsTotal ?? null,
      timeRemainSec: session.timeRemainSec,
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
    camera: snap.camera ?? null,
    isDriving: snap.isDriving,
    isReplay: snap.isReplay === true,
    radioCarIdx: snap.radioCarIdx ?? -1,
    battle,
    driverGaps: buildDriverGaps(),
    pairLaps: battle
      ? [battle.aheadCarIdx, battle.behindCarIdx].map((carIdx) => ({ carIdx, laps: lapHistory.get(carIdx) }))
      : null
  }
}
