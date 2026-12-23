// Detects a newly completed lap of one tower row, for the lap time flyout.

// iRacing writes the lap time a moment after the line, sometimes before it.
export const LAP_TIME_WAIT_MS = 3000

export interface LapWatch {
  lapsCompleted: number
  // Last lap time that was shown or already known, so it is not shown twice.
  knownLapTime: number
  // Lap completed, lap time still the old one.
  waitingSinceMs: number | null
}

export interface LapWatchCar {
  lapsCompleted: number
  lastLapTime: number
  status: 'running' | 'pit' | 'out'
}

// show: lap time to show now, null = nothing. A row seen first shows nothing.
export function watchLap(prev: LapWatch | null, car: LapWatchCar, nowMs: number): { watch: LapWatch; show: number | null } {
  if (!prev) return { watch: { lapsCompleted: car.lapsCompleted, knownLapTime: car.lastLapTime, waitingSinceMs: null }, show: null }

  let waitingSinceMs = prev.waitingSinceMs
  if (car.lapsCompleted > prev.lapsCompleted) waitingSinceMs = nowMs
  else if (car.lapsCompleted < prev.lapsCompleted) waitingSinceMs = null
  if (waitingSinceMs !== null && nowMs - waitingSinceMs > LAP_TIME_WAIT_MS) waitingSinceMs = null

  const newTime = car.lastLapTime > 0 && car.lastLapTime !== prev.knownLapTime
  const watch = { lapsCompleted: car.lapsCompleted, knownLapTime: prev.knownLapTime, waitingSinceMs }
  if (waitingSinceMs === null || !newTime) return { watch, show: null }

  const show = car.status === 'running' ? car.lastLapTime : null
  return { watch: { ...watch, knownLapTime: car.lastLapTime, waitingSinceMs: null }, show }
}
