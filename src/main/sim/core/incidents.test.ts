import { describe, expect, it } from 'vitest'
import type { TrackSurfaceStatus } from '../../../shared/types'
import { IncidentWatch } from './incidents'
import { TimingLoops } from './timingLoops'

const TICK_SEC = 1 / 30
const LAP_SEC = 100

interface FakeCar {
  carIdx: number
  distance: number
  // Laps per second at a lap fraction. Default: constant 100 s lap.
  speed?: (pct: number) => number
  surface?: TrackSurfaceStatus | null
  inPits?: boolean
}

// Hairpin from 0.50 to 0.55: every car drives a third of the normal speed there.
const withHairpin = (pct: number): number => (pct >= 0.5 && pct < 0.55 ? 1 / (3 * LAP_SEC) : 1 / LAP_SEC)

class Track {
  timing = new TimingLoops()
  watch = new IncidentWatch(this.timing)
  time = 0
  active = true

  constructor(public cars: FakeCar[]) {}

  drive(seconds: number): void {
    const end = this.time + seconds
    while (this.time < end) {
      this.time += TICK_SEC
      for (const car of this.cars) car.distance += TICK_SEC * (car.speed ?? (() => 1 / LAP_SEC))(car.distance % 1)
      this.timing.update(
        this.time,
        this.cars.map((car) => ({ carIdx: car.carIdx, lapsCompleted: Math.floor(car.distance), lapDistPct: car.distance % 1 }))
      )
      this.watch.update(
        this.time,
        this.active,
        this.cars.map((car) => ({
          carIdx: car.carIdx,
          classId: 1,
          surface: car.surface === undefined ? 'on-track' : car.surface,
          inPits: car.inPits === true
        }))
      )
    }
  }

  incident(carIdx: number) {
    return this.watch.get(carIdx)
  }
}

// Ten cars spread over the lap, so every sector has fresh reference times.
function field(speed?: (pct: number) => number): FakeCar[] {
  return Array.from({ length: 10 }, (_, i) => ({ carIdx: i, distance: 0.15 + i * 0.07, speed }))
}

describe('IncidentWatch', () => {
  it('reports nothing for a hairpin that every car drives slowly', () => {
    const track = new Track(field(withHairpin))
    track.drive(2 * LAP_SEC)
    expect(track.cars.map((car) => track.incident(car.carIdx))).toEqual(Array(10).fill(null))
  })

  it('reports a car at 20 % speed and ends it once it is back to speed', () => {
    const track = new Track(field())
    track.drive(40)
    const car = track.cars[3]
    car.speed = () => 0.2 / LAP_SEC
    track.drive(3)
    expect(track.incident(3)).toBe('slow')
    car.speed = undefined
    track.drive(3)
    expect(track.incident(3)).toBeNull()
    // Cooldown: slow again right away is no new incident.
    car.speed = () => 0.2 / LAP_SEC
    track.drive(3)
    expect(track.incident(3)).toBeNull()
  })

  it('reports a stopped car', () => {
    const track = new Track(field())
    track.drive(40)
    track.cars[5].speed = () => 0
    track.drive(2.8)
    expect(track.incident(5)).toBe('slow')
    track.drive(1.2)
    expect(track.incident(5)).toBe('stopped')
  })

  it('reports nothing for a car that brakes for the pits and accelerates after them', () => {
    const track = new Track(field())
    track.drive(40)
    const car = track.cars[4]
    const seen: unknown[] = []
    const drive = (seconds: number) => {
      for (let i = 0; i < seconds * 5; i++) {
        track.drive(0.2)
        seen.push(track.incident(4))
      }
    }
    car.speed = () => 0.3 / LAP_SEC
    drive(2)
    car.inPits = true
    drive(20)
    car.inPits = false
    drive(3)
    car.speed = undefined
    drive(15)
    expect(new Set(seen)).toEqual(new Set([null]))
  })

  it('reports off track only when the car is also slow', () => {
    const track = new Track(field())
    track.drive(40)
    const car = track.cars[2]
    car.surface = 'off-track'
    track.drive(3)
    expect(track.incident(2)).toBeNull()
    car.speed = () => 0.2 / LAP_SEC
    track.drive(3)
    expect(track.incident(2)).toBe('offTrack')
  })

  it('calls a car standing off the track off track, not stopped', () => {
    const track = new Track(field())
    track.drive(40)
    const car = track.cars[4]
    car.surface = 'off-track'
    car.speed = () => 0
    track.drive(5)
    expect(track.incident(4)).toBe('offTrack')
  })

  it('ignores cars in the pits and the whole field under caution', () => {
    const track = new Track(field())
    track.drive(40)
    track.cars[1].inPits = true
    track.cars[1].speed = () => 0
    track.active = false
    track.cars[6].speed = () => 0
    track.drive(5)
    expect(track.incident(1)).toBeNull()
    expect(track.incident(6)).toBeNull()
  })

  it('works in the first lap from the times of the other cars', () => {
    // A car one sector ahead gives the reference, there is no own lap yet.
    const cars: FakeCar[] = [
      { carIdx: 0, distance: 0.2 },
      { carIdx: 1, distance: 0.21 }
    ]
    const track = new Track(cars)
    track.drive(5)
    cars[0].speed = () => 0.1 / LAP_SEC
    track.drive(3)
    expect(track.incident(0)).toBe('slow')
  })

  it('reports nothing while the sim is paused', () => {
    const track = new Track(field())
    track.drive(40)
    for (let i = 0; i < 200; i++) {
      track.watch.update(track.time, true, track.cars.map((car) => ({ carIdx: car.carIdx, classId: 1, surface: 'on-track', inPits: false })))
    }
    expect(track.incident(0)).toBeNull()
  })

  it('reports a car off the track at 60 % speed, but not on the track', () => {
    const track = new Track(field())
    track.drive(40)
    track.cars[7].speed = () => 0.6 / LAP_SEC
    track.drive(3)
    expect(track.incident(7)).toBeNull()
    track.cars[7].surface = 'off-track'
    track.drive(3)
    expect(track.incident(7)).toBe('offTrack')
  })
})
