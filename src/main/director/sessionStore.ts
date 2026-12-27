import type { DirectorFrame } from '../../shared/director'
import { SessionWatch } from '../../shared/sessionWatch'
import { parseSessionFile, restoreRejection, SESSION_FILE_VERSION, type CurrentSession, type SavedSession } from '../sessionFiles'
import type { DirectorTrackingData, DirectorTrackingExport } from '../sim/core/director'
import type { DirectorMainData } from './directorService'

// Saves the director tracking data per session and restores it after a crash or restart.
// Plan: dev-docs/tv-director-features/session-persistence.md

export interface SavedDirectorSession extends SavedSession {
  worker: DirectorTrackingData
  main: DirectorMainData
}

const isArray = (value: unknown): value is unknown[] => Array.isArray(value)

export function parseSavedSession(text: string): SavedDirectorSession | null {
  const doc = parseSessionFile(text)
  const worker = doc?.worker as Partial<DirectorTrackingData> | undefined
  const main = doc?.main as Partial<DirectorMainData> | undefined
  const valid =
    !!worker &&
    isArray(worker.pitStops) &&
    isArray(worker.startClassPositions) &&
    isArray(worker.lapHistory) &&
    isArray(worker.lapTimeStats) &&
    isArray(worker.lastPitLaps) &&
    !!main &&
    isArray(main.log) &&
    typeof main.nextEventId === 'number'
  return valid ? (doc as unknown as SavedDirectorSession) : null
}

export interface SessionFiles {
  load(sim: string, sessionKey: string): Promise<SavedDirectorSession | null>
  save(doc: SavedDirectorSession): void
  remove(sim: string, sessionKey: string): void
  // Keeps a file that was not restored, instead of overwriting it with the next save.
  setAside(sim: string, sessionKey: string): void
}

export interface SessionPersistenceHost {
  exportMain(): DirectorMainData
  // workerOnly: only the sim worker lost its data, log and selection are still there.
  restore(saved: SavedDirectorSession, workerOnly: boolean): void
  // New session without restored data. Hides the notice of an older restore.
  sessionChanged(): void
}

// Restore check at the first frame of each session, save on every tracking message of the worker.
export class SessionPersistence {
  private watch = new SessionWatch()
  // Until the check ran, a save for the current session would overwrite the saved data.
  private checkPending = false
  private loading = false
  // Changes with each check, so an older one that is still loading does nothing.
  private checkId = 0
  // Session that was running when the sim worker crashed.
  private crashedKey: string | null = null
  private sim: string | null = null

  constructor(
    private files: SessionFiles,
    private host: SessionPersistenceHost,
    private now: () => number = Date.now
  ) {}

  // Director started or stopped. The next frame runs the restore check.
  reset(): void {
    this.watch.reset()
    this.checkPending = false
    this.crashedKey = null
    this.cancelLoading()
  }

  // The new worker starts without data. The next frame of the same session brings it back.
  workerCrashed(): void {
    const key = this.watch.currentKey
    this.reset()
    this.crashedKey = key
  }

  handleFrame(frame: DirectorFrame): void {
    // No restore in a replay, the session time there is the replay time.
    if (frame.isReplay) return
    const { session } = frame
    this.sim = frame.sim
    if (this.watch.changed(session.sessionKey, session.timeSec, false)) {
      this.checkPending = true
      this.cancelLoading()
      if (session.sessionKey !== this.crashedKey) {
        this.crashedKey = null
        this.host.sessionChanged()
      }
    }
    // The sim can send empty frames right after connecting.
    if (!this.checkPending || this.loading || frame.cars.length === 0) return
    this.loading = true
    void this.restoreSaved(frame, this.checkId)
  }

  private cancelLoading(): void {
    this.loading = false
    this.checkId++
  }

  private async restoreSaved(frame: DirectorFrame, checkId: number): Promise<void> {
    const { session } = frame
    const saved = await this.files.load(frame.sim, session.sessionKey)
    if (checkId !== this.checkId) return
    this.loading = false
    this.checkPending = false
    const workerOnly = this.crashedKey !== null
    this.crashedKey = null
    const current: CurrentSession = {
      sim: frame.sim,
      sessionKey: session.sessionKey,
      sessionTimeSec: session.timeSec,
      cars: frame.cars.map((car) => ({ carIdx: car.carIdx, carNumber: car.carNumber }))
    }
    if (!saved) {
      // A leftover replay file would mix with the new data.
      this.files.setAside(frame.sim, session.sessionKey)
      return
    }
    const rejection = restoreRejection(saved, current, this.now())
    if (rejection === null) {
      console.log(`[director] restored session data saved at ${new Date(saved.savedAt).toLocaleTimeString()}`)
      this.host.restore(saved, workerOnly)
    } else {
      console.log(`[director] saved session data not restored: ${rejection}`)
      this.files.setAside(frame.sim, session.sessionKey)
    }
  }

  handleTrackingState(sim: string, state: DirectorTrackingExport): void {
    if (this.checkPending && sim === this.sim && state.sessionKey === this.watch.currentKey) return
    this.files.save({
      version: SESSION_FILE_VERSION,
      sim,
      sessionKey: state.sessionKey,
      savedAt: this.now(),
      sessionTimeSec: state.sessionTimeSec,
      cars: state.cars,
      worker: state.data,
      main: this.host.exportMain()
    })
  }

  // Deletes the file of the current session, the next save starts it fresh.
  discard(): void {
    const key = this.watch.currentKey
    if (this.sim && key !== null) this.files.remove(this.sim, key)
  }
}
