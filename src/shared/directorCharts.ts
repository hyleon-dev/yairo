import type { DirectorHistoryLap } from './director'

// Series colors of the history charts, dark steps of the dataviz default palette. Checked on the
// graphics background #15151e with the skill's validator (slots 1 to 6, all checks pass).
export const CHART_COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23']

export interface PaceLap {
  lap: number
  lapTimeSec: number
  // Counts for the trend: no pit, no caution, no outlier.
  clean: boolean
}

export interface PaceStint {
  // Counted from the first recorded stint, 1 = first.
  number: number
  laps: PaceLap[]
  // Seconds per lap, + = slower. null with fewer than 3 clean laps.
  trend: { slope: number; intercept: number } | null
}

// Slower than the median of the stint by this factor counts as an outlier (traffic, mistake).
const OUTLIER_FACTOR = 1.04
const MIN_TREND_LAPS = 3

// Least squares line through the points, null with fewer than 2 points or one x value.
export function linearTrend(points: { x: number; y: number }[]): { slope: number; intercept: number } | null {
  const n = points.length
  if (n < 2) return null
  const meanX = points.reduce((sum, p) => sum + p.x, 0) / n
  const meanY = points.reduce((sum, p) => sum + p.y, 0) / n
  let sxx = 0
  let sxy = 0
  for (const p of points) {
    sxx += (p.x - meanX) ** 2
    sxy += (p.x - meanX) * (p.y - meanY)
  }
  if (sxx === 0) return null
  const slope = sxy / sxx
  return { slope, intercept: meanY - slope * meanX }
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
}

// The running and the previous stint, oldest first. A pit lap (in-lap or out-lap) splits two stints.
export function paceStints(laps: DirectorHistoryLap[], count = 2): PaceStint[] {
  const groups: DirectorHistoryLap[][] = [[]]
  for (const lap of laps) {
    if (lap.pit) {
      if (groups[groups.length - 1].length > 0) groups.push([])
      continue
    }
    groups[groups.length - 1].push(lap)
  }
  const timedGroups = groups.filter((group) => group.some((lap) => lap.lapTimeSec !== null))
  const first = Math.max(0, timedGroups.length - count)
  return timedGroups
    .slice(first)
    .map((group, index) => {
      const timed = group.filter((lap): lap is DirectorHistoryLap & { lapTimeSec: number } => lap.lapTimeSec !== null)
      const green = timed.filter((lap) => !lap.yellow).map((lap) => lap.lapTimeSec)
      const limit = green.length > 0 ? median(green) * OUTLIER_FACTOR : -Infinity
      const paceLaps = timed.map((lap) => ({
        lap: lap.lap,
        lapTimeSec: lap.lapTimeSec,
        clean: !lap.yellow && lap.lapTimeSec <= limit
      }))
      const clean = paceLaps.filter((lap) => lap.clean).map((lap) => ({ x: lap.lap, y: lap.lapTimeSec }))
      return {
        number: first + index + 1,
        laps: paceLaps,
        trend: clean.length >= MIN_TREND_LAPS ? linearTrend(clean) : null
      }
    })
}

// Round tick values from min to max, about count of them.
export function niceTicks(min: number, max: number, count: number): number[] {
  if (!Number.isFinite(min) || !Number.isFinite(max) || max <= min) return [min]
  const raw = (max - min) / Math.max(1, count)
  const magnitude = 10 ** Math.floor(Math.log10(raw))
  const step = [1, 2, 5, 10].map((f) => f * magnitude).find((s) => s >= raw) ?? 10 * magnitude
  const ticks: number[] = []
  for (let value = Math.ceil(min / step) * step; value <= max + step * 1e-9; value += step) {
    ticks.push(Number(value.toFixed(10)))
  }
  return ticks
}

// Moves labels apart so that two of them are at least gap apart, keeping their order. Returns new y values.
export function spreadLabels(ys: number[], gap: number, min: number, max: number): number[] {
  const order = ys.map((y, index) => ({ y, index })).sort((a, b) => a.y - b.y)
  const placed = order.map((entry) => entry.y)
  for (let i = 1; i < placed.length; i++) placed[i] = Math.max(placed[i], placed[i - 1] + gap)
  const overflow = placed.length > 0 ? placed[placed.length - 1] - max : 0
  if (overflow > 0) {
    placed[placed.length - 1] -= overflow
    for (let i = placed.length - 2; i >= 0; i--) placed[i] = Math.min(placed[i], placed[i + 1] - gap)
  }
  const result: number[] = []
  order.forEach((entry, i) => (result[entry.index] = Math.max(min, placed[i])))
  return result
}

const TIME_STEPS_SEC = [60, 120, 300, 600, 900, 1800, 3600, 7200, 10800, 21600]

// Ticks for a time axis in seconds, on round minutes or hours, at most about count of them.
export function timeTicks(minSec: number, maxSec: number, count: number): number[] {
  const step = TIME_STEPS_SEC.find((s) => (maxSec - minSec) / s <= count) ?? TIME_STEPS_SEC[TIME_STEPS_SEC.length - 1]
  const ticks: number[] = []
  for (let value = Math.ceil(minSec / step) * step; value <= maxSec; value += step) ticks.push(value)
  return ticks
}
