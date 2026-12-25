import { describe, expect, it } from 'vitest'
import { FinishTracker } from './finish'

const laps = (...counts: number[]) => counts.map((lapsCompleted, carIdx) => ({ carIdx, lapsCompleted, lapDistPct: 0.01 }))
const order = (finish: FinishTracker) => finish.exportState().map(([carIdx]) => carIdx)

describe('FinishTracker', () => {
  it('marks each car when it crosses the line after the leader', () => {
    const finish = new FinishTracker()
    finish.update(false, laps(34, 34, 33))
    finish.update(true, laps(34, 34, 33))
    expect(order(finish)).toEqual([])
    finish.update(true, laps(35, 34, 33))
    expect(order(finish)).toEqual([0])
    finish.update(true, laps(35, 34, 34))
    expect(order(finish)).toEqual([0, 2])
    finish.update(true, laps(35, 35, 34))
    expect(order(finish)).toEqual([0, 2, 1])
  })

  it('does not count a lapped car that crosses before the leader', () => {
    const finish = new FinishTracker()
    finish.update(true, laps(34, 33))
    finish.update(true, laps(34, 34))
    finish.update(true, laps(35, 34))
    expect(finish.get(1)).toBeNull()
    finish.update(true, laps(35, 35))
    expect(finish.get(1)).toEqual({ laps: 35, sequence: 1 })
  })

  it('ignores laps before the chequered flag', () => {
    const finish = new FinishTracker()
    finish.update(false, laps(34, 34))
    finish.update(false, laps(35, 34))
    expect(order(finish)).toEqual([])
  })

  it('orders cars that cross in the same tick by the distance past the line', () => {
    const finish = new FinishTracker()
    finish.update(true, laps(34, 34))
    finish.update(true, [
      { carIdx: 0, lapsCompleted: 35, lapDistPct: 0.0001 },
      { carIdx: 1, lapsCompleted: 35, lapDistPct: 0.0004 }
    ])
    expect(order(finish)).toEqual([1, 0])
  })

  it('keeps finished cars that leave the world, and does not add cars that leave before the line', () => {
    const finish = new FinishTracker()
    finish.update(true, laps(34, 34))
    finish.update(true, laps(35, 34))
    finish.update(true, laps(-1, -1))
    finish.update(true, [])
    expect(order(finish)).toEqual([0])
  })

  it('goes on after an import', () => {
    const finish = new FinishTracker()
    finish.importState([[0, 35]])
    finish.update(true, laps(35, 33))
    finish.update(true, laps(35, 34))
    expect(order(finish)).toEqual([0, 1])
  })
})
