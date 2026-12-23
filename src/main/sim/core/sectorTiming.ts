import type { DirectorLiveLap, DirectorSectorColor, DirectorSectors } from '../../../shared/director'
import type { TimingLoops } from './timingLoops'

// Sector times and a live delta for every car, from the mini-sector crossings of TimingLoops
// (dev-docs/tv-director-features/live-sectors.md).

export interface SectorSample {
  carIdx: number
  classId: number
  inPits: boolean
  // Best lap of the sim, to check a measured lap against. <= 0 = none.
  bestLapTime: number
}

interface LapProfile {
  lapTime: number
  // Seconds since the lap start at each mini-sector line.
  times: number[]
}

interface CarState {
  classId: number
  lap: number | null
  pitLaps: Set<number>
  last: (number | null)[]
  lastLapTime: number | null
  best: (number | null)[]
  own: LapProfile | null
  // Finished lap, kept until the sim confirms it as the new best lap.
  pending: (LapProfile & { untilSec: number; bestBefore: number }) | null
  // Best lap of the sim one tick ago. A lap only counts as best if this value changes.
  previousBest: number
}

interface ClassState {
  best: (number | null)[]
  profile: LapProfile | null
}

export interface SectorTimingState {
  starts: number[]
  cars: [carIdx: number, data: { classId: number; best: (number | null)[]; own: LapProfile | null }][]
  classes: [classId: number, data: ClassState][]
}

export const DEFAULT_SECTOR_STARTS = [0, 1 / 3, 2 / 3]
// The sim's best lap and the measured time differ by the 30 Hz sampling.
const BEST_LAP_MATCH_SEC = 0.05
// The sim updates the best lap a moment after the line.
const PENDING_SEC = 5

function emptySectors(count: number): (number | null)[] {
  return Array.from({ length: count }, () => null)
}

function better(current: number | null, time: number | null): number | null {
  if (time === null) return current
  return current === null || time < current ? time : current
}

export class SectorTiming {
  private starts = DEFAULT_SECTOR_STARTS
  private cars = new Map<number, CarState>()
  private classes = new Map<number, ClassState>()

  constructor(private timing: TimingLoops) {}

  reset(): void {
    this.cars.clear()
    this.classes.clear()
  }

  // Starts with 0, ascending. A change of the sectors drops all times.
  setSectorStarts(starts: number[] | undefined): void {
    const next = starts && starts.length >= 2 ? starts : DEFAULT_SECTOR_STARTS
    if (next.length === this.starts.length && next.every((pct, index) => Math.abs(pct - this.starts[index]) < 1e-6)) return
    this.starts = next
    this.reset()
  }

  get sectorCount(): number {
    return this.starts.length
  }

  // Call after TimingLoops.update() of the same tick.
  update(timeSec: number, samples: SectorSample[]): void {
    for (const sample of samples) {
      const line = this.timing.lastLine(sample.carIdx)
      if (line === null) continue
      const car = this.car(sample.carIdx, sample.classId)
      const lap = Math.floor(line / this.timing.sectors)
      if (sample.inPits) car.pitLaps.add(lap)
      if (car.lap !== null && lap > car.lap) this.finishLap(timeSec, sample.carIdx, car, lap - 1)
      car.lap = lap
      this.confirmBest(timeSec, car, sample.bestLapTime)
      car.previousBest = sample.bestLapTime
    }
  }

  sectors(carIdx: number): DirectorSectors | null {
    const car = this.cars.get(carIdx)
    if (!car || car.lap === null) return null
    return { current: this.lapSectors(carIdx, car.lap), last: car.last, best: car.best }
  }

  classBest(classId: number): (number | null)[] {
    return this.classes.get(classId)?.best ?? emptySectors(this.sectorCount)
  }

  // Sum of the best sectors of the class. null until every sector has a time.
  idealLap(classId: number): number | null {
    const best = this.classBest(classId)
    return best.every((time) => time !== null) ? best.reduce<number>((sum, time) => sum + (time ?? 0), 0) : null
  }

  // others: best laps of the other cars of the class, for the projected position.
  liveLap(
    timeSec: number,
    carIdx: number,
    reference: 'class' | 'own',
    holdSec: number,
    others: number[]
  ): DirectorLiveLap | null {
    const car = this.cars.get(carIdx)
    if (!car || car.lap === null) return null
    const sectors = this.timing.sectors
    const start = this.timing.crossingTime(carIdx, car.lap * sectors)
    if (start === null) return null
    const classState = this.classes.get(car.classId)
    const classProfile = classState?.profile ?? null
    const profile = reference === 'class' ? (classProfile ?? car.own) : (car.own ?? classProfile)
    const usedReference = profile === null ? reference : profile === classProfile ? 'class' : 'own'

    const finished = timeSec - start < holdSec && car.lastLapTime !== null
    let lapTimeSec: number
    let deltaSec: number | null = null
    let times: (number | null)[]
    if (finished) {
      lapTimeSec = car.lastLapTime!
      times = car.last
      if (profile) deltaSec = lapTimeSec - profile.lapTime
    } else {
      lapTimeSec = timeSec - start
      times = this.lapSectors(carIdx, car.lap)
      const line = this.timing.lastLine(carIdx)
      const crossedAt = line === null ? null : this.timing.crossingTime(carIdx, line)
      if (profile && line !== null && crossedAt !== null) deltaSec = crossedAt - start - profile.times[line % sectors]
    }

    const expected = finished ? lapTimeSec : profile && deltaSec !== null ? profile.lapTime + deltaSec : null
    const projectedClassPosition =
      expected === null ? null : others.filter((best) => best > 0 && best < expected).length + 1
    const classBest = classState?.best ?? emptySectors(this.sectorCount)
    return {
      carIdx,
      lapTimeSec,
      deltaSec,
      reference: usedReference,
      referenceLapSec: profile?.lapTime ?? null,
      projectedClassPosition,
      finished,
      sectors: times.map((time, index) => ({ time, color: this.color(time, car.best[index], classBest[index]) }))
    }
  }

