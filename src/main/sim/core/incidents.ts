import type { TrackSurfaceStatus } from '../../../shared/types'
import type { DirectorIncident } from '../../../shared/director'
import { median } from '../../../shared/utils'
import type { TimingLoops } from './timingLoops'

// Detects slow, stopped and off-track cars from their movement. The local SDK reports no incidents
// of other drivers (dev-docs/tv-director-features/incidents.md).

export interface IncidentSample {
  carIdx: number
  classId: number
  surface: TrackSurfaceStatus | null
  // Pit lane, pit entry or pit stall.
  inPits: boolean
}

// Each mini-sector is compared with the same sector of the other cars, so a hairpin is no alarm.
const REFERENCE_WINDOW_SEC = 120
const SLOW_FACTOR = 2
const SLOW_MIN_SEC = 1.5
// Off the track a smaller loss counts, e.g. a car through the gravel at reduced speed.
const OFF_TRACK_SLOW_FACTOR = 1.5
const END_FACTOR = 1.5
const STOPPED_WINDOW_SEC = 3
const STOPPED_MAX_LAPS = 0.0005
const OFF_TRACK_MIN_SEC = 1
const COOLDOWN_SEC = 10
// A car that brakes for the pit entry is slow just before it counts as in the pits.
const SLOW_CONFIRM_SEC = 1

interface CarState {
  lastLine: number | null
  // [time, progress], oldest first, for the stopped check.
  history: [number, number][]
  offTrackSince: number | null
  slowSince: number | null
  incident: DirectorIncident | null
  cooldownUntil: number
}

export class IncidentWatch {
  private cars = new Map<number, CarState>()
  // "classId:sector" -> recent durations of that sector.
  private sectorTimes = new Map<string, { timeSec: number; duration: number }[]>()
  private lastTimeSec = -Infinity

  constructor(private timing: TimingLoops) {}

  reset(): void {
    this.cars.clear()
    this.sectorTimes.clear()
    this.lastTimeSec = -Infinity
  }

  get(carIdx: number): DirectorIncident | null {
    return this.cars.get(carIdx)?.incident ?? null
  }

  // active = race running under green. Call after TimingLoops.update() of the same tick.
  update(timeSec: number, active: boolean, samples: IncidentSample[]): void {
    // Paused sim: nobody moves, that is no incident.
    if (timeSec === this.lastTimeSec) return
    this.lastTimeSec = timeSec
    const seen = new Set<number>()
    for (const sample of samples) {
      seen.add(sample.carIdx)
      this.updateCar(timeSec, active, sample)
    }
    for (const carIdx of [...this.cars.keys()]) if (!seen.has(carIdx)) this.cars.delete(carIdx)
  }

  private updateCar(timeSec: number, active: boolean, sample: IncidentSample): void {
    const { carIdx, classId, surface, inPits } = sample
    let car = this.cars.get(carIdx)
    if (!car) {
      car = { lastLine: null, history: [], offTrackSince: null, slowSince: null, incident: null, cooldownUntil: 0 }
      this.cars.set(carIdx, car)
    }
    const line = this.timing.lastLine(carIdx)
    const progress = this.timing.progress(carIdx)
    if (!active || inPits || surface === null || line === null || progress === null) {
      car.lastLine = line
      car.history = []
      car.offTrackSince = null
      car.slowSince = null
      car.incident = null
      // The car still accelerates after the pit exit.
      if (inPits) car.cooldownUntil = timeSec + COOLDOWN_SEC
      return
    }

    if (car.lastLine !== null && line > car.lastLine) {
      for (let done = car.lastLine; done < line; done++) this.sectorDone(timeSec, car, carIdx, classId, done)
    }
    car.lastLine = line

    car.history.push([timeSec, progress])
    while (car.history.length > 1 && timeSec - car.history[1][0] >= STOPPED_WINDOW_SEC) car.history.shift()
    const [oldestTime, oldestProgress] = car.history[0]
    const stopped = timeSec - oldestTime >= STOPPED_WINDOW_SEC && progress - oldestProgress < STOPPED_MAX_LAPS

    car.offTrackSince = surface === 'off-track' ? (car.offTrackSince ?? timeSec) : null
    const offTrack = car.offTrackSince !== null && timeSec - car.offTrackSince >= OFF_TRACK_MIN_SEC

    if (!car.incident) {
      if (timeSec < car.cooldownUntil) return
      if (this.isSlow(timeSec, carIdx, classId, line, offTrack)) car.slowSince ??= timeSec
      const slow = car.slowSince !== null && timeSec - car.slowSince >= SLOW_CONFIRM_SEC
      if (!stopped && !slow) return
    }
    // A car standing or spinning off the track is "off track", "stopped" is for cars on the track.
    car.incident = offTrack ? 'offTrack' : stopped ? 'stopped' : 'slow'
  }

  // Stores the sector time and ends an incident once the car is back to speed.
  private sectorDone(timeSec: number, car: CarState, carIdx: number, classId: number, line: number): void {
    const duration = this.timing.sectorDuration(carIdx, line)
    if (duration === null) return
    const reference = this.reference(timeSec, carIdx, classId, line)
    if (reference !== null && duration < END_FACTOR * reference) {
      if (car.incident) car.cooldownUntil = timeSec + COOLDOWN_SEC
      car.incident = null
      car.slowSince = null
    }
    const key = `${classId}:${line % this.timing.sectors}`
    const list = this.sectorTimes.get(key) ?? []
    list.push({ timeSec, duration })
    this.sectorTimes.set(key, list)
  }

  private isSlow(timeSec: number, carIdx: number, classId: number, line: number, offTrack: boolean): boolean {
    const crossedAt = this.timing.crossingTime(carIdx, line)
    const reference = this.reference(timeSec, carIdx, classId, line)
    if (crossedAt === null || reference === null) return false
    const since = timeSec - crossedAt
    if (offTrack) return since > OFF_TRACK_SLOW_FACTOR * reference
    return since > SLOW_FACTOR * reference && since > SLOW_MIN_SEC
  }

  // Median time of the class for the sector after `line`. Without one, the car's own last lap.
  private reference(timeSec: number, carIdx: number, classId: number, line: number): number | null {
    const key = `${classId}:${line % this.timing.sectors}`
    const recent = (this.sectorTimes.get(key) ?? []).filter((entry) => timeSec - entry.timeSec <= REFERENCE_WINDOW_SEC)
    if (recent.length > 0) {
      this.sectorTimes.set(key, recent)
      return median(recent.map((entry) => entry.duration))
    }
    return this.timing.sectorDuration(carIdx, line - this.timing.sectors)
  }
}
