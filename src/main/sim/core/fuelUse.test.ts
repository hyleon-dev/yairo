import { describe, expect, it } from 'vitest'
import { FuelUse, type EnergySample } from './fuelUse'

function sample(lapsCompleted: number, vePct: number | null, extra: Partial<EnergySample> = {}): EnergySample {
  return { carIdx: 1, lapsCompleted, inPits: false, vePct, fuelL: null, ...extra }
}

// Runs laps from..to with the given use per lap, two samples per lap.
function drive(use: FuelUse, from: number, to: number, start: number, perLap: number, yellow = false): number {
  let value = start
  for (let lap = from; lap < to; lap++) {
    use.update([sample(lap, value - perLap / 2)], yellow)
    value -= perLap
    use.update([sample(lap + 1, value)], yellow)
  }
  return value
}

describe('FuelUse', () => {
  it('needs a full lap, then gives the mean of the last 3 laps and laps left', () => {
    const use = new FuelUse()
    use.update([sample(3, 80)], false)
    expect(use.get(1)?.perLap).toBeNull()
    let value = drive(use, 3, 4, 80, 5)
    expect(use.get(1)?.perLap).toBeNull()
    value = drive(use, 4, 6, value, 6)
    value = drive(use, 6, 8, value, 9)
    const energy = use.get(1)
    expect(energy?.perLap).toBeCloseTo(8)
    expect(energy?.lapsLeft).toBeCloseTo(value / 8)
    expect(energy?.vePct).toBeCloseTo(value)
  })

  it('skips laps with a refill, a stop or a yellow', () => {
    const use = new FuelUse()
    use.update([sample(0, 50)], false)
    drive(use, 0, 2, 50, 5)
    expect(use.get(1)?.perLap).toBeCloseTo(5)
    use.update([sample(2, 95)], false)
    use.update([sample(3, 90)], false)
    expect(use.get(1)?.perLap).toBeCloseTo(5)
    use.update([sample(3, 88, { inPits: true })], false)
    use.update([sample(4, 85)], false)
    drive(use, 4, 5, 85, 20, true)
    expect(use.get(1)?.perLap).toBeCloseTo(5)
    // The lap after the yellow starts under yellow too.
    drive(use, 5, 7, 65, 7)
    expect(use.get(1)?.perLap).toBeCloseTo(6)
  })

  it('uses liters without virtual energy and gives null without data', () => {
    const use = new FuelUse()
    use.update([sample(0, null, { fuelL: 60 })], false)
    use.update([sample(1, null, { fuelL: 57 })], false)
    use.update([sample(2, null, { fuelL: 54 })], false)
    expect(use.get(1)).toEqual({ vePct: null, fuelL: 54, perLap: 3, lapsLeft: 18 })
    use.update([sample(2, null, { fuelL: 0 })], false)
    expect(use.get(1)).toBeNull()
    expect(use.get(7)).toBeNull()
  })
})
