import { describe, expect, it } from 'vitest'
import type { DirectorSession } from '../../../shared/director'
import { hoursMinutes, isQualifying, raceClock, timeOfDay } from './sessionFormat'

function session(extra: Partial<DirectorSession>): DirectorSession {
  return {
    isRace: true,
    state: 'racing',
    leaderLap: 10,
    lapsTotal: null,
    lapsToGo: null,
    raceElapsedSec: null,
    timeRemainSec: null,
    timeTotalSec: null,
    ...extra
  } as DirectorSession
}

describe('isQualifying', () => {
  it('knows the qualifying types of both sims', () => {
    for (const type of ['Qualify', 'Lone Qualify', 'Open Qualify']) expect(isQualifying(type)).toBe(true)
    for (const type of ['Race', 'Practice', 'Offline Testing', 'Warmup']) expect(isQualifying(type)).toBe(false)
  })
})

describe('raceClock', () => {
  it('shows the hour of a long race with the time left', () => {
    const clock = raceClock(session({ timeTotalSec: 86400, raceElapsedSec: 12.5 * 3600, timeRemainSec: 11.5 * 3600 }), 3)
    expect(clock).toEqual({ text: 'Hour 13 / 24', sub: '11:30:00', progress: 12.5 / 24 })
  })

  it('shows elapsed and total time below the hour limit', () => {
    const clock = raceClock(session({ timeTotalSec: 7200, raceElapsedSec: 5091, timeRemainSec: 2109 }), 3)
    expect(clock.text).toBe('1:24:51 / 2:00:00')
    expect(clock.sub).toBeNull()
  })

  it('uses laps in lap races and keeps final lap and finished', () => {
    expect(raceClock(session({ lapsTotal: 300, leaderLap: 121 }), 3)).toEqual({ text: 'Lap 121 / 300', sub: null, progress: 0.4 })
    expect(raceClock(session({ timeTotalSec: 3600, raceElapsedSec: 3600, timeRemainSec: 0 }), 3).text).toBe('Final lap')
    expect(raceClock(session({ state: 'checkered' }), 3)).toEqual({ text: 'Finished', sub: null, progress: 1 })
  })

  it('formats the time of day and hours', () => {
    expect(timeOfDay(3 * 3600 + 42 * 60 + 59)).toBe('03:42')
    expect(timeOfDay(86400 + 60)).toBe('00:01')
    expect(hoursMinutes(4200)).toBe('1:10')
  })
})
