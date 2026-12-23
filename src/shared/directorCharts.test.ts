import { describe, expect, it } from 'vitest'
import type { DirectorHistoryLap } from './director'
import { linearTrend, niceTicks, paceStints, spreadLabels, timeTicks } from './directorCharts'

function lap(n: number, lapTimeSec: number | null, patch: Partial<DirectorHistoryLap> = {}): DirectorHistoryLap {
  return { lap: n, timeSec: n * 90, classPosition: 1, lapTimeSec, pit: false, yellow: false, driverId: 1, ...patch }
}

describe('linearTrend', () => {
  it('fits a line', () => {
    const trend = linearTrend([
      { x: 1, y: 90 },
      { x: 2, y: 90.1 },
      { x: 3, y: 90.2 }
    ])
    expect(trend?.slope).toBeCloseTo(0.1)
    expect(trend?.intercept).toBeCloseTo(89.9)
  })

  it('needs two different x values', () => {
    expect(linearTrend([{ x: 1, y: 90 }])).toBeNull()
    expect(linearTrend([{ x: 1, y: 90 }, { x: 1, y: 91 }])).toBeNull()
  })
})

describe('paceStints', () => {
  it('splits at pit laps and keeps the last two stints', () => {
    const laps = [
      lap(1, 92),
      lap(2, 90, { pit: true }),
      lap(3, 95, { pit: true }),
      lap(4, 90),
      lap(5, 90.1),
      lap(6, 100, { pit: true }),
      lap(7, 89),
      lap(8, 89.2)
    ]
    expect(paceStints(laps).map((stint) => [stint.number, stint.laps.map((entry) => entry.lap)])).toEqual([
      [2, [4, 5]],
      [3, [7, 8]]
    ])
  })

  it('leaves caution laps and outliers out of the trend', () => {
    const laps = [lap(1, 90), lap(2, 90.1), lap(3, 120, { yellow: true }), lap(4, 90.2), lap(5, 97), lap(6, 90.3)]
    const [stint] = paceStints(laps)
    expect(stint.laps.filter((entry) => !entry.clean).map((entry) => entry.lap)).toEqual([3, 5])
    expect(stint.trend?.slope).toBeCloseTo(0.06, 2)
  })

  it('has no trend with fewer than three clean laps', () => {
    expect(paceStints([lap(1, 90), lap(2, 90.1)])[0].trend).toBeNull()
  })
})

describe('niceTicks', () => {
  it('gives round steps', () => {
    expect(niceTicks(0, 100, 5)).toEqual([0, 20, 40, 60, 80, 100])
    expect(niceTicks(88.3, 91.2, 6)).toEqual([88.5, 89, 89.5, 90, 90.5, 91])
  })
})

describe('spreadLabels', () => {
  it('moves close labels apart and keeps them inside', () => {
    expect(spreadLabels([10, 12, 50], 10, 0, 100)).toEqual([10, 20, 50])
    expect(spreadLabels([98, 99], 10, 0, 100)).toEqual([90, 100])
  })
})

describe('timeTicks', () => {
  it('uses round minutes or hours', () => {
    expect(timeTicks(0, 1500, 10)).toEqual([0, 300, 600, 900, 1200, 1500])
    expect(timeTicks(0, 6 * 3600, 10)).toEqual([0, 3600, 7200, 10800, 14400, 18000, 21600])
  })
})
