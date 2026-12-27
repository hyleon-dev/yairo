import { createHash } from 'crypto'
import { existsSync, readdirSync, readFileSync, statSync, unlinkSync } from 'fs'
import { join } from 'path'
import { writeFileAtomicSync } from './atomicFile'

// Tracked data of one sim session as a JSON file, to bring it back after a crash or restart.
// Used by the TV director (director/sessionFileStore.ts) and the overlays (overlaySessions.ts).

export const SESSION_FILE_VERSION = 1
const MAX_AGE_MS = 26 * 60 * 60 * 1000
const CLEANUP_AGE_MS = 7 * 24 * 60 * 60 * 1000
const MIN_ROSTER_SHARE = 0.8

// Car slot plus number. A slot that now holds another car drops the saved value.
export interface SavedCar {
  carIdx: number
  carNumber: string
}

export interface CurrentSession {
  sim: string
  sessionKey: string
  sessionTimeSec: number
  cars: SavedCar[]
}

export interface SavedSession extends CurrentSession {
  version: number
  savedAt: number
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

// Car slots that still hold the car they held at the time of saving.
export function unchangedCars(saved: SavedCar[], current: SavedCar[]): Set<number> {
  const numbers = new Map(current.map((car) => [car.carIdx, car.carNumber]))
  return new Set(saved.filter((car) => numbers.get(car.carIdx) === car.carNumber).map((car) => car.carIdx))
}

// Why the saved data does not fit the current session, null if it fits.
// A smaller session time means a restart or a new event with the same key. The same time is fine,
// LMU stops the time while the game is paused.
export function restoreRejection(saved: SavedSession, current: CurrentSession, nowMs: number): string | null {
  if (saved.version !== SESSION_FILE_VERSION) return `file version ${saved.version}`
  if (saved.sim !== current.sim || saved.sessionKey !== current.sessionKey) return 'other session'
  if (nowMs - saved.savedAt > MAX_AGE_MS || nowMs < saved.savedAt) return 'too old'
  if (current.sessionTimeSec < saved.sessionTimeSec) {
    return `session time ${current.sessionTimeSec.toFixed(1)} s is before the saved ${saved.sessionTimeSec.toFixed(1)} s`
  }
  if (saved.cars.length === 0) return null
  const found = unchangedCars(saved.cars, current.cars).size
  return found / saved.cars.length >= MIN_ROSTER_SHARE ? null : `only ${found} of ${saved.cars.length} cars found`
}

// Own files, but a broken one must not reach the trackers. The rest of the document is up to the caller.
export function parseSessionFile(text: string): (SavedSession & Record<string, unknown>) | null {
  let doc: unknown
  try {
    doc = JSON.parse(text)
  } catch {
    return null
  }
  if (typeof doc !== 'object' || doc === null) return null
  const d = doc as Partial<SavedSession>
  const valid =
    typeof d.version === 'number' &&
    typeof d.sim === 'string' &&
    typeof d.sessionKey === 'string' &&
    typeof d.savedAt === 'number' &&
    typeof d.sessionTimeSec === 'number' &&
    Array.isArray(d.cars)
  return valid ? (doc as SavedSession & Record<string, unknown>) : null
}

export function cleanupSessionDir(dir: string, nowMs: number): void {
  if (!existsSync(dir)) return
  for (const name of readdirSync(dir)) {
    const filePath = join(dir, name)
    try {
      if (nowMs - statSync(filePath).mtimeMs > CLEANUP_AGE_MS) unlinkSync(filePath)
    } catch (err) {
      console.error(`Failed to clean up saved session "${filePath}":`, err)
    }
  }
}

export class SessionStore<T extends SavedSession> {
  constructor(
    private dir: string,
    // Null for a document that cannot be used.
    private parse: (text: string) => T | null
  ) {}

  load(sim: string, sessionKey: string): T | null {
    const filePath = join(this.dir, sessionFileName(sim, sessionKey))
    try {
      return existsSync(filePath) ? this.parse(readFileSync(filePath, 'utf-8')) : null
    } catch (err) {
      console.error(`Failed to read saved session "${filePath}":`, err)
      return null
    }
  }

  save(doc: T): void {
    const filePath = join(this.dir, sessionFileName(doc.sim, doc.sessionKey))
    try {
      writeFileAtomicSync(filePath, JSON.stringify(doc))
    } catch (err) {
      console.error(`Failed to save session "${filePath}":`, err)
    }
  }

  cleanup(nowMs: number): void {
    cleanupSessionDir(this.dir, nowMs)
  }
}
