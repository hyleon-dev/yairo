import {
  HISTORY_MAX_CARS,
  type DirectorConditionsSample,
  type DirectorHistoryLap,
  type HistoryCarsRequest
} from '../../../shared/director'

interface ChartCar {
  carIdx: number
  classId: number
  classPosition: number
}

// Cars of the history charts: picked by hand, else the favorite with its class neighbors,
// else the battle pair, else the top of the main class.
export function resolveHistoryCars(request: HistoryCarsRequest, cars: ChartCar[], classIds: number[]): number[] {
  const known = new Set(cars.map((car) => car.carIdx))
  if (request.carIdxs !== null && request.carIdxs.length > 0) {
    return request.carIdxs.filter((carIdx) => known.has(carIdx)).slice(0, HISTORY_MAX_CARS)
  }
  const ranked = (classId: number) =>
    cars.filter((car) => car.classId === classId && car.classPosition > 0).sort((a, b) => a.classPosition - b.classPosition)
  const favorite = cars.find((car) => car.carIdx === request.favoriteCarIdx)
  if (favorite) {
    const field = ranked(favorite.classId)
    const index = field.findIndex((car) => car.carIdx === favorite.carIdx)
    if (index < 0) return [favorite.carIdx]
    const size = HISTORY_MAX_CARS - 1
    const start = Math.max(0, Math.min(index - Math.floor(size / 2), field.length - size))
    const neighbors = field.slice(start, start + size).map((car) => car.carIdx)
    return [favorite.carIdx, ...neighbors.filter((carIdx) => carIdx !== favorite.carIdx)]
  }
  if (request.battle && request.battle.every((carIdx) => known.has(carIdx))) return [...request.battle]
  const classId = request.classId !== null && classIds.includes(request.classId) ? request.classId : classIds[0]
  return classId === undefined ? [] : ranked(classId).slice(0, 5).map((car) => car.carIdx)
}

export interface RaceHistoryContext {
  timeSec: number
  // Laps count while racing or under the chequered flag of a race.
  recordLaps: boolean
  // Conditions count during the whole race session, cautions included.
  recordConditions: boolean
  // Caution or red flag right now.
  yellow: boolean
  classPosition: (carIdx: number, lap: number) => number | null
  conditions: () => Omit<DirectorConditionsSample, 'timeSec'>
}

export interface RaceHistorySample {
  carIdx: number
  driverId: number | null
  lapsCompleted: number
  lastLapTime: number
  inPits: boolean
}

// Compact form for the saved session: [lap, timeSec, classPosition, lapTimeSec, flags, driverId].
type SavedLap = [number, number, number, number | null, number, number | null]

export interface RaceHistoryState {
  laps: [carIdx: number, laps: SavedLap[]][]
  conditions: DirectorConditionsSample[]
}

interface CarState {
  laps: DirectorHistoryLap[]
  lapsCompleted: number
  lastLapTime: number
  pit: boolean
  yellow: boolean
  version: number
  // Lap time that came before the lap counter.
  earlyLapTime: { value: number; timeSec: number } | null
}

export const MAX_HISTORY_LAPS = 3000
export const MAX_CONDITIONS = 2000
const CONDITIONS_INTERVAL_SEC = 60
// The sim can report the lap time some ticks after the lap counter.
const LAP_TIME_WAIT_SEC = 5

const PIT_FLAG = 1
const YELLOW_FLAG = 2

// Lap by lap history of each car and the conditions per minute over the whole race (race-history.md).
export class RaceHistory {
  private cars = new Map<number, CarState>()
  private conditions: DirectorConditionsSample[] = []
  private conditionsVersion = 0
  private lastConditionsSec = -Infinity

  reset(): void {
    this.cars.clear()
    this.conditions = []
    this.conditionsVersion++
    this.lastConditionsSec = -Infinity
  }

  update(context: RaceHistoryContext, samples: RaceHistorySample[]): void {
    for (const sample of samples) this.updateCar(context, sample)
    if (context.recordConditions && context.timeSec - this.lastConditionsSec >= CONDITIONS_INTERVAL_SEC) {
      this.lastConditionsSec = context.timeSec
      this.conditions.push({ timeSec: context.timeSec, ...context.conditions() })
      if (this.conditions.length > MAX_CONDITIONS) this.conditions.shift()
      this.conditionsVersion++
    }
  }

