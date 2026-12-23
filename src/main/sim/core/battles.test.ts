import { describe, expect, it } from 'vitest'
import type { SimSnapshot } from '../snapshot'
import { BattleTracker } from './battles'
import type { LiveRaceOrder } from './raceOrder'
import type { TimingLoops } from './timingLoops'

// Car 1 leads, car 2 is 2 s behind car 1, car 3 is 5 s behind car 1.
const behindFirst = new Map([
  [2, 2],
  [3, 5]
])

function tracker(): BattleTracker {
  const timing = {
    gap: (behind: number, ahead: number) => {
      if (ahead === 1) return behindFirst.get(behind) ?? null
      if (ahead === 2 && behind === 3) return 3
      return null
    },
    progress: () => null
  } as unknown as TimingLoops
  const order = { get: () => [1, 2, 3] } as unknown as LiveRaceOrder
  return new BattleTracker(timing, order)
}

function snap(laps: number): SimSnapshot {
  return { cars: [1, 2, 3].map((carIdx) => ({ carIdx, lapsCompleted: laps })) } as unknown as SimSnapshot
}

describe('BattleTracker rivals', () => {
  it('builds the favorite against each rival', () => {
    const battles = tracker()
    battles.setRivals(2, [1, 3])
    const rivals = battles.buildRivals()
    expect(rivals.map((rival) => rival.carIdx)).toEqual([1, 3])
    expect(rivals[0].battle).toMatchObject({ aheadCarIdx: 1, behindCarIdx: 2, gapSec: 2 })
    expect(rivals[1].battle).toMatchObject({ aheadCarIdx: 2, behindCarIdx: 3, gapSec: 3 })
  })

  it('keeps a gap history per rival pair', () => {
    const battles = tracker()
    battles.setRivals(2, [3])
    battles.track(snap(1))
    battles.track(snap(2))
    battles.track(snap(3))
    expect(battles.buildRivals()[0].battle.history).toEqual([3, 3])
  })

  it('has no rivals without a favorite and drops the favorite itself', () => {
    const battles = tracker()
    battles.setRivals(null, [1])
    expect(battles.buildRivals()).toEqual([])
    battles.setRivals(2, [2, 3])
    expect(battles.buildRivals().map((rival) => rival.carIdx)).toEqual([3])
  })
})
