import { describe, expect, it } from 'vitest'
import { estimatedUtcOffsetHours, localSunTimes, sunState, sunTimesUtc } from './sun'

// Within 5 minutes of a reference time "hh:mm".
function near(sec: number | null, hhmm: string): boolean {
  const [h, m] = hhmm.split(':').map(Number)
  return sec !== null && Math.abs(sec - (h * 3600 + m * 60)) <= 300
}

describe('sun', () => {
  it('matches known times for Le Mans in June', () => {
    // Le Mans 47.95 N, 0.22 E, 14 June, CEST (UTC+2): from Paris (05:46 / 21:56) moved 2.1° west.
    const sun = localSunTimes('2026-06-14T00:00:00.000Z', 47.95, 0.22, 2)
    expect(near(sun!.sunriseSec, '05:58')).toBe(true)
    expect(near(sun!.sunsetSec, '22:01')).toBe(true)
  })

  it('matches Daytona in January', () => {
    // Daytona Beach 29.19 N, 81.07 W, 25 January, EST (UTC-5): about 07:15 and 17:57.
    const sun = localSunTimes('2026-01-25', 29.19, -81.07, 0)
    expect(estimatedUtcOffsetHours(-81.07)).toBe(-5)
    expect(near(sun!.sunriseSec, '07:15')).toBe(true)
    expect(near(sun!.sunsetSec, '17:57')).toBe(true)
  })

  it('knows polar day and bad input', () => {
    expect(sunTimesUtc('2026-06-21', 78, 15)).toEqual({ kind: 'polarDay' })
    expect(sunTimesUtc('no date', 10, 10)).toBeNull()
  })

  it('says day or night and the time to the next change', () => {
    const sun = { sunriseSec: 6 * 3600, sunsetSec: 21 * 3600, polar: null }
    expect(sunState(3 * 3600, sun)).toEqual({ night: true, next: 'sunrise', inSec: 3 * 3600 })
    expect(sunState(12 * 3600, sun)).toEqual({ night: false, next: 'sunset', inSec: 9 * 3600 })
    expect(sunState(22 * 3600, sun)).toEqual({ night: true, next: 'sunrise', inSec: 8 * 3600 })
    expect(sunState(22 * 3600, null)).toEqual({ night: true, next: null, inSec: null })
  })
})
