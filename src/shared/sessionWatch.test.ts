import { describe, expect, it } from 'vitest'
import { SessionWatch } from './sessionWatch'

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
