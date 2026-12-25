import { describe, expect, it } from 'vitest'
import { TimingLoops, type TimingSample } from './timingLoops'

const TICK_SEC = 1 / 30

interface FakeCar {
  carIdx: number
  // laps driven since the start, e.g. 2.25
  distance: number
  lapTimeSec: number
}

function sample(car: FakeCar): TimingSample {
  return { carIdx: car.carIdx, lapsCompleted: Math.floor(car.distance), lapDistPct: car.distance % 1 }
}

// Drives all cars at constant speed and feeds the samples at 30 Hz.
function drive(loops: TimingLoops, cars: FakeCar[], fromSec: number, seconds: number): number {
  let time = fromSec
  const end = fromSec + seconds
  while (time < end) {
    time += TICK_SEC
    for (const car of cars) car.distance += TICK_SEC / car.lapTimeSec
    loops.update(time, cars.map(sample))
  }
  return time
}

describe('TimingLoops', () => {
  it('measures the gap between two cars at the same speed', () => {
    const loops = new TimingLoops()
    // B starts 2 s behind A on a 100 s lap.
    const a = { carIdx: 1, distance: 0.3, lapTimeSec: 100 }
    const b = { carIdx: 2, distance: 0.28, lapTimeSec: 100 }
    drive(loops, [a, b], 0, 30)
    expect(loops.gap(2, 1)).toBeCloseTo(2, 2)
  })

  it('keeps measuring across the start/finish line', () => {
    const loops = new TimingLoops()
    const a = { carIdx: 1, distance: 0.8, lapTimeSec: 90 }
    const b = { carIdx: 2, distance: 0.75, lapTimeSec: 90 }
    // A crosses the line after 18 s, B after 22.5 s.
    drive(loops, [a, b], 0, 30)
    expect(loops.progress(1)).toBeGreaterThan(1)
    expect(loops.progress(2)).toBeGreaterThan(1)
    expect(loops.gap(2, 1)).toBeCloseTo(4.5, 2)
  })

  it('follows a car that is faster', () => {
    const loops = new TimingLoops()
    // Same position, B is 1 s per lap faster on a 100 s lap.
    const a = { carIdx: 1, distance: 0.5, lapTimeSec: 100 }
    const b = { carIdx: 2, distance: 0.49, lapTimeSec: 99 }
    drive(loops, [a, b], 0, 50)
    const gap = loops.gap(2, 1)!
    // Started 1 s behind, half a lap at 1 s/lap faster -> about 0.5 s behind.
    expect(gap).toBeGreaterThan(0.4)
    expect(gap).toBeLessThan(0.6)
  })

  it('lets the gap grow while the car behind stands still', () => {
    const loops = new TimingLoops()
    const a = { carIdx: 1, distance: 0.3, lapTimeSec: 100 }
    const b = { carIdx: 2, distance: 0.28, lapTimeSec: 100 }
    const time = drive(loops, [a, b], 0, 20)
    drive(loops, [a, { ...b, lapTimeSec: Infinity }], time, 30)
    expect(loops.gap(2, 1)).toBeGreaterThan(31)
    expect(loops.gap(2, 1)).toBeLessThan(32.5)
  })

  it('keeps the gap from the line after the finish', () => {
    const loops = new TimingLoops()
    const a = { carIdx: 1, distance: 0.8, lapTimeSec: 100 }
    const b = { carIdx: 2, distance: 0.78, lapTimeSec: 100 }
    const time = drive(loops, [a, b], 0, 30)
    loops.setFinish(1, 1)
    loops.setFinish(2, 1)
    drive(loops, [a, { ...b, lapTimeSec: Infinity }], time, 30)
    expect(loops.gap(2, 1)).toBeCloseTo(2, 2)
  })

  it('includes whole laps for a lapped car', () => {
    const loops = new TimingLoops()
    // B is one lap and 3 s behind A on a 60 s lap.
    const a = { carIdx: 1, distance: 5.4, lapTimeSec: 60 }
    const b = { carIdx: 2, distance: 4.35, lapTimeSec: 60 }
    drive(loops, [a, b], 0, 70)
    expect(loops.gap(2, 1)).toBeCloseTo(63, 1)
  })

  it('knows no gap before both cars crossed the same line', () => {
    const loops = new TimingLoops()
    const a = { carIdx: 1, distance: 0.5, lapTimeSec: 100 }
    const b = { carIdx: 2, distance: 0.2, lapTimeSec: 100 }
    drive(loops, [a, b], 0, 5)
    expect(loops.gap(2, 1)).toBeNull()
  })

  it('waits with a new car until it is away from the line', () => {
    const loops = new TimingLoops()
    loops.update(1, [{ carIdx: 1, lapsCompleted: 3, lapDistPct: 0.02 }])
    expect(loops.progress(1)).toBeNull()
    loops.update(2, [{ carIdx: 1, lapsCompleted: 3, lapDistPct: 0.2 }])
    expect(loops.progress(1)).toBeCloseTo(3.2)
  })

  it('does not trust a lap counter that changes later than the lap distance', () => {
    const loops = new TimingLoops()
    loops.update(1, [{ carIdx: 1, lapsCompleted: 3, lapDistPct: 0.95 - 0.1 }])
    loops.update(2, [{ carIdx: 1, lapsCompleted: 3, lapDistPct: 0.99 }])
    // Distance already wrapped, lap counter still old.
    loops.update(3, [{ carIdx: 1, lapsCompleted: 3, lapDistPct: 0.02 }])
    expect(loops.progress(1)).toBeCloseTo(4.02)
  })

  it('drops a car after a jump, e.g. a tow to the pits', () => {
    const loops = new TimingLoops()
    const a = { carIdx: 1, distance: 0.3, lapTimeSec: 100 }
    const b = { carIdx: 2, distance: 0.28, lapTimeSec: 100 }
    let time = drive(loops, [a, b], 0, 10)
    b.distance += 0.4
    time += TICK_SEC
    loops.update(time, [a, b].map(sample))
    expect(loops.progress(2)).toBeNull()
    expect(loops.gap(2, 1)).toBeNull()
  })

  it('drops cars that are not in the world', () => {
    const loops = new TimingLoops()
    loops.update(1, [{ carIdx: 1, lapsCompleted: 0, lapDistPct: 0.5 }])
    loops.update(2, [{ carIdx: 1, lapsCompleted: 0, lapDistPct: -1 }])
    expect(loops.progress(1)).toBeNull()
  })

  it('starts over when the session time goes back', () => {
    const loops = new TimingLoops()
    const a = { carIdx: 1, distance: 0.3, lapTimeSec: 100 }
    const b = { carIdx: 2, distance: 0.28, lapTimeSec: 100 }
    drive(loops, [a, b], 100, 10)
    loops.update(50, [a, b].map(sample))
    expect(loops.gap(2, 1)).toBeNull()
  })

  it('forgets crossings older than the kept laps', () => {
    const loops = new TimingLoops(200, 1)
    // B is 1.5 laps behind A. With only one lap kept, A's crossing at B's line is gone.
    const a = { carIdx: 1, distance: 2.5, lapTimeSec: 30 }
    const b = { carIdx: 2, distance: 1.0 + 0.2, lapTimeSec: 30 }
    drive(loops, [a, b], 0, 40)
    expect(loops.gap(2, 1)).toBeNull()
  })

  it('reports the last line and the time of each sector', () => {
    const loops = new TimingLoops(100)
    const car = { carIdx: 1, distance: 0.2, lapTimeSec: 100 }
    drive(loops, [car], 0, 10)
    const line = loops.lastLine(1)!
    expect(line).toBe(Math.floor(car.distance * 100))
    // 100 sectors on a 100 s lap: one second each.
    expect(loops.sectorDuration(1, line - 2)).toBeCloseTo(1, 3)
    expect(loops.crossingTime(1, line)).not.toBeNull()
    expect(loops.sectorDuration(1, line)).toBeNull()
    expect(loops.lastLine(9)).toBeNull()
  })

  it('finds where a car was some seconds ago', () => {
    const loops = new TimingLoops(100)
    const car = { carIdx: 1, distance: 0.2, lapTimeSec: 100 }
    const now = drive(loops, [car], 0, 60)
    // 30 s ago on a 100 s lap = 0.3 laps back.
    expect(loops.positionAt(1, now - 30)).toBeCloseTo((car.distance - 0.3) % 1, 1)
    // Before the first kept crossing.
    expect(loops.positionAt(1, now - 500)).toBeNull()
  })
})
