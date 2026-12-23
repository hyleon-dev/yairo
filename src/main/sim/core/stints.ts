import type { DirectorCarStints, DirectorStint, DirectorStintDriver } from '../../../shared/director'

// Stints and drive times per car (dev-docs/tv-director-features/driver-stints.md).

// The driver in the session info can change a while after the pit exit. Until then it still belongs to the stop.
const LATE_DRIVER_CHANGE_SEC = 60

export interface StintSample {
  carIdx: number
  driverId: number | null
  driverName: string
  lapsCompleted: number
  lastLapTime: number
  // Pit lane or pit stall.
  inPits: boolean
}

export interface StintContext {
  timeSec: number
  // Race running (green, caution or chequered flag). Stints only count then.
  racing: boolean
  // Session over: running stints end.
  finished: boolean
  classPosition(carIdx: number): number | null
  stallSec(carIdx: number): number | null
}

interface RunningStats {
  lapSum: number
  lapCount: number
  firstLapDone: boolean
}

interface CarState {
  stints: DirectorStint[]
  stats: RunningStats
  inPits: boolean
  lapsCompleted: number
  driverId: number | null
  pitEntrySec: number | null
  driverChanges: number
}

export interface StintState {
  cars: [carIdx: number, stints: DirectorStint[], driverChanges: number][]
}

export class StintTracker {
  private cars = new Map<number, CarState>()
  // undefined = not seen yet. A start seen live makes complete first stints.
  private wasRacing: boolean | undefined
  private versions = new Map<number, number>()

  reset(): void {
    this.cars.clear()
    this.versions.clear()
    this.wasRacing = undefined
  }

  update(context: StintContext, samples: StintSample[]): void {
    const startSeen = context.racing && this.wasRacing === false
    this.wasRacing = context.racing
    for (const sample of samples) this.updateCar(context, sample, startSeen)
  }

  // Changes whenever the stints of the car change, so they are only sent then.
  version(carIdx: number): number {
    return this.versions.get(carIdx) ?? 0
  }

  get(carIdx: number): DirectorCarStints {
    const stints = this.cars.get(carIdx)?.stints ?? []
    return { carIdx, stints: stints.map((stint) => ({ ...stint })), drivers: drivers(stints) }
  }

  summary(carIdx: number, timeSec: number): { stintSec: number | null; stintCount: number; driverChanges: number } {
    const car = this.cars.get(carIdx)
    const last = car ? runningStint(car.stints) : null
    return {
      stintSec: last ? Math.max(0, timeSec - last.startTimeSec) : null,
      stintCount: car?.stints.length ?? 0,
      driverChanges: car?.driverChanges ?? 0
    }
  }

  exportState(): StintState {
    return { cars: [...this.cars].map(([carIdx, car]) => [carIdx, car.stints, car.driverChanges]) }
  }

  // keep: the car slot still holds the same car. A restored running stint keeps going.
  importState(state: StintState, keep: (carIdx: number) => boolean): void {
    if (!Array.isArray(state?.cars)) return
    for (const entry of state.cars) {
      if (!Array.isArray(entry)) continue
      const [carIdx, stints, driverChanges] = entry
      if (typeof carIdx !== 'number' || !Array.isArray(stints) || !keep(carIdx)) continue
      const last = stints[stints.length - 1]
      // The lap average of a restored running stint continues from its values.
      const counted = last?.avgLapSec != null ? Math.max(0, last.laps - 1) : 0
      this.cars.set(carIdx, {
        stints,
        stats: { lapSum: (last?.avgLapSec ?? 0) * counted, lapCount: counted, firstLapDone: true },
        inPits: false,
        lapsCompleted: last ? (last.endLap ?? last.startLap + last.laps) : 0,
        driverId: last?.driverId ?? null,
        pitEntrySec: null,
        driverChanges: typeof driverChanges === 'number' ? driverChanges : 0
      })
      this.bump(carIdx)
    }
  }

