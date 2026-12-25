// Exact time gaps between any two cars, like the timing loops of a real race track.
// The lap is split into equal sectors. For every car we store when it crossed each
// sector line. The gap of B to A is the time between both crossing the same line.

export interface TimingSample {
  carIdx: number
  lapsCompleted: number
  // 0..1, < 0 if the car is not in the world
  lapDistPct: number
}

interface CarTrack {
  // Own unwrapped lap counter (laps + fraction). The SDK lap counter and the
  // lap distance do not always change in the same tick at the line.
  progress: number
  timeSec: number
  // Absolute sector index (lap * sectors + sector) -> session time of the crossing.
  crossings: Map<number, number>
  // Line where the car took the chequered flag. Its gaps stay as they were there.
  finishLine?: number
}

// More than this in one tick is a jump (tow, reset, replay seek), not driving.
const MAX_STEP_LAPS = 0.2
// The SDK lap counter is only trusted away from the line.
const ANCHOR_MIN_PCT = 0.1
const ANCHOR_MAX_PCT = 0.9

export class TimingLoops {
  private cars = new Map<number, CarTrack>()
  private lastTimeSec = -Infinity

  constructor(
    readonly sectors = 200,
    private keepLaps = 3
  ) {}

  reset(): void {
    this.cars.clear()
    this.lastTimeSec = -Infinity
  }

  update(timeSec: number, samples: TimingSample[]): void {
    // Session time going back means a replay seek or a new session.
    if (timeSec < this.lastTimeSec) this.reset()
    if (timeSec === this.lastTimeSec) return
    this.lastTimeSec = timeSec

    const seen = new Set<number>()
    for (const sample of samples) {
      seen.add(sample.carIdx)
      this.updateCar(timeSec, sample)
    }
    for (const carIdx of [...this.cars.keys()]) if (!seen.has(carIdx)) this.cars.delete(carIdx)
  }

  progress(carIdx: number): number | null {
    return this.cars.get(carIdx)?.progress ?? null
  }

  // Absolute index (lap * sectors + sector) of the last line the car crossed.
  lastLine(carIdx: number): number | null {
    const track = this.cars.get(carIdx)
    return track ? Math.floor(track.progress * this.sectors) : null
  }

  crossingTime(carIdx: number, line: number): number | null {
    return this.cars.get(carIdx)?.crossings.get(line) ?? null
  }

  // Lap fraction where the car was at `timeSec`, from its kept crossings. null if that is older.
  positionAt(carIdx: number, timeSec: number): number | null {
    const track = this.cars.get(carIdx)
    if (!track) return null
    let best: number | null = null
    let bestDiff = Infinity
    let oldest = Infinity
    for (const [line, crossedAt] of track.crossings) {
      oldest = Math.min(oldest, crossedAt)
      const diff = Math.abs(crossedAt - timeSec)
      if (diff < bestDiff) {
        bestDiff = diff
        best = line
      }
    }
    if (best === null || timeSec < oldest) return null
    return (best % this.sectors) / this.sectors
  }

  // Seconds the car needed from line `line` to the next one.
  sectorDuration(carIdx: number, line: number): number | null {
    const start = this.crossingTime(carIdx, line)
    const end = this.crossingTime(carIdx, line + 1)
    return start === null || end === null ? null : end - start
  }

  // Seconds car `behind` is behind car `ahead`, measured at the last line `behind` crossed.
  // Grows while `behind` stands still, from the time `ahead` crossed the next line.
  // Includes whole laps if `behind` is lapped. null if one of the crossings is unknown.
  gap(behindIdx: number, aheadIdx: number): number | null {
    const behind = this.cars.get(behindIdx)
    const ahead = this.cars.get(aheadIdx)
    if (!behind || !ahead) return null
    const gapAt = (line: number): number | null => {
      const behindTime = behind.crossings.get(line)
      const aheadTime = ahead.crossings.get(line)
      return behindTime === undefined || aheadTime === undefined ? null : behindTime - aheadTime
    }
    const finalGap = behind.finishLine === undefined ? null : gapAt(behind.finishLine)
    if (finalGap !== null) return finalGap

    const line = Math.floor(behind.progress * this.sectors)
    const measured = gapAt(line)
    const aheadAtNextLine = ahead.crossings.get(line + 1)
    if (measured === null || aheadAtNextLine === undefined) return measured
    return Math.max(measured, this.lastTimeSec - aheadAtNextLine)
  }

  setFinish(carIdx: number, laps: number): void {
    const track = this.cars.get(carIdx)
    if (track) track.finishLine = laps * this.sectors
  }

  // Seconds car `carIdx` leads `otherIdx`. Negative = behind. Measured at the last line both
  // crossed. If `carIdx` already crossed the next line, the other car is at least the time
  // since then behind. This makes a stopped car (pit stop) fall back.
  lead(carIdx: number, otherIdx: number): number | null {
    const car = this.cars.get(carIdx)
    const other = this.cars.get(otherIdx)
    if (!car || !other) return null
    const carLine = Math.floor(car.progress * this.sectors)
    const otherLine = Math.floor(other.progress * this.sectors)
    if (otherLine > carLine) {
      const reverse = this.lead(otherIdx, carIdx)
      return reverse === null ? null : -reverse
    }

    const carTime = car.crossings.get(otherLine)
    const otherTime = other.crossings.get(otherLine)
    const atCommonLine = carTime !== undefined && otherTime !== undefined ? otherTime - carTime : null
    if (carLine === otherLine) return atCommonLine

    const nextLineTime = car.crossings.get(otherLine + 1)
    const sinceNextLine = nextLineTime === undefined ? null : this.lastTimeSec - nextLineTime
    if (atCommonLine === null) return sinceNextLine
    return sinceNextLine === null ? atCommonLine : Math.max(atCommonLine, sinceNextLine)
  }

  private updateCar(timeSec: number, sample: TimingSample): void {
    const { carIdx, lapsCompleted, lapDistPct } = sample
    const track = this.cars.get(carIdx)

    if (!(lapDistPct >= 0 && lapDistPct <= 1)) {
      this.cars.delete(carIdx)
      return
    }

    if (!track) {
      if (lapDistPct < ANCHOR_MIN_PCT || lapDistPct > ANCHOR_MAX_PCT) return
      this.cars.set(carIdx, { progress: lapsCompleted + lapDistPct, timeSec, crossings: new Map() })
      return
    }

    let step = lapDistPct - (track.progress - Math.floor(track.progress))
    if (step < -0.5) step += 1
    else if (step > 0.5) step -= 1
    if (Math.abs(step) > MAX_STEP_LAPS) {
      this.cars.delete(carIdx)
      return
    }

    const from = track.progress
    const to = from + step
    if (step > 0) {
      const duration = timeSec - track.timeSec
      for (let index = Math.floor(from * this.sectors) + 1; index <= Math.floor(to * this.sectors); index++) {
        const fraction = (index / this.sectors - from) / step
        track.crossings.set(index, track.timeSec + fraction * duration)
      }
      const oldest = Math.floor(to * this.sectors) - this.keepLaps * this.sectors
      for (const index of track.crossings.keys()) {
        if (index >= oldest) break
        track.crossings.delete(index)
      }
    }
    track.progress = to
    track.timeSec = timeSec
  }
}
