import { describe, expect, it } from 'vitest'
import type { SimPlayerCar } from '../snapshot'
import { OnboardTracker, type OnboardCar } from './onboard'
import { TimingLoops } from './timingLoops'

const TICK_SEC = 1 / 30
// 100 s lap on a 5 km track = 180 km/h.
const LAP_SEC = 100
const TRACK_M = 5000

function car(extra: Partial<OnboardCar> = {}): OnboardCar {
  return { carIdx: 1, carId: 77, rpm: 7000, gear: 4, ...extra }
}

// Drives car 1 from `distance` (laps) for `seconds`, starting at `startSec`. Returns the end time.
function drive(timing: TimingLoops, tracker: OnboardTracker, startSec: number, distance: number, seconds: number, lapsPerSec: number) {
  let time = startSec
  while (time < startSec + seconds) {
    time += TICK_SEC
    distance += TICK_SEC * lapsPerSec
    timing.update(time, [{ carIdx: 1, lapsCompleted: Math.floor(distance), lapDistPct: distance % 1 }])
    tracker.update(time, [car()], TRACK_M)
  }
  return time
}

describe('OnboardTracker', () => {
  it('estimates the speed of other cars from the timing loops, also across the line', () => {
    const timing = new TimingLoops()
    const tracker = new OnboardTracker(timing)
    const time = drive(timing, tracker, 0, 0.8, 40, 1 / LAP_SEC)
    expect(tracker.build(time, 1)!.speedKph).toBeCloseTo(180, 0)
  })

  it('lets the speed fall when the car stops', () => {
    const timing = new TimingLoops()
    const tracker = new OnboardTracker(timing)
    let time = drive(timing, tracker, 0, 0.3, 20, 1 / LAP_SEC)
    time = drive(timing, tracker, time, 0.5, 10, 0)
    expect(tracker.build(time, 1)!.speedKph!).toBeLessThan(30)
  })

  it('learns the highest rpm of a car model after 10 seconds', () => {
    const tracker = new OnboardTracker(new TimingLoops())
    tracker.update(0, [car({ rpm: 8200 })], TRACK_M)
    tracker.update(5, [car({ rpm: 8900 })], TRACK_M)
    expect(tracker.build(5, 1)!.rpmMax).toBeNull()
    tracker.update(11, [car({ rpm: 8500 })], TRACK_M)
    expect(tracker.build(11, 1)!.rpmMax).toBe(8900)
  })

  it('shows a restored highest rpm at once', () => {
    const learned = new OnboardTracker(new TimingLoops())
    learned.update(0, [car({ rpm: 8900 })], TRACK_M)
    const tracker = new OnboardTracker(new TimingLoops())
    tracker.importState(learned.exportState())
    tracker.update(100, [car({ rpm: 6000 })], TRACK_M)
    expect(tracker.build(100, 1)!.rpmMax).toBe(8900)
  })

  it('takes the own car values while the user drives it', () => {
    const tracker = new OnboardTracker(new TimingLoops())
    const player = { gear: 3, rpm: 6500, rpmSLBlink: 8000, speedKph: 150, throttlePct: 0.8, brakePct: 0 } as SimPlayerCar
    tracker.update(0, [car({ steerRad: 0.2 })], TRACK_M, 1, player)
    expect(tracker.build(0, 1)).toEqual({
      carIdx: 1,
      gear: 3,
      rpm: 6500,
      rpmMax: 8000,
      speedKph: 150,
      steerRad: 0.2,
      throttlePct: 0.8,
      brakePct: 0
    })
  })

  it('uses the speed and inputs of the sim if it has them for every car (LMU)', () => {
    const tracker = new OnboardTracker(new TimingLoops())
    tracker.update(0, [car({ speedKph: 210, inputs: { throttlePct: 1, brakePct: 0, clutchPct: 0 } })], TRACK_M)
    expect(tracker.build(0, 1)).toMatchObject({ speedKph: 210, throttlePct: 1, brakePct: 0, steerRad: null })
  })

  it('has no inputs for other iRacing cars', () => {
    const tracker = new OnboardTracker(new TimingLoops())
    tracker.update(0, [car()], TRACK_M)
    expect(tracker.build(0, 1)).toMatchObject({ speedKph: null, throttlePct: null, brakePct: null })
  })

  it('shows the values of the moment in the picture, which can be behind the telemetry', () => {
    const tracker = new OnboardTracker(new TimingLoops())
    for (let tick = 0; tick <= 90; tick++) {
      tracker.update(tick * TICK_SEC, [car({ gear: tick < 75 ? 3 : 4, steerRad: tick < 64 ? 0 : 1 })], TRACK_M)
    }
    expect(tracker.build(3, 1)!.gear).toBe(4)
    // Picture 1 s behind.
    expect(tracker.build(2, 1)!.gear).toBe(3)
    // Steering leads the picture by 0.15 s.
    expect(tracker.build(2, 1)!.steerRad).toBe(1)
    // Older than the buffer: a replay, no values.
    tracker.update(10, [car()], TRACK_M)
    expect(tracker.build(5, 1)).toBeNull()
  })

  it('keeps the gear during the short neutral of a shift', () => {
    const tracker = new OnboardTracker(new TimingLoops())
    const gearAt = (time: number, gear: number, speedKph = 150) => {
      tracker.update(time, [car({ gear, speedKph })], TRACK_M)
      return tracker.build(time, 1)!.gear
    }
    expect(gearAt(0, 3)).toBe(3)
    expect(gearAt(0.1, 0)).toBe(3)
    expect(gearAt(0.2, 4)).toBe(4)
    // A real neutral at speed shows after a second, standing still at once.
    gearAt(1, 0)
    expect(gearAt(2.1, 0)).toBe(0)
    expect(gearAt(3, 0, 0)).toBe(0)
  })
})
