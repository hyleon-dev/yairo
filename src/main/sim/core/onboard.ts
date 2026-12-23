import type { DirectorOnboard } from '../../../shared/director'
import type { SimCar, SimPlayerCar } from '../snapshot'
import type { TimingLoops } from './timingLoops'

// Data of the onboard graphic for the camera car (dev-docs/tv-director-features/onboard.md).

// Weight of a new speed value, smooths the steps between mini-sectors.
const SPEED_SMOOTHING = 0.35
// The highest rpm seen needs some driving before it means anything.
const RPM_MAX_MIN_SEC = 10
// iRacing reports neutral for a moment while shifting. Only a longer neutral at speed is shown.
const NEUTRAL_MIN_SEC = 1
const NEUTRAL_MIN_KPH = 20
// The picture can be behind the telemetry (iRacing spectator: about 1 s). Older pictures are a replay.
const BUFFER_SEC = 3
// Animated values are taken this much ahead of the picture. It makes up for the 10 Hz frames and the
// 100 ms CSS transition, and for speed also for the delay of the mini-sector estimate. The gear has no lead.
const LEAD_SEC = 0.15
const SPEED_LEAD_SEC = 0.5

type Values = Omit<DirectorOnboard, 'carIdx' | 'rpmMax'> & { carId: number; shiftLightRpm: number | null }

export type OnboardCar = Pick<SimCar, 'carIdx' | 'carId' | 'rpm' | 'gear' | 'speedKph' | 'steerRad' | 'inputs'>

export class OnboardTracker {
  private rpmMax = new Map<number, { rpm: number; sinceSec: number }>()
  private speeds = new Map<number, number>()
  private gears = new Map<number, { gear: number; neutralSince: number | null }>()
  // Oldest first.
  private buffer: { timeSec: number; cars: Map<number, Values> }[] = []

  constructor(private timing: TimingLoops) {}

  reset(): void {
    this.rpmMax.clear()
    this.speeds.clear()
    this.gears.clear()
    this.buffer = []
  }

  exportState(): [carId: number, rpm: number][] {
    return [...this.rpmMax].map(([carId, seen]) => [carId, seen.rpm])
  }

  // Restored values count at once, they were learned before.
  importState(state: [carId: number, rpm: number][]): void {
    for (const [carId, rpm] of state) {
      if (typeof carId !== 'number' || typeof rpm !== 'number' || !(rpm > 0)) continue
      const seen = this.rpmMax.get(carId)
      this.rpmMax.set(carId, { rpm: Math.max(rpm, seen?.rpm ?? 0), sinceSec: -Infinity })
    }
  }

  // Every tick for all cars. player: own car data while the user drives it.
  update(timeSec: number, cars: OnboardCar[], trackLengthM: number, ownCarIdx = -1, player: SimPlayerCar | null = null): void {
    const values = new Map<number, Values>()
    for (const car of cars) {
      if (car.carId >= 0 && car.rpm > 0) {
        const seen = this.rpmMax.get(car.carId)
        if (!seen) this.rpmMax.set(car.carId, { rpm: car.rpm, sinceSec: timeSec })
        else if (car.rpm > seen.rpm) seen.rpm = car.rpm
      }
      const own = car.carIdx === ownCarIdx ? player : null
      values.set(car.carIdx, {
        carId: car.carId,
        gear: own?.gear ?? car.gear,
        rpm: own?.rpm ?? car.rpm,
        shiftLightRpm: own && own.rpmSLBlink > 0 ? own.rpmSLBlink : null,
        speedKph: own?.speedKph ?? car.speedKph ?? this.smoothSpeed(timeSec, car.carIdx, trackLengthM),
        steerRad: car.steerRad ?? null,
        throttlePct: own?.throttlePct ?? car.inputs?.throttlePct ?? null,
        brakePct: own?.brakePct ?? car.inputs?.brakePct ?? null
      })
    }
    // Session time going back: replay seek or new session.
    if (this.buffer.length > 0 && timeSec < this.buffer[this.buffer.length - 1].timeSec) this.buffer = []
    this.buffer.push({ timeSec, cars: values })
    while (this.buffer.length > 1 && timeSec - this.buffer[0].timeSec > BUFFER_SEC) this.buffer.shift()
  }

  // Values of the car at `pictureTimeSec`, the moment the sim shows. null if that is not buffered.
  build(pictureTimeSec: number, carIdx: number): DirectorOnboard | null {
    const pictureSample = this.sampleAt(pictureTimeSec, carIdx)
    if (!pictureSample) return null
    const sample = this.sampleAt(pictureTimeSec + LEAD_SEC, carIdx)!
    const speedKph = this.sampleAt(pictureTimeSec + SPEED_LEAD_SEC, carIdx)!.speedKph
    const learned = this.rpmMax.get(sample.carId)
    const learnedMax = learned && pictureTimeSec - learned.sinceSec >= RPM_MAX_MIN_SEC ? learned.rpm : null
    const { carId: _carId, shiftLightRpm, ...values } = sample
    return {
      ...values,
      carIdx,
      gear: this.shownGear(pictureTimeSec, carIdx, pictureSample.gear, pictureSample.speedKph),
      rpmMax: shiftLightRpm ?? learnedMax,
      speedKph
    }
  }

  // Newest sample at or before `timeSec`. Past the newest sample (driving, no picture delay) the newest one.
  private sampleAt(timeSec: number, carIdx: number): Values | undefined {
    for (let index = this.buffer.length - 1; index >= 0; index--) {
      if (this.buffer[index].timeSec <= timeSec + 1e-6) return this.buffer[index].cars.get(carIdx)
    }
    return undefined
  }

  private shownGear(timeSec: number, carIdx: number, gear: number, speedKph: number | null): number {
    const state = this.gears.get(carIdx) ?? { gear, neutralSince: null }
    this.gears.set(carIdx, state)
    if (gear !== 0 || speedKph === null || speedKph < NEUTRAL_MIN_KPH) {
      state.gear = gear
      state.neutralSince = null
      return gear
    }
    state.neutralSince ??= timeSec
    if (timeSec - state.neutralSince >= NEUTRAL_MIN_SEC) state.gear = 0
    return state.gear
  }

  private smoothSpeed(timeSec: number, carIdx: number, trackLengthM: number): number | null {
    const speed = this.timingSpeed(timeSec, carIdx, trackLengthM)
    if (speed === null) {
      this.speeds.delete(carIdx)
      return null
    }
    const previous = this.speeds.get(carIdx)
    const smoothed = previous === undefined ? speed : previous + SPEED_SMOOTHING * (speed - previous)
    this.speeds.set(carIdx, smoothed)
    return smoothed
  }

  // Length of a mini-sector by the time of the last one. A car that takes longer for the
  // current one slows down, so the time since the last line counts too.
  private timingSpeed(timeSec: number, carIdx: number, trackLengthM: number): number | null {
    const line = this.timing.lastLine(carIdx)
    if (line === null || trackLengthM <= 0) return null
    const duration = this.timing.sectorDuration(carIdx, line - 1)
    const crossedAt = this.timing.crossingTime(carIdx, line)
    if (duration === null || crossedAt === null || duration <= 0) return null
    const seconds = Math.max(duration, timeSec - crossedAt)
    return (trackLengthM / this.timing.sectors / seconds) * 3.6
  }
}
