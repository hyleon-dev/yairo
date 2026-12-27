import { describe, expect, it } from 'vitest'
import type { SimSnapshot } from '../snapshot'
import { avgLapTimeSec, exportLapStats, importLapStats, resetLapStats, updateLapStats } from './tracking'

const DRIVER_ID = 7

const snap = (sessionKey: string, sessionTimeSec: number, lapsCompleted: number, lastLapTime: number): SimSnapshot =>
  ({
    session: { sessionKey, sessionTimeSec },
    cars: [{ carIdx: 0, driverId: DRIVER_ID, isLive: true, lapsCompleted, lastLapTime }]
  }) as unknown as SimSnapshot

describe('updateLapStats', () => {
  it('averages valid laps and starts again in a new session', () => {
    updateLapStats(snap('qualify', 10, 1, 95))
    expect(avgLapTimeSec(DRIVER_ID)).toBe(-1)

    updateLapStats(snap('qualify', 100, 2, 92))
    updateLapStats(snap('qualify', 101, 2, 92))
    updateLapStats(snap('qualify', 200, 3, -1))
    updateLapStats(snap('qualify', 290, 4, 90))
    expect(avgLapTimeSec(DRIVER_ID)).toBe(91)

    updateLapStats(snap('race', 5, 0, -1))
    expect(avgLapTimeSec(DRIVER_ID)).toBe(-1)
  })
})

describe('importLapStats', () => {
  it('keeps newer data and skips a car slot with another car', () => {
    resetLapStats()
    const newer = { lapTimeStats: [[DRIVER_ID, { sum: 900, count: 10 }]], lastPitLaps: [[0, 8]] } satisfies Parameters<typeof importLapStats>[0]
    importLapStats(newer, () => true)
    importLapStats({ lapTimeStats: [[DRIVER_ID, { sum: 500, count: 5 }]], lastPitLaps: [[0, 3], [1, 2]] }, (carIdx) => carIdx === 0)
    expect(exportLapStats()).toEqual(newer)
  })
})
