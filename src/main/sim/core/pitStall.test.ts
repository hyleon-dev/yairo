import { describe, expect, it } from 'vitest'
import { PitStallTimer } from './pitStall'

describe('PitStallTimer', () => {
  it('times the stop from arrival to departure, a short not-in-world gap does not end it', () => {
    const timer = new PitStallTimer()
    timer.update(1, 'on-track', false, 0)
    timer.update(1, 'approaching-pits', true, 10)
    timer.update(1, 'in-pit-stall', true, 20)
    timer.update(1, null, true, 30)
    timer.update(1, 'in-pit-stall', true, 31)
    timer.update(1, 'approaching-pits', true, 64.1)
    expect(timer.get(1)).toBeCloseTo(44.1)
    timer.update(1, 'on-track', false, 80)
    expect(timer.get(1)).toBeCloseTo(44.1)
  })

  it('does not time a car that already stands in the stall', () => {
    const timer = new PitStallTimer()
    timer.update(1, 'in-pit-stall', true, 0)
    timer.update(1, 'approaching-pits', true, 30)
    expect(timer.get(1)).toBeNull()
  })

  it('clears the old time at the next pit visit', () => {
    const timer = new PitStallTimer()
    timer.update(1, 'on-track', false, 0)
    timer.update(1, 'in-pit-stall', true, 10)
    timer.update(1, 'on-track', false, 20)
    timer.update(1, 'approaching-pits', true, 100)
    expect(timer.get(1)).toBeNull()
  })
})
