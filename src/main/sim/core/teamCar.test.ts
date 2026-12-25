import { describe, expect, it } from 'vitest'
import type { DirectorBattle, DirectorCarStints, DirectorStint } from '../../../shared/director'
import { pitInLaps, raceLapsLeft, rivalEntry, teamDrivers } from './teamCar'

function stint(laps: number, driverId: number, driverName: string, end: boolean, incomplete = false): DirectorStint {
  return {
    driverId,
    driverName,
    startLap: 0,
    endLap: end ? laps : null,
    startTimeSec: 0,
    endTimeSec: end ? 100 : null,
    startClassPosition: null,
    endClassPosition: null,
    laps,
    avgLapSec: null,
    bestLapSec: null,
    pitLaneSec: null,
    stallSec: null,
    incomplete
  }
}

function carStints(stints: DirectorStint[]): DirectorCarStints {
  return {
    carIdx: 4,
    stints,
    drivers: [
      { driverId: 1, driverName: 'Anna Berg', driveSec: 600 },
      { driverId: 2, driverName: 'Ben Kurz', driveSec: 0 }
    ]
  }
}

describe('pitInLaps', () => {
  it('takes the mean of the full stints minus the running laps', () => {
    const data = carStints([stint(20, 1, 'Anna Berg', true), stint(22, 2, 'Ben Kurz', true), stint(5, 1, 'Anna Berg', false)])
    expect(pitInLaps(data, 5)).toBe(16)
    expect(pitInLaps(data, 30)).toBe(0)
  })

  it('ignores stints seen only in part and needs one full stint', () => {
    expect(pitInLaps(carStints([stint(8, 1, 'Anna Berg', true, true), stint(3, 2, 'Ben Kurz', false)]), 3)).toBeNull()
  })
})

describe('raceLapsLeft', () => {
  const car = { lapsCompleted: 10, avgLapTime: 100 }

  it('counts the lap after the time is up', () => {
    expect(raceLapsLeft(null, 850, car)).toBe(10)
    expect(raceLapsLeft(null, 0, car)).toBe(1)
  })

  it('takes the limit that ends the race first', () => {
    expect(raceLapsLeft(15, 3600, car)).toBe(5)
  })

  it('does not know the end without a limit or a lap time', () => {
    expect(raceLapsLeft(null, null, car)).toBeNull()
    expect(raceLapsLeft(null, 850, { ...car, avgLapTime: -1 })).toBeNull()
  })
})

describe('teamDrivers', () => {
  const data = carStints([stint(20, 1, 'Anna Berg', true), stint(2, 2, 'Ben Kurz', false)])

  it('marks the driver by id and adds manual names once', () => {
    const drivers = teamDrivers(data, ['ben kurz', 'Carl Lang'], { driverId: 2, name: 'Ben Kurz' }, 100)
    expect(drivers.map((driver) => [driver.name, driver.driving, driver.seen])).toEqual([
      ['Anna Berg', false, true],
      ['Ben Kurz', true, true],
      ['Carl Lang', false, false]
    ])
  })

  it('matches a manual name when the car has no stints', () => {
    const drivers = teamDrivers(null, ['Carl Lang'], { driverId: null, name: 'carl lang ' }, 0)
    expect(drivers).toEqual([{ name: 'Carl Lang', driveSec: 0, driving: true, seen: false }])
  })
})

describe('rivalEntry', () => {
  const battle = (ahead: number, behind: number, gapSec: number | null): DirectorBattle => ({
    aheadCarIdx: ahead,
    behindCarIdx: behind,
    gapSec,
    lapsDown: 0,
    trendPerLapSec: null,
    history: [],
    lapsToCatch: null
  })

  it('signs the gap from the favorite view', () => {
    expect(rivalEntry(7, battle(1, 7, 4), 1, 1, null).gapSec).toBe(4)
    expect(rivalEntry(7, battle(7, 1, 4), 1, 1, null).gapSec).toBe(-4)
  })

  it('counts the open stops of the rival at the pit loss', () => {
    // Rival 10 s ahead, but one stop less: effectively 15 s behind.
    const entry = rivalEntry(7, battle(7, 1, 10), 1, 2, 25)
    expect(entry.stopDiff).toBe(-1)
    expect(entry.effectiveGapSec).toBe(15)
    expect(rivalEntry(7, battle(7, 1, 10), 1, 2, null).effectiveGapSec).toBeNull()
  })
})
