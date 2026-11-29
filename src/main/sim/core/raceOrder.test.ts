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
