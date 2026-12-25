import type { CarFinish } from './finish'
import type { TimingLoops } from './timingLoops'

// A car only takes a place when it leads by this much at a timing line. Side by side
// or a nose in front is not an overtake yet. Taking the place back needs the same.
export const OVERTAKE_MIN_LEAD_SEC = 0.15

export interface OrderCar {
  carIdx: number
  // Official position from the sim, 0 = none. Only used to start the order.
  officialPosition: number
  // Laps driven, for cars without timing data (e.g. not in the world).
  distance: number
  // Set once the car took the chequered flag.
  finish?: CarFinish | null
}

// Live running order from the timing lines. The sim's own positions often only
// change at the start/finish line.
export class LiveRaceOrder {
  private order: number[] = []

  constructor(
    private timing: TimingLoops,
    private minLeadSec = OVERTAKE_MIN_LEAD_SEC
  ) {}

  reset(): void {
    this.order = []
  }

  get(): readonly number[] {
    return this.order
  }

  update(cars: OrderCar[]): void {
    const byIdx = new Map(cars.map((car) => [car.carIdx, car]))
    const kept = this.order.filter((carIdx) => byIdx.has(carIdx))
    if (kept.length !== cars.length) {
      // New cars: start over from the official order. Overtakes are found again below.
      this.order = [...cars]
        .sort(
          (a, b) =>
            (a.officialPosition > 0 ? a.officialPosition : Infinity) -
              (b.officialPosition > 0 ? b.officialPosition : Infinity) || b.distance - a.distance
        )
        .map((car) => car.carIdx)
    } else {
      this.order = kept
    }

    // Like real overtakes, a car can only pass the car directly in front.
    // Several passes let a car gain or lose more than one place, e.g. at a pit stop.
    for (let pass = 0; pass < this.order.length; pass++) {
      let swapped = false
      for (let i = 0; i < this.order.length - 1; i++) {
        const holder = this.order[i]
        const challenger = this.order[i + 1]
        if (this.hasPassed(byIdx.get(challenger)!, byIdx.get(holder)!)) {
          this.order[i] = challenger
          this.order[i + 1] = holder
          swapped = true
          i++
        }
      }
      if (!swapped) break
    }
  }

  private hasPassed(challenger: OrderCar, holder: OrderCar): boolean {
    // A finished car keeps its laps and its place at the line, the cool-down lap does not count.
    if (challenger.finish && holder.finish) {
      const lapsAhead = challenger.finish.laps - holder.finish.laps
      return lapsAhead > 0 || (lapsAhead === 0 && challenger.finish.sequence < holder.finish.sequence)
    }
    if (challenger.finish) return challenger.finish.laps > holder.distance
    if (holder.finish) return challenger.distance > holder.finish.laps
    const bothTimed =
      this.timing.progress(challenger.carIdx) !== null && this.timing.progress(holder.carIdx) !== null
    if (!bothTimed) return challenger.distance > holder.distance
    const lead = this.timing.lead(challenger.carIdx, holder.carIdx)
    return lead !== null && lead >= this.minLeadSec
  }
}
