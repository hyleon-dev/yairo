const MAX_HISTORY = 11

interface Entry {
  aheadCarIdx: number
  lastLaps: number
  // Interval to the car ahead at each completed lap, oldest first.
  history: number[]
}

// Interval trend per car for the close battles list. A new car ahead starts a new history.
export class IntervalTrends {
  private byCarIdx = new Map<number, Entry>()

  reset(): void {
    this.byCarIdx.clear()
  }

  sample(carIdx: number, aheadCarIdx: number | null, lapsCompleted: number, intervalSec: number | null): void {
    if (aheadCarIdx === null) {
      this.byCarIdx.delete(carIdx)
      return
    }
    const entry = this.byCarIdx.get(carIdx)
    if (!entry || entry.aheadCarIdx !== aheadCarIdx) {
      this.byCarIdx.set(carIdx, { aheadCarIdx, lastLaps: lapsCompleted, history: [] })
      return
    }
    if (lapsCompleted > entry.lastLaps && intervalSec !== null) {
      entry.history = [...entry.history, intervalSec].slice(-MAX_HISTORY)
    }
    entry.lastLaps = lapsCompleted
  }

  // Same calculation as the battle trend in battles.ts.
  trend(carIdx: number, trendLaps: number): number | null {
    const samples = (this.byCarIdx.get(carIdx)?.history ?? []).slice(-(trendLaps + 1))
    return samples.length >= 2 ? (samples[samples.length - 1] - samples[0]) / (samples.length - 1) : null
  }
}
