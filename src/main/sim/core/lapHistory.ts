export interface LapEntry {
  // Lap number of the completed lap.
  lap: number
  time: number
  // The car was in the pit lane during this lap (in-lap or out-lap).
  pit: boolean
}

export interface LapHistoryInput {
  carIdx: number
  lapsCompleted: number
  lastLapTime: number
  inPit: boolean
}

interface CarState {
  laps: LapEntry[]
  lastTime: number
  pit: boolean
}

const MAX_LAPS = 10

// Last lap times per car. A lap counts when the sim's last lap time changes, because it
// can arrive a few ticks after the lap counter. The value seen at the first tick is skipped.
export class LapHistory {
  private byCarIdx = new Map<number, CarState>()

  reset(): void {
    this.byCarIdx.clear()
  }

  update(cars: LapHistoryInput[]): void {
    for (const car of cars) {
      const state = this.byCarIdx.get(car.carIdx)
      if (!state) {
        this.byCarIdx.set(car.carIdx, { laps: [], lastTime: car.lastLapTime, pit: car.inPit })
        continue
      }
      state.pit ||= car.inPit
      if (car.lastLapTime > 0 && car.lastLapTime !== state.lastTime) {
        state.laps = [...state.laps, { lap: car.lapsCompleted, time: car.lastLapTime, pit: state.pit }].slice(-MAX_LAPS)
        state.pit = car.inPit
      }
      state.lastTime = car.lastLapTime
    }
  }

  get(carIdx: number): LapEntry[] {
    return this.byCarIdx.get(carIdx)?.laps ?? []
  }

  exportState(): [carIdx: number, laps: LapEntry[]][] {
    return [...this.byCarIdx].map(([carIdx, state]) => [carIdx, state.laps.map((lap) => ({ ...lap }))])
  }

  // Keeps the last seen lap time of cars already tracked, so their current lap is not added twice.
  importState(entries: [carIdx: number, laps: LapEntry[]][]): void {
    for (const [carIdx, laps] of entries) {
      const current = this.byCarIdx.get(carIdx)
      this.byCarIdx.set(carIdx, {
        laps: laps.slice(-MAX_LAPS),
        lastTime: current?.lastTime ?? laps[laps.length - 1]?.time ?? 0,
        pit: current?.pit ?? false
      })
    }
  }
}
