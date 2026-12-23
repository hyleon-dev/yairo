import { describe, expect, it } from 'vitest'
import { closestPair, findBattles, tightestPair } from './battleFinder'
import { DEFAULT_DIRECTOR_SETTINGS, type DirectorCar, type DirectorFrame } from './director'

const settings = DEFAULT_DIRECTOR_SETTINGS.battleFinder

// interval = gap to the car ahead in the class, null for the class leader.
function car(carIdx: number, classPosition: number, intervalSec: number | null, patch: Partial<DirectorCar> = {}) {
  return {
    carIdx,
    classId: 1,
    classPosition,
    intervalSec,
    intervalTrendPerLapSec: null,
    lapsDownToAhead: 0,
    status: 'running',
    ...patch
  } as DirectorCar
}

function frame(cars: DirectorCar[], session: Partial<DirectorFrame['session']> = {}): DirectorFrame {
  return {
    session: { isRace: true, state: 'racing', ...session },
    classes: [{ classId: 1 }, { classId: 2 }],
    cars
  } as unknown as DirectorFrame
}

describe('findBattles', () => {
  it('finds a pair and marks the fight for the lead', () => {
    const groups = findBattles(frame([car(0, 1, null), car(1, 2, 0.4), car(2, 3, 3)]), settings)
    expect(groups).toEqual([{ classId: 1, carIdxs: [0, 1], gaps: [0.4], trends: [null], isLead: true }])
  })

  it('joins a train and splits it at a gap', () => {
    const cars = [car(0, 1, null), car(1, 2, 2), car(2, 3, 0.5), car(3, 4, 0.8), car(4, 5, 0.3), car(5, 6, 1.5), car(6, 7, 0.9)]
    const groups = findBattles(frame(cars), settings)
    expect(groups.map((group) => group.carIdxs)).toEqual([
      [1, 2, 3, 4],
      [5, 6]
    ])
    expect(groups[0].isLead).toBe(false)
    expect(tightestPair(groups[0])).toEqual({ aheadCarIdx: 3, behindCarIdx: 4, gapSec: 0.3 })
  })

  it('uses the threshold from the settings', () => {
    const cars = [car(0, 1, null), car(1, 2, 1.4)]
    expect(findBattles(frame(cars), settings)).toHaveLength(0)
    expect(findBattles(frame(cars), { ...settings, maxGapSec: 1.5 })).toHaveLength(1)
  })

  it('skips lapped cars unless switched on', () => {
    const cars = [car(0, 1, null), car(1, 2, 0.5, { lapsDownToAhead: 1 })]
    expect(findBattles(frame(cars), settings)).toHaveLength(0)
    expect(findBattles(frame(cars), { ...settings, includeLapped: true })).toHaveLength(1)
  })

  it('skips cars in the pits and other classes', () => {
    const inPit = [car(0, 1, null), car(1, 2, 0.5, { status: 'pit' })]
    expect(findBattles(frame(inPit), settings)).toHaveLength(0)
    const otherClass = [car(0, 1, null), car(1, 1, null, { classId: 2 })]
    expect(findBattles(frame(otherClass), settings)).toHaveLength(0)
  })

  it('is empty outside a running race', () => {
    const cars = [car(0, 1, null), car(1, 2, 0.5)]
    expect(findBattles(frame(cars, { state: 'checkered' }), settings)).toHaveLength(0)
    expect(findBattles(frame(cars, { isRace: false }), settings)).toHaveLength(0)
  })

  it('sorts by gap when switched on', () => {
    const cars = [car(0, 1, null), car(1, 2, 0.9), car(2, 3, 2), car(3, 4, 0.2)]
    expect(findBattles(frame(cars), { ...settings, sortByGap: true }).map((group) => group.carIdxs[0])).toEqual([2, 0])
  })
})

describe('closestPair', () => {
  const cars = [
    car(0, 1, null),
    car(1, 2, 0.6),
    car(10, 1, null, { classId: 2 }),
    car(11, 2, 0.2, { classId: 2 })
  ]

  it('takes the tower class first, else the whole field', () => {
    const groups = findBattles(frame(cars), settings)
    expect(closestPair(groups, 1)?.behindCarIdx).toBe(1)
    expect(closestPair(groups, null)?.behindCarIdx).toBe(11)
    expect(closestPair([], null)).toBeNull()
  })
})