  private updateCar(context: RaceHistoryContext, sample: RaceHistorySample): void {
    let car = this.cars.get(sample.carIdx)
    if (!car) {
      car = {
        laps: [],
        lapsCompleted: sample.lapsCompleted,
        lastLapTime: sample.lastLapTime,
        pit: sample.inPits,
        yellow: context.yellow,
        version: 0,
        earlyLapTime: null
      }
      this.cars.set(sample.carIdx, car)
      return
    }
    car.pit ||= sample.inPits
    car.yellow ||= context.yellow

    if (sample.lapsCompleted > car.lapsCompleted && context.recordLaps) {
      const position = context.classPosition(sample.carIdx, sample.lapsCompleted)
      if (position !== null) {
        const early = car.earlyLapTime
        car.laps.push({
          lap: sample.lapsCompleted,
          timeSec: context.timeSec,
          classPosition: position,
          lapTimeSec: early && context.timeSec - early.timeSec <= LAP_TIME_WAIT_SEC ? early.value : null,
          pit: car.pit,
          yellow: car.yellow,
          driverId: sample.driverId
        })
        if (car.laps.length > MAX_HISTORY_LAPS) car.laps.shift()
        car.version++
      }
      car.pit = sample.inPits
      car.yellow = context.yellow
      car.earlyLapTime = null
    }
    if (sample.lapsCompleted !== car.lapsCompleted) car.lapsCompleted = sample.lapsCompleted

    if (sample.lastLapTime > 0 && sample.lastLapTime !== car.lastLapTime) {
      const last = car.laps[car.laps.length - 1]
      if (last && last.lapTimeSec === null && context.timeSec - last.timeSec <= LAP_TIME_WAIT_SEC) {
        last.lapTimeSec = sample.lastLapTime
        car.version++
      } else {
        car.earlyLapTime = { value: sample.lastLapTime, timeSec: context.timeSec }
      }
    }
    car.lastLapTime = sample.lastLapTime
  }

  laps(carIdx: number): DirectorHistoryLap[] {
    return this.cars.get(carIdx)?.laps ?? []
  }

  allConditions(): DirectorConditionsSample[] {
    return this.conditions
  }

  // Changes whenever the laps of one of the cars or the conditions change.
  version(carIdxs: number[]): string {
    return [this.conditionsVersion, ...carIdxs.map((carIdx) => this.cars.get(carIdx)?.version ?? 0)].join(':')
  }

  exportState(): RaceHistoryState {
    return {
      laps: [...this.cars].map(([carIdx, car]) => [
        carIdx,
        car.laps.map((lap): SavedLap => [
          lap.lap,
          lap.timeSec,
          lap.classPosition,
          lap.lapTimeSec,
          (lap.pit ? PIT_FLAG : 0) | (lap.yellow ? YELLOW_FLAG : 0),
          lap.driverId
        ])
      ]),
      conditions: this.conditions.map((sample) => ({ ...sample }))
    }
  }

  // Saved laps go before the laps recorded since the start, only for cars that keep their car number.
  importState(state: RaceHistoryState, keep: (carIdx: number) => boolean): void {
    for (const [carIdx, saved] of state.laps) {
      if (!keep(carIdx) || !Array.isArray(saved)) continue
      const laps = saved.map(
        ([lap, timeSec, classPosition, lapTimeSec, flags, driverId]): DirectorHistoryLap => ({
          lap,
          timeSec,
          classPosition,
          lapTimeSec,
          pit: (flags & PIT_FLAG) !== 0,
          yellow: (flags & YELLOW_FLAG) !== 0,
          driverId
        })
      )
      const car = this.cars.get(carIdx)
      if (!car) {
        const last = laps[laps.length - 1]
        this.cars.set(carIdx, {
          laps,
          lapsCompleted: last?.lap ?? 0,
          lastLapTime: last?.lapTimeSec ?? 0,
          pit: false,
          yellow: false,
          version: 1,
          earlyLapTime: null
        })
        continue
      }
      const firstLive = car.laps[0]?.lap ?? Infinity
      car.laps = [...laps.filter((lap) => lap.lap < firstLive), ...car.laps].slice(-MAX_HISTORY_LAPS)
      car.version++
    }
    if (Array.isArray(state.conditions)) {
      const firstLive = this.conditions[0]?.timeSec ?? Infinity
      this.conditions = [...state.conditions.filter((sample) => sample.timeSec < firstLive), ...this.conditions].slice(
        -MAX_CONDITIONS
      )
      const last = this.conditions[this.conditions.length - 1]
      if (last) this.lastConditionsSec = Math.max(this.lastConditionsSec, last.timeSec)
      this.conditionsVersion++
    }
  }
}
