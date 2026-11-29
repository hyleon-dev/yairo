import { describe, expect, it } from 'vitest'
import { LapHistory } from './lapHistory'

const tick = (lapsCompleted: number, lastLapTime: number, inPit = false) => [{ carIdx: 1, lapsCompleted, lastLapTime, inPit }]

describe('LapHistory', () => {
  it('skips the lap time seen at the first tick', () => {
    const history = new LapHistory()
    history.update(tick(4, 90))
    expect(history.get(1)).toEqual([])
  })

  it('records a lap when the lap time changes, also a few ticks after the counter', () => {
    const history = new LapHistory()
    history.update(tick(4, 90))
    history.update(tick(5, 90))
    history.update(tick(5, 89.5))
    expect(history.get(1)).toEqual([{ lap: 5, time: 89.5, pit: false }])
  })

  it('marks laps with a pit visit', () => {
    const history = new LapHistory()
    history.update(tick(4, 90))
    history.update(tick(4, 90, true))
    history.update(tick(5, 120, false))
    history.update(tick(6, 91))
    expect(history.get(1).map((entry) => entry.pit)).toEqual([true, false])
  })
})
