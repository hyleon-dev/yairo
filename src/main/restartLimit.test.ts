import { describe, expect, it } from 'vitest'
import { RestartLimit } from './restartLimit'

describe('RestartLimit', () => {
  it('restarts soon, but at most 3 times per minute', () => {
    const limit = new RestartLimit()
    const starts: number[] = []
    let now = 0
    for (let i = 0; i < 8; i++) {
      now += limit.nextDelayMs(now)
      starts.push(now)
    }
    expect(starts.slice(0, 3)).toEqual([1000, 2000, 3000])
    for (let i = 3; i < starts.length; i++) expect(starts[i] - starts[i - 3]).toBeGreaterThanOrEqual(60_000)
  })

  it('forgets old crashes', () => {
    const limit = new RestartLimit()
    for (const now of [0, 1000, 2000]) limit.nextDelayMs(now)
    expect(limit.nextDelayMs(200_000)).toBe(1000)
  })
})
