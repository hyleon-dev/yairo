import type { FuelLapConsumption } from '../shared/types'
import { SessionWatch } from '../shared/sessionWatch'
import {
  parseSessionFile,
  restoreRejection,
  SESSION_FILE_VERSION,
  unchangedCars,
  type CurrentSession,
  type SavedSession,
  type SessionStore
} from './sessionFiles'
import { exportFuelHistory, importFuelHistory } from './sim/core/fuel'
import { exportLapStats, importLapStats, type LapStatsState } from './sim/core/tracking'
import type { SimSnapshot } from './sim/snapshot'

const SAVE_INTERVAL_MS = 60_000

export interface SavedOverlaySession extends SavedSession {
  lapStats: LapStatsState
  // Own car. The name tells whether it is still the same car.
  fuel: { carName: string; laps: FuelLapConsumption[] } | null
}

export function parseOverlaySession(text: string): SavedOverlaySession | null {
  const doc = parseSessionFile(text)
  const lapStats = doc?.lapStats as Partial<LapStatsState> | undefined
  const fuel = doc?.fuel as Partial<NonNullable<SavedOverlaySession['fuel']>> | null | undefined
  const valid =
    Array.isArray(lapStats?.lapTimeStats) &&
    Array.isArray(lapStats.lastPitLaps) &&
    (fuel === null || Array.isArray(fuel?.laps))
  return valid ? (doc as unknown as SavedOverlaySession) : null
}

function currentSession(snap: SimSnapshot): CurrentSession {
  return {
    sim: snap.sim,
    sessionKey: snap.session.sessionKey,
    sessionTimeSec: snap.session.sessionTimeSec,
    cars: snap.cars.map(({ carIdx, carNumber }) => ({ carIdx, carNumber }))
  }
}

function ownCarName(snap: SimSnapshot): string | undefined {
  return snap.cars.find((car) => car.carIdx === snap.ownCarIdx)?.carName
}

// Brings lap average, stint laps and fuel use of the overlays back after a restart, or after
// another session in between. Runs in the sim worker, so writing never blocks a window.
export class OverlaySessions {
  private watch = new SessionWatch()
  private checkPending = false
  // Last live tick. Null while there is nothing to save.
  private last: { snap: SimSnapshot; atMs: number } | null = null
  private savedAtMs = 0

  constructor(private files: Pick<SessionStore<SavedOverlaySession>, 'load' | 'save'>) {}

  // Call after the trackers ran for this tick, they drop the data of the previous session.
  update(snap: SimSnapshot, nowMs: number): void {
    // Laps and session time are those of the replay then.
    if (snap.isReplay || snap.isReplayFile) {
      this.last = null
      return
    }
    if (this.watch.changed(snap.session.sessionKey, snap.session.sessionTimeSec, false)) {
      this.checkPending = true
      this.last = null
    }
    // The sim can send empty frames right after connecting.
    if (snap.cars.length === 0) return
    this.last = { snap, atMs: nowMs }

    if (this.checkPending) {
      this.checkPending = false
      this.savedAtMs = nowMs
      this.restore(snap, nowMs)
    } else if (nowMs - this.savedAtMs >= SAVE_INTERVAL_MS) {
      this.save()
    }
  }

  save(): void {
    if (!this.last) return
    const { snap, atMs } = this.last
    const carName = ownCarName(snap)
    this.savedAtMs = atMs
    this.files.save({
      version: SESSION_FILE_VERSION,
      ...currentSession(snap),
      savedAt: atMs,
      lapStats: exportLapStats(),
      fuel: carName === undefined ? null : { carName, laps: exportFuelHistory() }
    })
  }

  private restore(snap: SimSnapshot, nowMs: number): void {
    const saved = this.files.load(snap.sim, snap.session.sessionKey)
    if (!saved) return
    const current = currentSession(snap)
    const rejection = restoreRejection(saved, current, nowMs)
    if (rejection !== null) {
      console.log(`[overlays] saved lap data not restored: ${rejection}`)
      return
    }
    const sameCar = unchangedCars(saved.cars, current.cars)
    importLapStats(saved.lapStats, (carIdx) => sameCar.has(carIdx))
    if (saved.fuel?.laps.length && saved.fuel.carName === ownCarName(snap)) importFuelHistory(saved.fuel.laps)
    console.log(`[overlays] restored lap data saved at ${new Date(saved.savedAt).toLocaleTimeString()}`)
  }
}
