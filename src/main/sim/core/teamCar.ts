import {
  sameDriverName,
  type DirectorBattle,
  type DirectorCarStints,
  type DirectorRival,
  type DirectorTeamDriver
} from '../../../shared/director'
import { driveTimes } from '../../../shared/directorFormat'

// Laps left until the next stop: mean length of the full past stints minus the laps of the running one.
// Stints the director saw only in part do not count. null without a full stint.
export function pitInLaps(data: DirectorCarStints, stintLaps: number): number | null {
  const full = data.stints.filter((stint) => stint.endLap !== null && !stint.incomplete && stint.laps > 0)
  if (full.length === 0) return null
  const mean = full.reduce((sum, stint) => sum + stint.laps, 0) / full.length
  return Math.max(0, Math.round(mean - stintLaps))
}

// Laps the car still has to drive, one lap too many rather than too few. null if the end is not known.
export function raceLapsLeft(
  lapsTotal: number | null,
  timeRemainSec: number | null,
  car: { lapsCompleted: number; avgLapTime: number }
): number | null {
  const byLaps = lapsTotal !== null && lapsTotal > 0 ? lapsTotal - car.lapsCompleted : Infinity
  const byTime = timeRemainSec !== null && car.avgLapTime > 0 ? Math.ceil(Math.max(0, timeRemainSec) / car.avgLapTime) + 1 : Infinity
  const laps = Math.min(byLaps, byTime)
  return Number.isFinite(laps) ? Math.max(0, laps) : null
}

// Drivers seen in the car first, then the ones entered by hand. The running driver is matched by id, else by name.
export function teamDrivers(
  data: DirectorCarStints | null,
  manual: string[],
  current: { driverId: number | null; name: string },
  nowSec: number
): DirectorTeamDriver[] {
  const times = data ? driveTimes(data, nowSec) : []
  const seen = data?.drivers ?? []
  const drivers: DirectorTeamDriver[] = seen.map((driver, index) => ({
    name: driver.driverName,
    driveSec: times[index] ?? 0,
    driving: current.driverId !== null && driver.driverId === current.driverId,
    seen: true
  }))
  for (const name of manual) {
    if (!drivers.some((driver) => sameDriverName(driver.name, name))) {
      drivers.push({ name, driveSec: 0, driving: false, seen: false })
    }
  }
  if (drivers.some((driver) => driver.driving)) return drivers
  const byName = drivers.find((driver) => sameDriverName(driver.name, current.name))
  if (byName) byName.driving = true
  else if (current.name !== '') drivers.unshift({ name: current.name, driveSec: 0, driving: true, seen: true })
  return drivers
}

// Gap of the rival to the favorite (+ = behind) with each open stop counted at the pit loss.
// A rival with fewer stops still has to come in, so it is further behind than the gap says.
export function rivalEntry(
  carIdx: number,
  battle: DirectorBattle,
  rivalStops: number,
  favoriteStops: number,
  pitLossSec: number | null
): DirectorRival {
  const gapSec = battle.gapSec === null || battle.lapsDown > 0 ? null : battle.behindCarIdx === carIdx ? battle.gapSec : -battle.gapSec
  const stopDiff = rivalStops - favoriteStops
  const effectiveGapSec = gapSec === null || pitLossSec === null ? null : gapSec - stopDiff * pitLossSec
  return { carIdx, battle, gapSec, stopDiff, pitLossSec, effectiveGapSec }
}
