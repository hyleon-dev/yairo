import { median } from '../../../shared/utils'
import type { TimingLoops } from './timingLoops'

// Learns the time a pit stop costs per class. The stretch from a bit before the pit entry to a bit after
// the pit exit is compared with the same stretch one lap earlier. This includes braking and accelerating,
// and works when the pit lane crosses the start/finish line (lap time -1 there, live check Michigan).

export interface PitLossSample {
  carIdx: number
  classId: number
  // Pit lane, pit entry or pit stall.
  inPits: boolean
}

export interface PitLossInfo {
  lossSec: number | null
  samples: number
}

// Mini-sectors before the pit entry and after the pit exit (200 per lap = 5 % of the lap).
const MARGIN_LINES = 10
const KEEP_SAMPLES = 10
// A stop with repairs or a drive-through is no normal stop.
const OUTLIER_FACTOR = 2

interface PendingStop {
  entryLine: number
  exitLine: number | null
  // A caution or red flag during the stop makes the sample worthless.
  spoiled: boolean
}

// A full pit lane only makes stops longer (live: up to 41 s wait for the exit), so the faster stops count.
function typicalLoss(samples: number[]): number {
  return [...samples].sort((a, b) => a - b)[Math.floor((samples.length - 1) / 4)]
}

export class PitLossLearner {
  private pending = new Map<number, PendingStop>()
  private wasInPits = new Map<number, boolean>()
  private samplesByClass = new Map<number, number[]>()

  constructor(private timing: TimingLoops) {}

  reset(): void {
    this.pending.clear()
    this.wasInPits.clear()
    this.samplesByClass.clear()
  }

  get(classId: number): PitLossInfo {
    const samples = this.samplesByClass.get(classId) ?? []
    return { lossSec: samples.length > 0 ? typicalLoss(samples) : null, samples: samples.length }
  }

  exportState(): [classId: number, samples: number[]][] {
    return [...this.samplesByClass].map(([classId, samples]) => [classId, [...samples]])
  }

  importState(state: [classId: number, samples: number[]][]): void {
    for (const [classId, samples] of state) this.samplesByClass.set(classId, samples.slice(-KEEP_SAMPLES))
  }

  // green = race running without caution or red flag. Call after TimingLoops.update() of the same tick.
  update(green: boolean, cars: PitLossSample[]): void {
    for (const { carIdx, classId, inPits } of cars) {
      const was = this.wasInPits.get(carIdx)
      this.wasInPits.set(carIdx, inPits)
      const line = this.timing.lastLine(carIdx)
      let stop = this.pending.get(carIdx)
      if (line === null) {
        this.pending.delete(carIdx)
        continue
      }
      if (inPits && was === false) {
        stop = { entryLine: line, exitLine: null, spoiled: false }
        this.pending.set(carIdx, stop)
      }
      if (!stop) continue
      if (!green) stop.spoiled = true
      if (!inPits && stop.exitLine === null) stop.exitLine = line
      if (stop.exitLine !== null && line >= stop.exitLine + MARGIN_LINES) {
        this.pending.delete(carIdx)
        if (!stop.spoiled) this.addSample(classId, this.measure(carIdx, stop.entryLine, stop.exitLine))
      }
    }
  }

  private measure(carIdx: number, entryLine: number, exitLine: number): number | null {
    const from = entryLine - MARGIN_LINES
    const to = exitLine + MARGIN_LINES
    const lap = this.timing.sectors
    const times = [from, to, from - lap, to - lap].map((line) => this.timing.crossingTime(carIdx, line))
    if (times.some((time) => time === null)) return null
    const [start, end, normalStart, normalEnd] = times as number[]
    return end - start - (normalEnd - normalStart)
  }

  private addSample(classId: number, lossSec: number | null): void {
    if (lossSec === null || lossSec <= 0) return
    const samples = this.samplesByClass.get(classId) ?? []
    // From two samples on, so a first stop with repairs does not block all normal ones.
    if (samples.length >= 2) {
      const current = median(samples)
      if (lossSec > OUTLIER_FACTOR * current || lossSec < current / OUTLIER_FACTOR) return
    }
    this.samplesByClass.set(classId, [...samples, lossSec].slice(-KEEP_SAMPLES))
  }
}
