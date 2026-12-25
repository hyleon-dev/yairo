import { describe, expect, it } from 'vitest'
import { LiveRaceOrder } from './raceOrder'
import { TimingLoops } from './timingLoops'

const TICK_SEC = 1 / 30
const LAP_SEC = 100

interface FakeCar {
  carIdx: number
  distance: number
  // Laps per second, changed by the tests.
  speed: number
}

function setup(cars: FakeCar[]) {
  const timing = new TimingLoops()
  const order = new LiveRaceOrder(timing)
  let time = 0
  const step = (seconds: number) => {
    const end = time + seconds
    while (time < end) {
      time += TICK_SEC
      for (const car of cars) car.distance += car.speed * TICK_SEC
      timing.update(
        time,
        cars.map((car) => ({ carIdx: car.carIdx, lapsCompleted: Math.floor(car.distance), lapDistPct: car.distance % 1 }))
      )
      order.update(cars.map((car) => ({ carIdx: car.carIdx, officialPosition: 0, distance: car.distance })))
    }
  }
  return { order, step }
}

const lapSpeed = 1 / LAP_SEC

describe('LiveRaceOrder', () => {
  it('keeps the order while a car is only side by side', () => {
    // B 0.5 s behind A, then 0.1 s ahead (a nose in front) for several timing lines.
    const a = { carIdx: 1, distance: 0.3, speed: lapSpeed }
    const b = { carIdx: 2, distance: 0.3 - 0.5 / LAP_SEC, speed: lapSpeed }
    const { order, step } = setup([a, b])
    step(10)
    expect(order.get()).toEqual([1, 2])

    b.distance = a.distance + 0.1 / LAP_SEC
    step(5)
    expect(order.get()).toEqual([1, 2])
  })

  it('does not flip back and forth when two cars swap the lead often', () => {
    const a = { carIdx: 1, distance: 0.3, speed: lapSpeed }
    const b = { carIdx: 2, distance: 0.3 - 0.05 / LAP_SEC, speed: lapSpeed }
    const { order, step } = setup([a, b])
    step(5)
    const seen = new Set<string>()
    for (let i = 0; i < 20; i++) {
      // Alternating noses in front by 0.05 s.
      b.distance = a.distance + (i % 2 === 0 ? 0.05 : -0.05) / LAP_SEC
      step(1)
      seen.add(order.get().join(','))
    }
    expect([...seen]).toEqual(['1,2'])
  })

  it('takes the place once the car is clearly ahead', () => {
    const a = { carIdx: 1, distance: 0.3, speed: lapSpeed }
    const b = { carIdx: 2, distance: 0.3 - 0.5 / LAP_SEC, speed: lapSpeed * 1.02 }
    const { order, step } = setup([a, b])
    step(5)
    expect(order.get()).toEqual([1, 2])
    // 2 % faster on a 100 s lap: 2 s per lap, clearly past after half a lap.
    step(60)
    expect(order.get()).toEqual([2, 1])
  })

  it('lets cars pass a car that stops in the pits', () => {
    const a = { carIdx: 1, distance: 0.5, speed: lapSpeed }
    const b = { carIdx: 2, distance: 0.48, speed: lapSpeed }
    const c = { carIdx: 3, distance: 0.46, speed: lapSpeed }
    const { order, step } = setup([a, b, c])
    step(5)
    expect(order.get()).toEqual([1, 2, 3])
    a.speed = 0
    step(20)
    expect(order.get()).toEqual([2, 3, 1])
  })

  it('does not move a lapped car ahead of the leader it is in front of on track', () => {
    // The leader is a lap ahead, but on track just behind the lapped car.
    const leader = { carIdx: 1, distance: 2.3, speed: lapSpeed }
    const lapped = { carIdx: 2, distance: 1.32, speed: lapSpeed }
    const { order, step } = setup([leader, lapped])
    step(20)
    expect(order.get()).toEqual([1, 2])
  })

  describe('after the chequered flag', () => {
    const entry = (carIdx: number, officialPosition: number, distance: number, laps?: number, sequence = 0) => ({
      carIdx,
      officialPosition,
      distance,
      finish: laps === undefined ? null : { laps, sequence }
    })
    const orderOf = (...updates: ReturnType<typeof entry>[][]) => {
      const order = new LiveRaceOrder(new TimingLoops())
      for (const cars of updates) order.update(cars)
      return order.get()
    }

    it('takes a pass at the line, also one closer than the overtake limit', () => {
      const before = [entry(1, 1, 34.9995), entry(2, 2, 34.9994)]
      expect(orderOf(before, [entry(1, 1, 34.9999), entry(2, 2, 35.0001, 35)])).toEqual([2, 1])
      expect(orderOf(before, [entry(1, 1, 35.0001, 35, 1), entry(2, 2, 35.0002, 35, 0)])).toEqual([2, 1])
    })

    it('ignores the cool-down lap', () => {
      const finished = [entry(1, 1, 35.01, 35, 0), entry(2, 2, 35.0, 35, 1)]
      expect(orderOf(finished, [entry(1, 1, 35.2, 35, 0), entry(2, 2, 35.6, 35, 1)])).toEqual([1, 2])
    })

    it('keeps a finished lapped car behind cars still on their last lap', () => {
      const cars = [entry(1, 1, 35.1, 35, 0), entry(2, 2, 34.8), entry(3, 3, 34.0, 34, 1)]
      expect(orderOf(cars, [entry(1, 1, 35.4, 35, 0), entry(2, 2, 34.9), entry(3, 3, 34.95, 34, 1)])).toEqual([1, 2, 3])
    })

    it('puts a car that stops on the last lap behind the finished cars with more laps', () => {
      const cars = [entry(1, 1, 34.5), entry(2, 2, 34.4), entry(3, 3, 33.4)]
      expect(orderOf(cars, [entry(1, 1, 34.6), entry(2, 2, 35, 35, 0), entry(3, 3, 34, 34, 1)])).toEqual([2, 1, 3])
    })
  })

  it('starts with the official order', () => {
    const timing = new TimingLoops()
    const order = new LiveRaceOrder(timing)
    order.update([
      { carIdx: 5, officialPosition: 2, distance: 0 },
      { carIdx: 6, officialPosition: 1, distance: 0 },
      { carIdx: 7, officialPosition: 0, distance: 0 }
    ])
    expect(order.get()).toEqual([6, 5, 7])
  })
})
