import type { DirectorEnergy } from '../../../shared/director'

export interface EnergySample {
  carIdx: number
  lapsCompleted: number
  inPits: boolean
  vePct: number | null
  fuelL: number | null
}

interface CarState {
  unit: 've' | 'fuel'
  lapsCompleted: number
  lapStartLevel: number
  lastLevel: number
  // false after a stop, a refill or a yellow in this lap.
  clean: boolean
  perLap: number[]
}

const LAPS_IN_MEAN = 3
// Ignores small jitter of the level, a refill adds much more.
const REFILL_MIN = 0.5

function level(sample: EnergySample): { unit: CarState['unit']; value: number } | null {
  if (sample.vePct !== null) return { unit: 've', value: sample.vePct }
  if (sample.fuelL !== null && sample.fuelL > 0) return { unit: 'fuel', value: sample.fuelL }
  return null
}

// Use per lap from the level at each lap end, mean of the last 3 clean laps.
// Virtual energy (LMU) comes first, liters only for cars without it.
export class FuelUse {
  private readonly cars = new Map<number, CarState>()
  private readonly samples = new Map<number, EnergySample>()

  reset(): void {
    this.cars.clear()
    this.samples.clear()
  }

  update(samples: EnergySample[], yellow: boolean): void {
    this.samples.clear()
    for (const sample of samples) {
      this.samples.set(sample.carIdx, sample)
      const current = level(sample)
      if (!current) {
        this.cars.delete(sample.carIdx)
        continue
      }
      const dirty = sample.inPits || yellow
      const state = this.cars.get(sample.carIdx)
      if (!state || state.unit !== current.unit) {
        this.cars.set(sample.carIdx, {
          unit: current.unit,
          lapsCompleted: sample.lapsCompleted,
          lapStartLevel: current.value,
          lastLevel: current.value,
          clean: false,
          perLap: []
        })
        continue
      }
      if (current.value > state.lastLevel + REFILL_MIN || dirty) state.clean = false
      state.lastLevel = current.value
      if (sample.lapsCompleted === state.lapsCompleted) continue
      const used = state.lapStartLevel - current.value
      if (sample.lapsCompleted === state.lapsCompleted + 1 && state.clean && used > 0) {
        state.perLap = [...state.perLap, used].slice(-LAPS_IN_MEAN)
      }
      state.lapsCompleted = sample.lapsCompleted
      state.lapStartLevel = current.value
      state.clean = !dirty
    }
  }

  get(carIdx: number): DirectorEnergy | null {
    const sample = this.samples.get(carIdx)
    const state = this.cars.get(carIdx)
    if (!sample || !state) return null
    const perLap = state.perLap.length > 0 ? state.perLap.reduce((sum, value) => sum + value, 0) / state.perLap.length : null
    return {
      vePct: sample.vePct,
      fuelL: sample.fuelL !== null && sample.fuelL > 0 ? sample.fuelL : null,
      perLap,
      lapsLeft: perLap !== null ? state.lastLevel / perLap : null
    }
  }
}