  exportState(): SectorTimingState {
    return {
      starts: [...this.starts],
      cars: [...this.cars].map(([carIdx, car]) => [carIdx, { classId: car.classId, best: [...car.best], own: car.own }]),
      classes: [...this.classes].map(([classId, data]) => [classId, { best: [...data.best], profile: data.profile }])
    }
  }

  // keep: whether the saved data of a car slot still belongs to the same car.
  importState(state: SectorTimingState, keep: (carIdx: number) => boolean): void {
    if (state.starts.length !== this.starts.length) return
    const count = this.sectorCount
    for (const [carIdx, data] of state.cars) {
      if (!keep(carIdx) || data.best.length !== count) continue
      const car = this.car(carIdx, data.classId)
      car.best = data.best
      car.own = data.own
    }
    for (const [classId, data] of state.classes) {
      if (data.best.length === count) this.classes.set(classId, data)
    }
  }

  private car(carIdx: number, classId: number): CarState {
    let car = this.cars.get(carIdx)
    if (!car) {
      const empty = emptySectors(this.sectorCount)
      car = {
        classId,
        lap: null,
        pitLaps: new Set(),
        last: empty,
        lastLapTime: null,
        best: empty,
        own: null,
        pending: null,
        previousBest: -1
      }
      this.cars.set(carIdx, car)
    }
    car.classId = classId
    return car
  }

  private classState(classId: number): ClassState {
    let state = this.classes.get(classId)
    if (!state) {
      state = { best: emptySectors(this.sectorCount), profile: null }
      this.classes.set(classId, state)
    }
    return state
  }

  private finishLap(timeSec: number, carIdx: number, car: CarState, lap: number): void {
    const sectorTimes = this.lapSectors(carIdx, lap)
    const sectors = this.timing.sectors
    const start = this.timing.crossingTime(carIdx, lap * sectors)
    const end = this.timing.crossingTime(carIdx, (lap + 1) * sectors)
    car.last = sectorTimes
    car.lastLapTime = start !== null && end !== null ? end - start : null
    const clean = !car.pitLaps.has(lap)
    for (const pitLap of [...car.pitLaps]) if (pitLap <= lap) car.pitLaps.delete(pitLap)
    if (!clean) return

    const classState = this.classState(car.classId)
    car.best = car.best.map((best, index) => better(best, sectorTimes[index]))
    classState.best = classState.best.map((best, index) => better(best, sectorTimes[index]))

    if (start === null || car.lastLapTime === null) return
    const times: number[] = []
    for (let line = 0; line < sectors; line++) {
      const crossedAt = this.timing.crossingTime(carIdx, lap * sectors + line)
      if (crossedAt === null) return
      times.push(crossedAt - start)
    }
    car.pending = { lapTime: car.lastLapTime, times, untilSec: timeSec + PENDING_SEC, bestBefore: car.previousBest }
  }

  // Keeps the finished lap as reference only if the sim counts it as best lap (not invalid).
  private confirmBest(timeSec: number, car: CarState, bestLapTime: number): void {
    const pending = car.pending
    if (!pending) return
    if (timeSec > pending.untilSec) {
      car.pending = null
      return
    }
    // An unchanged best lap means the sim did not count this lap (invalid or slower).
    if (bestLapTime <= 0 || bestLapTime === pending.bestBefore) return
    if (Math.abs(pending.lapTime - bestLapTime) >= BEST_LAP_MATCH_SEC) return
    const profile = { lapTime: pending.lapTime, times: pending.times }
    car.own = profile
    car.pending = null
    const classState = this.classState(car.classId)
    if (!classState.profile || profile.lapTime < classState.profile.lapTime) classState.profile = profile
  }

  // Sector times of a lap, null for sectors not done or not measured.
  private lapSectors(carIdx: number, lap: number): (number | null)[] {
    const bounds = [...this.starts, 1].map((pct) => this.timeAt(carIdx, lap, pct))
    return this.starts.map((_, index) => {
      const from = bounds[index]
      const to = bounds[index + 1]
      return from === null || to === null ? null : to - from
    })
  }

  // Session time when the car passed `pct` in `lap`, interpolated between the two nearest lines.
  private timeAt(carIdx: number, lap: number, pct: number): number | null {
    const position = (lap + pct) * this.timing.sectors
    const below = Math.floor(position + 1e-9)
    const low = this.timing.crossingTime(carIdx, below)
    if (low === null) return null
    const fraction = position - below
    if (fraction < 1e-9) return low
    const high = this.timing.crossingTime(carIdx, below + 1)
    return high === null ? null : low + fraction * (high - low)
  }

  private color(time: number | null, personal: number | null, classBest: number | null): DirectorSectorColor | null {
    if (time === null) return null
    if (classBest === null || time <= classBest + 1e-6) return 'purple'
    if (personal === null || time <= personal + 1e-6) return 'green'
    return 'yellow'
  }
}
