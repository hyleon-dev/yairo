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

  it('keeps the laps through export and import', () => {
    const history = new LapHistory()
    history.update(tick(4, 90))
    history.update(tick(5, 89.5))
    const restored = new LapHistory()
    restored.importState(history.exportState())
    expect(restored.get(1)).toEqual([{ lap: 5, time: 89.5, pit: false }])
  })

  it('does not add the last saved lap again after an import', () => {
    const history = new LapHistory()
    history.importState([[1, [{ lap: 5, time: 89.5, pit: false }]]])
    history.update(tick(5, 89.5))
    history.update(tick(6, 90.2))
    expect(history.get(1).map((entry) => entry.lap)).toEqual([5, 6])
  })
})
