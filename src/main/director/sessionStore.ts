import { createHash } from 'crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, unlinkSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { DirectorFrame } from '../../shared/director'
import { SessionWatch } from '../../shared/sessionWatch'
import type { DirectorTrackingData, DirectorTrackingExport } from '../sim/core/director'
import type { DirectorMainData, SavedCar } from './directorService'

// Saves the director tracking data per session and restores it after a crash or restart.
// Plan: dev-docs/tv-director-features/session-persistence.md

export const SESSION_FILE_VERSION = 1
const MAX_AGE_MS = 26 * 60 * 60 * 1000
const CLEANUP_AGE_MS = 7 * 24 * 60 * 60 * 1000
const MIN_ROSTER_SHARE = 0.8

export interface SavedDirectorSession {
  version: number
  sim: string
  sessionKey: string
  savedAt: number
  sessionTimeSec: number
  cars: SavedCar[]
  worker: DirectorTrackingData
  main: DirectorMainData
}

export interface CurrentSession {
  sim: string
  sessionKey: string
  sessionTimeSec: number
  cars: SavedCar[]
}

// Readable start plus a hash, because keys hold track and server names.
export function sessionFileName(sim: string, sessionKey: string): string {
  const readable = sessionKey
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  const hash = createHash('sha1').update(sessionKey).digest('hex').slice(0, 8)
  return `${sim}-${readable}-${hash}.json`
}

// Why the saved data does not fit the current session, null if it fits.
// A smaller session time means a restart or a new event with the same key. The same time is fine,
// LMU stops the time while the game is paused.
export function restoreRejection(saved: SavedDirectorSession, current: CurrentSession, nowMs: number): string | null {
  if (saved.version !== SESSION_FILE_VERSION) return `file version ${saved.version}`
  if (saved.sim !== current.sim || saved.sessionKey !== current.sessionKey) return 'other session'
  if (nowMs - saved.savedAt > MAX_AGE_MS || nowMs < saved.savedAt) return 'too old'
  if (current.sessionTimeSec < saved.sessionTimeSec) {
    return `session time ${current.sessionTimeSec.toFixed(1)} s is before the saved ${saved.sessionTimeSec.toFixed(1)} s`
  }
  if (saved.cars.length === 0) return null
  const numbers = new Map(current.cars.map((car) => [car.carIdx, car.carNumber]))
  const found = saved.cars.filter((car) => numbers.get(car.carIdx) === car.carNumber).length
  return found / saved.cars.length >= MIN_ROSTER_SHARE ? null : `only ${found} of ${saved.cars.length} cars found`
}

const isArray = (value: unknown): value is unknown[] => Array.isArray(value)

// Own file, but a broken one must not reach the worker. Checks the shape only.
export function parseSavedSession(text: string): SavedDirectorSession | null {
  let doc: unknown
  try {
    doc = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof doc !== 'object' || doc === null) return null
  const d = doc as Partial<SavedDirectorSession>
  const worker = d.worker as Partial<DirectorTrackingData> | undefined
  const main = d.main as Partial<DirectorMainData> | undefined
  const valid =
    typeof d.version === 'number' &&
    typeof d.sim === 'string' &&
    typeof d.sessionKey === 'string' &&
    typeof d.savedAt === 'number' &&
    typeof d.sessionTimeSec === 'number' &&
    isArray(d.cars) &&
    !!worker &&
    isArray(worker.pitStops) &&
    isArray(worker.startClassPositions) &&
    isArray(worker.lapHistory) &&
    isArray(worker.lapTimeStats) &&
    isArray(worker.lastPitLaps) &&
    !!main &&
    isArray(main.log) &&
    typeof main.nextEventId === 'number'
  return valid ? (doc as SavedDirectorSession) : null
}

export interface SessionFiles {
  load(sim: string, sessionKey: string): SavedDirectorSession | null
  save(doc: SavedDirectorSession): void
  remove(sim: string, sessionKey: string): void
  // Keeps a file that was not restored, instead of overwriting it with the next save.
  setAside(sim: string, sessionKey: string): void
}

export class SessionStore implements SessionFiles {
  constructor(private dir: string) {}

  load(sim: string, sessionKey: string): SavedDirectorSession | null {
    const filePath = join(this.dir, sessionFileName(sim, sessionKey))
    try {
      return existsSync(filePath) ? parseSavedSession(readFileSync(filePath, 'utf-8')) : null
    } catch (err) {
      console.error(`Failed to read director session "${filePath}":`, err)
      return null
    }
  }

  // Temp file + rename, so a crash never leaves a half-written file.
  save(doc: SavedDirectorSession): void {
    const filePath = join(this.dir, sessionFileName(doc.sim, doc.sessionKey))
    const tempPath = `${filePath}.tmp`
    try {
      mkdirSync(this.dir, { recursive: true })
      writeFileSync(tempPath, JSON.stringify(doc), 'utf-8')
      renameSync(tempPath, filePath)
    } catch (err) {
      console.error(`Failed to save director session "${filePath}":`, err)
    }
  }

  remove(sim: string, sessionKey: string): void {
    const filePath = join(this.dir, sessionFileName(sim, sessionKey))
    try {
      if (existsSync(filePath)) unlinkSync(filePath)
    } catch (err) {
      console.error(`Failed to delete director session "${filePath}":`, err)
    }
  }

  setAside(sim: string, sessionKey: string): void {
    const filePath = join(this.dir, sessionFileName(sim, sessionKey))
    try {
      if (existsSync(filePath)) renameSync(filePath, filePath.replace(/\.json$/, '.rejected.json'))
    } catch (err) {
      console.error(`Failed to set aside director session "${filePath}":`, err)
    }
  }

  cleanup(nowMs: number): void {
    if (!existsSync(this.dir)) return
    for (const name of readdirSync(this.dir)) {
      const filePath = join(this.dir, name)
      try {
        if (nowMs - statSync(filePath).mtimeMs > CLEANUP_AGE_MS) unlinkSync(filePath)
      } catch (err) {
        console.error(`Failed to clean up director session "${filePath}":`, err)
      }
    }
  }
}

export interface SessionPersistenceHost {
  exportMain(): DirectorMainData
  restore(saved: SavedDirectorSession): void
  // New session without restored data. Hides the notice of an older restore.
  sessionChanged(): void
}

// Restore check at the first frame of each session, save on every tracking message of the worker.
export class SessionPersistence {
  private watch = new SessionWatch()
  // Until the check ran, a save for the current session would overwrite the saved data.
  private checkPending = false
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
  }

  handleFrame(frame: DirectorFrame): void {
    // No restore in a replay, the session time there is the replay time.
    if (frame.isReplay) return
    const { session } = frame
    this.sim = frame.sim
    if (this.watch.changed(session.sessionKey, session.timeSec, false)) {
      this.checkPending = true
      this.host.sessionChanged()
    }
    // The sim can send empty frames right after connecting.
    if (!this.checkPending || frame.cars.length === 0) return
    this.checkPending = false
    const saved = this.files.load(frame.sim, session.sessionKey)
    const current: CurrentSession = {
      sim: frame.sim,
      sessionKey: session.sessionKey,
      sessionTimeSec: session.timeSec,
      cars: frame.cars.map((car) => ({ carIdx: car.carIdx, carNumber: car.carNumber }))
    }
    if (!saved) return
    const rejection = restoreRejection(saved, current, this.now())
    if (rejection === null) {
      console.log(`[director] restored session data saved at ${new Date(saved.savedAt).toLocaleTimeString()}`)
      this.host.restore(saved)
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
