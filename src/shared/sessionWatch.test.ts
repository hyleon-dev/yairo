import { describe, expect, it } from 'vitest'
import { EventWatch, SessionWatch } from './sessionWatch'

describe('SessionWatch', () => {
  it('reports the first session and a key change', () => {
    const watch = new SessionWatch()
    expect(watch.changed('a', 10, false)).toBe(true)
    expect(watch.changed('a', 11, false)).toBe(false)
    expect(watch.changed('b', 0, false)).toBe(true)
  })

  it('reports a restart when the time runs backwards', () => {
    const watch = new SessionWatch()
    watch.changed('race', 97.6, false)
    expect(watch.changed('race', 0, false)).toBe(true)
  })

  it('ignores small time jitter and time jumps in a replay', () => {
    const watch = new SessionWatch()
    watch.changed('race', 100, false)
    expect(watch.changed('race', 99.5, false)).toBe(false)
    expect(watch.changed('race', 20, true)).toBe(false)
  })
})

describe('EventWatch', () => {
  const at = (eventKey: string, sessionNum: number, timeSec: number) => ({ eventKey, sessionNum, timeSec })

  it('stays quiet from practice to the race of one event', () => {
    const watch = new EventWatch()
    expect(watch.changed(at('a', 0, 500))).toBe(false)
    expect(watch.changed(at('a', 1, 0))).toBe(false)
    expect(watch.changed(at('a', 2, 0))).toBe(false)
  })

  it('reports another event, an earlier session and a restart', () => {
    const watch = new EventWatch()
    watch.changed(at('a', 2, 900))
    expect(watch.changed(at('b', 2, 950))).toBe(true)
    expect(watch.changed(at('b', 0, 960))).toBe(true)
    expect(watch.changed(at('b', 0, 5))).toBe(true)
  })
})
