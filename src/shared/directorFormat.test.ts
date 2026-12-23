import { describe, expect, it } from 'vitest'
import type { DirectorCarStints, DirectorEvent, DirectorFrame, DirectorStint } from './director'
import { canReplay, driveRuleStatus, driveTimes, formatIRating, formatPositionsGained, positionsGained, replayAvailable, stintDriverIndex } from './directorFormat'

describe('positionsGained', () => {
  it('counts class positions since the start', () => {
    expect(positionsGained({ startClassPosition: 8, classPosition: 5 })).toBe(3)
    expect(positionsGained({ startClassPosition: 2, classPosition: 4 })).toBe(-2)
    expect(positionsGained({ startClassPosition: 3, classPosition: 3 })).toBe(0)
  })

  it('is unknown without start or position', () => {
    expect(positionsGained({ startClassPosition: null, classPosition: 5 })).toBeNull()
    expect(positionsGained({ startClassPosition: 4, classPosition: 0 })).toBeNull()
  })

  it('formats gains, losses and nothing', () => {
    expect(formatPositionsGained(3)).toBe('▲ 3')
    expect(formatPositionsGained(-2)).toBe('▼ 2')
    expect(formatPositionsGained(0)).toBe('–')
    expect(formatPositionsGained(null)).toBe('–')
  })
})

describe('formatIRating', () => {
  it('shortens thousands and hides missing values', () => {
    expect(formatIRating(2412)).toBe('2.4k')
    expect(formatIRating(850)).toBe('850')
    expect(formatIRating(0)).toBeNull()
    expect(formatIRating(null)).toBeNull()
  })
})

describe('canReplay', () => {
  const frame = (extra: Partial<DirectorFrame> = {}): DirectorFrame =>
    ({ sim: 'iracing', isDriving: false, session: { sessionNum: 2, timeSec: 500 }, ...extra }) as DirectorFrame
  const event = (extra: Partial<DirectorEvent> = {}): DirectorEvent =>
    ({ id: 1, type: 'overtake', sessionTimeSec: 400, sessionNum: 2, car: null, otherCar: null, ...extra }) as DirectorEvent

  it('allows events of the current session in iRacing', () => {
    expect(canReplay(event(), frame())).toBe(true)
    // Saved before sessionNum existed: belongs to the current session.
    expect(canReplay(event({ sessionNum: undefined }), frame())).toBe(true)
  })

  it('refuses other sessions, later times, driving and sims without replay control', () => {
    expect(canReplay(event({ sessionNum: 1 }), frame())).toBe(false)
    expect(canReplay(event({ sessionTimeSec: 600 }), frame())).toBe(false)
    expect(canReplay(event(), frame({ isDriving: true }))).toBe(false)
    expect(canReplay(event(), frame({ sim: 'lmu' }))).toBe(false)
    expect(replayAvailable(null)).toBe(false)
  })
})

describe('driveTimes', () => {
  const stint = (driverId: number, driverName: string, startTimeSec: number, endTimeSec: number | null) =>
    ({ driverId, driverName, startTimeSec, endTimeSec }) as DirectorStint
  const data: DirectorCarStints = {
    carIdx: 1,
    stints: [stint(1, 'A', 0, 100), stint(2, 'B', 130, 300), stint(1, 'A', 330, null)],
    drivers: [
      { driverId: 1, driverName: 'A', driveSec: 100 },
      { driverId: 2, driverName: 'B', driveSec: 170 }
    ]
  }

  it('adds the running stint to its driver', () => {
    expect(driveTimes(data, 400)).toEqual([170, 170])
  })

  it('finds the driver of a stint by id, else by name', () => {
    expect(stintDriverIndex(data, { driverId: 2, driverName: 'renamed' })).toBe(1)
    expect(stintDriverIndex({ ...data, drivers: [{ driverId: null, driverName: 'X', driveSec: 0 }] }, { driverId: null, driverName: 'X' })).toBe(0)
  })
})

describe('driveRuleStatus', () => {
  it('shows the time to the minimum, then the time left to the maximum', () => {
    expect(driveRuleStatus(600, 30, 120)).toEqual({ kind: 'toMin', sec: 1200 })
    expect(driveRuleStatus(3600, 30, 120)).toEqual({ kind: 'left', sec: 3600 })
    expect(driveRuleStatus(7500, 30, 120)).toEqual({ kind: 'over', sec: 300 })
  })

  it('has no status without rules', () => {
    expect(driveRuleStatus(600, 0, 0)).toBeNull()
    expect(driveRuleStatus(3600, 30, 0)).toBeNull()
  })
})
