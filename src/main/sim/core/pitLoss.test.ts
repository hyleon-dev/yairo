import { describe, expect, it } from 'vitest'
import { PitLossLearner } from './pitLoss'
import { TimingLoops } from './timingLoops'

const TICK_SEC = 1 / 30
const LAP_SEC = 100
// Pit lane from 0.90 to 0.05 of the next lap (0.15 laps), at half speed.
const PIT_FROM = 0.9
const PIT_TO = 0.05

const inPitLane = (pct: number): boolean => pct >= PIT_FROM || pct < PIT_TO

class Car {
  distance = 0.3
  // Stall stop at this lap number, seconds standing.
  stops = new Map<number, number>()
  private standing = 0
  private stoppedOnLap = new Set<number>()

  step(): boolean {
    const lap = Math.floor(this.distance - PIT_TO)
    const stopSec = this.stops.get(lap)
    const pitting = stopSec !== undefined && inPitLane(this.distance % 1)
    if (pitting && this.distance % 1 >= 0.98 && !this.stoppedOnLap.has(lap)) {
      this.standing += TICK_SEC
      if (this.standing >= stopSec) {
        this.stoppedOnLap.add(lap)
        this.standing = 0
      }
      return true
    }
    this.distance += (TICK_SEC / LAP_SEC) * (pitting ? 0.5 : 1)
    return pitting
  }
}

function run(car: Car, seconds: number, learner: PitLossLearner, timing: TimingLoops, green = () => true, start = 0): number {
  let time = start
  while (time < start + seconds) {
    time += TICK_SEC
    const inPits = car.step()
    timing.update(time, [{ carIdx: 1, lapsCompleted: Math.floor(car.distance), lapDistPct: car.distance % 1 }])
    learner.update(green(), [{ carIdx: 1, classId: 7, inPits }])
  }
  return time
}

describe('PitLossLearner', () => {
  it('learns the loss of a stop across the start/finish line', () => {
    const timing = new TimingLoops()
    const learner = new PitLossLearner(timing)
    const car = new Car()
    // 0.15 laps at half speed = +15 s, plus 20 s standing.
    car.stops.set(1, 20)
    run(car, 3 * LAP_SEC, learner, timing)
    const info = learner.get(7)
    expect(info.samples).toBe(1)
    expect(info.lossSec).toBeCloseTo(35, 0)
  })

  it('drops stops under caution and has no value before the first stop', () => {
    const timing = new TimingLoops()
    const learner = new PitLossLearner(timing)
    const car = new Car()
    expect(learner.get(7)).toEqual({ lossSec: null, samples: 0 })
    car.stops.set(1, 20)
    run(car, 3 * LAP_SEC, learner, timing, () => false)
    expect(learner.get(7).samples).toBe(0)
  })

  it('drops a stop with repairs', () => {
    const timing = new TimingLoops()
    const learner = new PitLossLearner(timing)
    const car = new Car()
    car.stops.set(1, 20)
    car.stops.set(3, 22)
    car.stops.set(5, 120)
    car.stops.set(7, 18)
    run(car, 12 * LAP_SEC, learner, timing)
    const info = learner.get(7)
    expect(info.samples).toBe(3)
    expect(info.lossSec).toBeCloseTo(33, 0)
  })

  // Real GT3 stops in LMU, all cars came in together. The next car alone in the pits lost 75 s.
  it('is not raised by cars that wait in a full pit lane', () => {
    const learner = new PitLossLearner(new TimingLoops())
    learner.importState([[6, [68.8, 69.9, 80.9, 73.4, 74.5, 77.4, 86.4, 94.4, 91, 71.7]]])
    expect(learner.get(6).lossSec).toBe(71.7)
  })

  it('keeps the samples through export and import', () => {
    const timing = new TimingLoops()
    const learner = new PitLossLearner(timing)
    learner.importState([[7, [30, 34, 32]]])
    expect(learner.get(7)).toEqual({ lossSec: 30, samples: 3 })
    expect(learner.exportState()).toEqual([[7, [30, 34, 32]]])
  })
})
