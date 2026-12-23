import { describe, expect, it } from 'vitest'
import { IntervalTrends } from './intervalTrends'

describe('IntervalTrends', () => {
  it('takes one sample per completed lap', () => {
    const trends = new IntervalTrends()
    trends.sample(2, 1, 4, 1.2)
    trends.sample(2, 1, 5, 1.0)
    trends.sample(2, 1, 5, 0.9)
    trends.sample(2, 1, 6, 0.8)
    expect(trends.trend(2, 3)).toBeCloseTo(-0.2)
  })

  it('starts again when the car ahead changes', () => {
    const trends = new IntervalTrends()
    trends.sample(2, 1, 4, 1.2)
    trends.sample(2, 1, 5, 1.0)
    trends.sample(2, 1, 6, 0.8)
    trends.sample(2, 3, 6, 0.5)
    trends.sample(2, 3, 7, 0.6)
    expect(trends.trend(2, 3)).toBeNull()
    trends.sample(2, 3, 8, 0.7)
    expect(trends.trend(2, 3)).toBeCloseTo(0.1)
  })
})
