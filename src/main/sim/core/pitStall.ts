import type { TrackSurfaceStatus } from '../../../shared/types'

interface StallState {
  startSec: number | null
  lastSec: number | null
  wasInPit: boolean
  // Only a stop seen from its start is timed, not a car that already stands there.
  lastSurface: TrackSurfaceStatus | null
}

// Time standing in the pit stall per car. Surface null (not in world) for a moment does not end a stop.
export class PitStallTimer {
  private byCarIdx = new Map<number, StallState>()

  reset(): void {
    this.byCarIdx.clear()
  }

  update(carIdx: number, surface: TrackSurfaceStatus | null, inPit: boolean, timeSec: number): void {
    const state = this.byCarIdx.get(carIdx)
    if (!state) {
      this.byCarIdx.set(carIdx, { startSec: null, lastSec: null, wasInPit: inPit, lastSurface: surface })
      return
    }
    // New pit visit: the time of the last stop no longer applies, e.g. a drive-through.
    if (inPit && !state.wasInPit) state.lastSec = null
    state.wasInPit = inPit
    if (surface === null) return
    if (surface === 'in-pit-stall') {
      if (state.startSec === null && state.lastSurface !== null && state.lastSurface !== 'in-pit-stall') {
        state.startSec = timeSec
      }
    } else if (state.startSec !== null) {
      state.lastSec = timeSec - state.startSec
      state.startSec = null
    }
    state.lastSurface = surface
  }

  // Seconds of the last stop in this pit visit, null if none.
  get(carIdx: number): number | null {
    return this.byCarIdx.get(carIdx)?.lastSec ?? null
  }
}
