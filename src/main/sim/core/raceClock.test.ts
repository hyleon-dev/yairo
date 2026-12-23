import { describe, expect, it } from 'vitest'
import { parseDegrees, parseEventDate, raceElapsed, timeLimitSec } from './raceClock'

describe('raceClock', () => {
  it('treats 7 days as no time limit', () => {
    expect(timeLimitSec(604800)).toBeNull()
    expect(timeLimitSec(0)).toBeNull()
    expect(timeLimitSec(undefined)).toBeNull()
    expect(timeLimitSec(43200)).toBe(43200)
  })

  it('parses the YAML texts', () => {
    expect(parseDegrees('27.450203 m')).toBeCloseTo(27.450203)
    expect(parseDegrees('-81.07 m')).toBeCloseTo(-81.07)
    expect(parseDegrees(12.5)).toBe(12.5)
    expect(parseDegrees('')).toBeNull()
    expect(parseEventDate('2026-05-15T00:00:00.000Z')).toBe('2026-05-15')
    expect(parseEventDate(new Date(Date.UTC(2026, 5, 14)))).toBe('2026-06-14')
    expect(parseEventDate('15.05.2026')).toBeUndefined()
  })

  it('takes the race time from the sim clock, else from green', () => {
    // 12 h race, 3 h left. The session started 250 s before green.
    expect(raceElapsed(43200, 10800, 32700)).toBe(32400)
    // Lap race or LMU: no total.
    expect(raceElapsed(null, null, 600)).toBe(600)
    expect(raceElapsed(null, 300, null)).toBeNull()
  })
})
