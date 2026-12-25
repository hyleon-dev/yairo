export interface FinishCar {
  carIdx: number
  // Live value of a car in the world, not from the official results. They come late.
  lapsCompleted: number
  lapDistPct: number
}

export interface CarFinish {
  laps: number
  // Counts up with each car that finishes.
  sequence: number
}

export type FinishState = [carIdx: number, laps: number][]

// Cars that took the chequered flag, for sims without a finish status per car (iRacing).
// iRacing shows the flag some seconds before the leader is at the line. Lapped cars that cross
// in that time still have to do a lap, so the first car to finish must start a new highest lap.
export class FinishTracker {
  private lapsByCarIdx = new Map<number, number>()
  private finished = new Map<number, CarFinish>()

  reset(): void {
    this.lapsByCarIdx.clear()
    this.finished.clear()
  }

  update(chequered: boolean, cars: FinishCar[]): void {
    const known = cars.filter((car) => car.lapsCompleted >= 0)
    const lapsBefore = (car: FinishCar) => this.lapsByCarIdx.get(car.carIdx) ?? car.lapsCompleted
    if (chequered) {
      const highestLap = Math.max(...known.map(lapsBefore))
      const crossed = known.filter((car) => car.lapsCompleted > lapsBefore(car))
      if (this.finished.size > 0 || crossed.some((car) => car.lapsCompleted > highestLap)) {
        // Same tick: the car further past the line crossed it first.
        for (const car of crossed.sort((a, b) => b.lapDistPct - a.lapDistPct)) this.add(car.carIdx, car.lapsCompleted)
      }
    }
    for (const car of known) this.lapsByCarIdx.set(car.carIdx, car.lapsCompleted)
  }

  private add(carIdx: number, laps: number): void {
    if (!this.finished.has(carIdx)) this.finished.set(carIdx, { laps, sequence: this.finished.size })
  }

  get(carIdx: number): CarFinish | null {
    return this.finished.get(carIdx) ?? null
  }

  // In finish order.
  exportState(): FinishState {
    return [...this.finished].map(([carIdx, { laps }]) => [carIdx, laps])
  }

  importState(state: FinishState): void {
    for (const [carIdx, laps] of state) this.add(carIdx, laps)
  }
}