  private updateCar(context: StintContext, sample: StintSample, startSeen: boolean): void {
    const { timeSec } = context
    let car = this.cars.get(sample.carIdx)
    if (!car) {
      if (!context.racing) return
      car = {
        stints: [],
        stats: { lapSum: 0, lapCount: 0, firstLapDone: false },
        inPits: sample.inPits,
        lapsCompleted: sample.lapsCompleted,
        driverId: sample.driverId,
        pitEntrySec: null,
        driverChanges: 0
      }
      this.cars.set(sample.carIdx, car)
      // Cars in the pits start their first stint at the pit exit.
      if (!sample.inPits) this.startStint(context, car, sample, !startSeen)
      return
    }

    const running = runningStint(car.stints)
    if (running && context.finished) {
      this.endStint(context, car, sample)
    } else if (!sample.inPits && car.inPits && context.racing && !context.finished) {
      const last = car.stints[car.stints.length - 1]
      if (last && last.endTimeSec !== null) {
        last.pitLaneSec = car.pitEntrySec === null ? null : timeSec - car.pitEntrySec
        last.stallSec = context.stallSec(sample.carIdx)
      }
      this.startStint(context, car, sample, false)
    } else if (sample.inPits && !car.inPits && running) {
      this.endStint(context, car, sample)
      car.pitEntrySec = timeSec
    } else if (running && sample.lapsCompleted > car.lapsCompleted && !sample.inPits) {
      running.laps += sample.lapsCompleted - car.lapsCompleted
      if (car.stats.firstLapDone && sample.lastLapTime > 0) {
        car.stats.lapSum += sample.lastLapTime
        car.stats.lapCount++
        running.avgLapSec = car.stats.lapSum / car.stats.lapCount
        running.bestLapSec = Math.min(running.bestLapSec ?? Infinity, sample.lastLapTime)
      }
      car.stats.firstLapDone = true
      this.bump(sample.carIdx)
    }

    if (sample.driverId !== car.driverId && sample.driverId !== null) {
      if (car.driverId !== null) car.driverChanges++
      const current = runningStint(car.stints)
      if (current && !sample.inPits) {
        if (timeSec - current.startTimeSec <= LATE_DRIVER_CHANGE_SEC) {
          current.driverId = sample.driverId
          current.driverName = sample.driverName
        } else {
          // Change without a pit visit seen, e.g. the director missed the stop.
          this.endStint(context, car, sample)
          this.startStint(context, car, sample, false)
        }
      }
      this.bump(sample.carIdx)
    }

    car.inPits = sample.inPits
    car.lapsCompleted = sample.lapsCompleted
    if (sample.driverId !== null) car.driverId = sample.driverId
  }

  private startStint(context: StintContext, car: CarState, sample: StintSample, incomplete: boolean): void {
    car.stints.push({
      driverId: sample.driverId,
      driverName: sample.driverName,
      startLap: sample.lapsCompleted,
      endLap: null,
      startTimeSec: context.timeSec,
      endTimeSec: null,
      startClassPosition: incomplete ? null : context.classPosition(sample.carIdx),
      endClassPosition: null,
      laps: 0,
      avgLapSec: null,
      bestLapSec: null,
      pitLaneSec: null,
      stallSec: null,
      incomplete
    })
    car.stats = { lapSum: 0, lapCount: 0, firstLapDone: false }
    car.pitEntrySec = null
    this.bump(sample.carIdx)
  }

  private endStint(context: StintContext, car: CarState, sample: StintSample): void {
    const running = car.stints[car.stints.length - 1]
    if (!running || running.endTimeSec !== null) return
    running.endLap = sample.lapsCompleted
    running.endTimeSec = context.timeSec
    running.endClassPosition = context.classPosition(sample.carIdx)
    this.bump(sample.carIdx)
  }

  private bump(carIdx: number): void {
    this.versions.set(carIdx, this.version(carIdx) + 1)
  }
}

function runningStint(stints: DirectorStint[]): DirectorStint | null {
  const last = stints[stints.length - 1]
  return last && last.endTimeSec === null ? last : null
}

function drivers(stints: DirectorStint[]): DirectorStintDriver[] {
  const byKey = new Map<string, DirectorStintDriver>()
  for (const stint of stints) {
    const key = stint.driverId === null ? `name:${stint.driverName}` : `id:${stint.driverId}`
    const entry = byKey.get(key) ?? { driverId: stint.driverId, driverName: stint.driverName, driveSec: 0 }
    entry.driverName = stint.driverName
    if (stint.endTimeSec !== null) entry.driveSec += stint.endTimeSec - stint.startTimeSec
    byKey.set(key, entry)
  }
  return [...byKey.values()]
}
