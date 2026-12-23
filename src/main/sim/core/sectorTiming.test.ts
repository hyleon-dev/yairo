import { describe, expect, it } from 'vitest'
import { SectorTiming } from './sectorTiming'
import { TimingLoops } from './timingLoops'

const TICK_SEC = 1 / 30

interface FakeCar {
  carIdx: number
  classId?: number
  distance: number
  // Laps per second at a lap fraction.
  speed: (pct: number) => number
  // Best lap the sim reports, fixed or by the number of full laps driven (like the sim, after the line).
  best?: number | ((fullLaps: number) => number)
  inPits?: boolean
}

const constant = (lapSec: number) => () => 1 / lapSec

class Session {
  timing = new TimingLoops()
  sectors = new SectorTiming(this.timing)
  time = 0

  private startLaps: number[]

  constructor(public cars: FakeCar[], starts?: number[]) {
    this.sectors.setSectorStarts(starts)
    this.startLaps = cars.map((car) => Math.floor(car.distance))
  }

  private best(car: FakeCar, index: number): number {
    if (typeof car.best !== 'function') return car.best ?? -1
    return car.best(Math.max(0, Math.floor(car.distance) - this.startLaps[index] - 1))
  }

  drive(seconds: number): void {
    const end = this.time + seconds
    while (this.time < end) {
      this.time += TICK_SEC
      for (const car of this.cars) car.distance += TICK_SEC * car.speed(car.distance % 1)
      this.timing.update(
        this.time,
        this.cars.map((car) => ({ carIdx: car.carIdx, lapsCompleted: Math.floor(car.distance), lapDistPct: car.distance % 1 }))
      )
      this.sectors.update(
        this.time,
        this.cars.map((car, index) => ({
          carIdx: car.carIdx,
          classId: car.classId ?? 1,
          inPits: car.inPits === true,
          bestLapTime: this.best(car, index)
        }))
      )
    }
  }

  // Drives until the car is at `pct` of the lap.
  driveTo(car: FakeCar, pct: number): void {
    while (car.distance % 1 < pct || car.distance % 1 > pct + 0.01) this.drive(TICK_SEC)
  }
}

describe('SectorTiming', () => {
  it('measures sector times at boundaries between two lines', () => {
    // Boundary at 0.2525 lies between line 50 and 51 of 200.
    const car: FakeCar = { carIdx: 1, distance: 0.5, speed: constant(100) }
    const session = new Session([car], [0, 0.2525, 0.6])
    session.drive(160)
    const sectors = session.sectors.sectors(1)!
    expect(sectors.last[0]).toBeCloseTo(25.25, 1)
    expect(sectors.last[1]).toBeCloseTo(34.75, 1)
    expect(sectors.last[2]).toBeCloseTo(40, 1)
    expect(sectors.best).toEqual(sectors.last)
  })

  it('uses thirds of the lap without sector data and sums the ideal lap', () => {
    const car: FakeCar = { carIdx: 1, distance: 0.5, speed: constant(90) }
    const session = new Session([car])
    session.drive(140)
    expect(session.sectors.sectorCount).toBe(3)
    expect(session.sectors.sectors(1)!.last[0]).toBeCloseTo(30, 1)
    expect(session.sectors.idealLap(1)).toBeCloseTo(90, 1)
  })

  it('keeps a reference lap only when the sim confirms the best lap', () => {
    // First full lap: the sim reports 99 s, not the measured 100 s. Second lap: 100 s.
    const car: FakeCar = { carIdx: 1, distance: 0.5, speed: constant(100), best: (laps) => (laps >= 2 ? 100 : laps === 1 ? 99 : -1) }
    const session = new Session([car])
    session.drive(160)
    session.driveTo(car, 0.5)
    expect(session.sectors.liveLap(session.time, 1, 'own', 0, [])?.deltaSec).toBeNull()
    session.drive(100)
    session.driveTo(car, 0.5)
    expect(session.sectors.liveLap(session.time, 1, 'own', 0, [])?.deltaSec).toBeCloseTo(0, 1)
  })

  it('takes no reference when the sim keeps its best lap, even if the times are close', () => {
    // An invalid 100 s lap next to a best lap of 100.04 s.
    const car: FakeCar = { carIdx: 1, distance: 0.5, speed: constant(100), best: 100.04 }
    const session = new Session([car])
    session.drive(160)
    session.driveTo(car, 0.5)
    const lap = session.sectors.liveLap(session.time, 1, 'own', 0, [])!
    expect(lap.deltaSec).toBeNull()
    expect(lap.referenceLapSec).toBeNull()
  })

  it('shows the live delta to the class best lap and the projected position', () => {
    const fast: FakeCar = { carIdx: 1, distance: 0.5, speed: constant(90), best: (laps) => (laps >= 1 ? 90 : -1) }
    const slow: FakeCar = { carIdx: 2, distance: 0.1, speed: constant(100), best: (laps) => (laps >= 1 ? 100 : -1) }
    const session = new Session([fast, slow])
    session.drive(220)
    session.driveTo(slow, 0.5)
    const lap = session.sectors.liveLap(session.time, 2, 'class', 0, [90, 93])!
    expect(lap.reference).toBe('class')
    // Half a lap: 50 s against 45 s.
    expect(lap.deltaSec).toBeCloseTo(5, 0)
    expect(lap.projectedClassPosition).toBe(3)
    // Same as its own best sector, slower than the class.
    expect(lap.sectors[0].color).toBe('green')
  })

  it('keeps the time of a finished lap for the hold seconds', () => {
    const car: FakeCar = { carIdx: 1, distance: 0.5, speed: constant(100), best: (laps) => (laps >= 1 ? 100 : -1) }
    const session = new Session([car])
    session.drive(150)
    session.driveTo(car, 0.01)
    const held = session.sectors.liveLap(session.time, 1, 'own', 4, [])!
    expect(held.finished).toBe(true)
    expect(held.lapTimeSec).toBeCloseTo(100, 1)
    expect(held.sectors.map((sector) => sector.color)).toEqual(['purple', 'purple', 'purple'])
    session.drive(5)
    expect(session.sectors.liveLap(session.time, 1, 'own', 4, [])!.finished).toBe(false)
  })

  it('leaves pit laps out of the best sectors', () => {
    const car: FakeCar = { carIdx: 1, distance: 0.5, speed: constant(100), inPits: true }
    const session = new Session([car])
    session.drive(160)
    expect(session.sectors.sectors(1)!.best).toEqual([null, null, null])
    expect(session.sectors.sectors(1)!.last[0]).not.toBeNull()
  })

  it('keeps best sectors through export and import', () => {
    const car: FakeCar = { carIdx: 1, distance: 0.5, speed: constant(90) }
    const session = new Session([car])
    session.drive(140)
    const saved = session.sectors.exportState()
    const restored = new SectorTiming(new TimingLoops())
    restored.importState(saved, () => true)
    expect(restored.idealLap(1)).toBeCloseTo(90, 1)
  })
})
