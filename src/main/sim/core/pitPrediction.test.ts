import { describe, expect, it } from 'vitest'
import { predictPitWindow, referenceLapSec, type PitPredictionCar } from './pitPrediction'

function car(carIdx: number, classPosition: number, gap: number | null, extra: Partial<PitPredictionCar> = {}): PitPredictionCar {
  return { carIdx, classId: 1, classPosition, gapToClassLeaderSec: gap, lapsDownToLeader: 0, status: 'running', ...extra }
}

const field = [car(1, 1, null), car(2, 2, 5), car(3, 3, 12), car(4, 4, 30), car(5, 5, 50)]

describe('predictPitWindow', () => {
  it('finds the position and the cars around the rejoin point', () => {
    // Car 2 at 5 s + 30 s = 35 s: behind car 4 (30 s), ahead of car 5 (50 s).
    const result = predictPitWindow(field, 2, 30, 100)
    expect(result).toMatchObject({ classPosition: 4, ahead: { carIdx: 4 }, behind: { carIdx: 5 } })
    expect(result?.ahead?.gapSec).toBeCloseTo(5)
    expect(result?.behind?.gapSec).toBeCloseTo(15)
  })

  it('keeps the leader in front when the gap is big enough', () => {
    const result = predictPitWindow([car(1, 1, null), car(2, 2, 40)], 1, 30, 100)
    expect(result).toMatchObject({ classPosition: 1, ahead: null, behind: { carIdx: 2 } })
  })

  it('does not add the laps again to a measured gap', () => {
    const cars = [...field, car(6, 6, 104, { lapsDownToLeader: 1 })]
    expect(predictPitWindow(cars, 5, 30, 90)?.behind?.gapSec).toBeCloseTo(24)
  })

  it('counts at least a lap time per lap for a gap without the laps', () => {
    const cars = [...field, car(6, 6, 10, { lapsDownToLeader: 1 })]
    expect(predictPitWindow(cars, 5, 70, 100)).toMatchObject({ classPosition: 6, ahead: { carIdx: 6 }, behind: null })
  })

  it('counts cars in the pits, skips other classes and cars that are out', () => {
    const cars = [
      ...field,
      car(7, 6, 36, { status: 'pit' }),
      car(8, 1, null, { classId: 2 }),
      car(9, 7, 34, { status: 'out' })
    ]
    expect(predictPitWindow(cars, 2, 30, 100)).toMatchObject({ classPosition: 4, behind: { carIdx: 7 } })
  })

  it('has no result for an unknown car or gap', () => {
    expect(predictPitWindow(field, 42, 30, 100)).toBeNull()
    expect(predictPitWindow([car(1, 1, null), car(2, 2, null)], 2, 30, 100)).toBeNull()
  })
})

describe('referenceLapSec', () => {
  it('takes the median of the clean laps', () => {
    const laps = [
      { time: 101, pit: false },
      { time: 140, pit: true },
      { time: 99, pit: false },
      { time: 100, pit: false }
    ]
    expect(referenceLapSec(laps, 0)).toBe(100)
    expect(referenceLapSec([], 98)).toBe(98)
    expect(referenceLapSec([], -1)).toBeNull()
  })
})
