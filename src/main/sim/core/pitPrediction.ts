import type { DirectorCar, DirectorPitWindow } from '../../../shared/director'

export type PitPredictionCar = Pick<
  DirectorCar,
  'carIdx' | 'classId' | 'classPosition' | 'gapToClassLeaderSec' | 'lapsDownToLeader' | 'status'
>

// Seconds behind the class leader. The measured gap has whole laps in it, the sim's own gap may not.
// Then a reference lap per lap is the minimum. null if unknown.
function raceTime(car: PitPredictionCar, refLapSec: number): number | null {
  if (car.status === 'out' || car.classPosition <= 0) return null
  if (car.classPosition === 1) return 0
  if (car.gapToClassLeaderSec === null) return null
  return Math.max(car.gapToClassLeaderSec, car.lapsDownToLeader * refLapSec)
}

// Where the car would rejoin in its class after a stop now. Cars in the pits count with their current time.
export function predictPitWindow(
  cars: PitPredictionCar[],
  carIdx: number,
  lossSec: number,
  refLapSec: number
): Omit<DirectorPitWindow, 'lossSource' | 'ghostLapDistPct'> | null {
  const car = cars.find((entry) => entry.carIdx === carIdx)
  if (!car) return null
  const own = raceTime(car, refLapSec)
  if (own === null) return null
  const after = own + lossSec
  let ahead: DirectorPitWindow['ahead'] = null
  let behind: DirectorPitWindow['behind'] = null
  let position = 1
  for (const other of cars) {
    if (other.carIdx === carIdx || other.classId !== car.classId) continue
    const time = raceTime(other, refLapSec)
    if (time === null) continue
    if (time < after) {
      position++
      if (!ahead || after - time < ahead.gapSec) ahead = { carIdx: other.carIdx, gapSec: after - time }
    } else if (!behind || time - after < behind.gapSec) {
      behind = { carIdx: other.carIdx, gapSec: time - after }
    }
  }
  return { carIdx, lossSec, classPosition: position, ahead, behind }
}

// Median of the last clean laps, the last lap as fallback. null without a lap.
export function referenceLapSec(laps: { time: number; pit: boolean }[], fallbackSec: number): number | null {
  const clean = laps.filter((lap) => !lap.pit && lap.time > 0).slice(-5).map((lap) => lap.time).sort((a, b) => a - b)
  if (clean.length === 0) return fallbackSec > 0 ? fallbackSec : null
  const mid = Math.floor(clean.length / 2)
  return clean.length % 2 === 1 ? clean[mid] : (clean[mid - 1] + clean[mid]) / 2
}
