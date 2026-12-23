import { describe, expect, it } from 'vitest'
import type { DirectorFrame } from '../../shared/director'
import type { DirectorTrackingData, DirectorTrackingExport } from '../sim/core/director'
import type { DirectorMainData } from './directorService'
import {
  parseSavedSession,
  restoreRejection,
  SESSION_FILE_VERSION,
  SessionPersistence,
  sessionFileName,
  type SavedDirectorSession,
  type SessionFiles
} from './sessionStore'

const HOUR_MS = 60 * 60 * 1000
const NOW = 1_800_000_000_000

const cars = (count: number, numberOf = (i: number) => String(i + 1)) =>
  Array.from({ length: count }, (_, i) => ({ carIdx: i, carNumber: numberOf(i) }))

const workerData = (): DirectorTrackingData => ({
  pitStops: [[1, 2]],
  startClassPositions: [],
  lapHistory: [],
  lapTimeStats: [],
  lastPitLaps: []
})

const mainData = (): DirectorMainData => ({
  log: [],
  nextEventId: 7,
  battle: null,
  focusCar: null,
  lowerThirdCar: null,
  favoriteCar: { carIdx: 1, carNumber: '2' },
  towerClassId: null
})

const saved = (patch: Partial<SavedDirectorSession> = {}): SavedDirectorSession => ({
  version: SESSION_FILE_VERSION,
  sim: 'lmu',
  sessionKey: 'Monza|10|-none-',
  savedAt: NOW - HOUR_MS,
  sessionTimeSec: 3600,
  cars: cars(10),
  worker: workerData(),
  main: mainData(),
  ...patch
})

const current = { sim: 'lmu', sessionKey: 'Monza|10|-none-', sessionTimeSec: 4000, cars: cars(10) }

const shouldRestore = (...args: Parameters<typeof restoreRejection>) => restoreRejection(...args) === null

describe('restoreRejection', () => {
  it('restores the same session after a crash', () => {
    expect(shouldRestore(saved(), current, NOW)).toBe(true)
  })

  it('rejects a restart or new event with the same key (time is smaller)', () => {
    expect(shouldRestore(saved(), { ...current, sessionTimeSec: 2 }, NOW)).toBe(false)
  })

  it('restores at the same session time, LMU stops the time while paused', () => {
    expect(shouldRestore(saved(), { ...current, sessionTimeSec: 3600 }, NOW)).toBe(true)
  })

  it('rejects old files, other keys, other sims and other versions', () => {
    expect(shouldRestore(saved({ savedAt: NOW - 27 * HOUR_MS }), current, NOW)).toBe(false)
    expect(shouldRestore(saved({ sessionKey: 'other' }), current, NOW)).toBe(false)
    expect(shouldRestore(saved({ sim: 'iracing' }), current, NOW)).toBe(false)
    expect(shouldRestore(saved({ version: SESSION_FILE_VERSION + 1 }), current, NOW)).toBe(false)
  })

  it('needs 80 % of the saved cars with the same number', () => {
    const twoChanged = cars(10, (i) => (i < 2 ? `x${i}` : String(i + 1)))
    const threeChanged = cars(10, (i) => (i < 3 ? `x${i}` : String(i + 1)))
    expect(shouldRestore(saved(), { ...current, cars: twoChanged }, NOW)).toBe(true)
    expect(shouldRestore(saved(), { ...current, cars: threeChanged }, NOW)).toBe(false)
  })
})

describe('sessionFileName', () => {
  it('makes a safe name that differs per key', () => {
    const a = sessionFileName('lmu', 'Autodromo Nazionale Monza|10|-none-')
    expect(a).toMatch(/^lmu-autodromo-nazionale-monza-10-none-[0-9a-f]{8}\.json$/)
    expect(sessionFileName('lmu', 'Autodromo Nazionale Monza|10|none')).not.toBe(a)
  })
})

describe('parseSavedSession', () => {
  it('reads a saved file and rejects broken ones', () => {
    expect(parseSavedSession(JSON.stringify(saved()))).toEqual(saved())
    expect(parseSavedSession('{')).toBeNull()
    expect(parseSavedSession(JSON.stringify({ ...saved(), worker: { pitStops: 1 } }))).toBeNull()
  })
})

class MemoryFiles implements SessionFiles {
  docs = new Map<string, SavedDirectorSession>()
  load(sim: string, key: string) {
    return this.docs.get(`${sim}/${key}`) ?? null
  }
  save(doc: SavedDirectorSession) {
    this.docs.set(`${doc.sim}/${doc.sessionKey}`, doc)
  }
  remove(sim: string, key: string) {
    this.docs.delete(`${sim}/${key}`)
  }
  setAside(sim: string, key: string) {
    this.remove(sim, key)
  }
}

const frame = (timeSec: number, carCount = 10): DirectorFrame =>
  ({
    sim: 'lmu',
    isReplay: false,
    session: { sessionKey: 'Monza|10|-none-', timeSec },
    cars: cars(carCount)
  }) as unknown as DirectorFrame

const trackingState = (timeSec: number): DirectorTrackingExport => ({
  sessionKey: 'Monza|10|-none-',
  sessionTimeSec: timeSec,
  cars: cars(10),
  data: workerData()
})

function setup() {
  const files = new MemoryFiles()
  const restored: SavedDirectorSession[] = []
  const persistence = new SessionPersistence(
    files,
    { exportMain: mainData, restore: (doc) => restored.push(doc), sessionChanged: () => {} },
    () => NOW
  )
  return { files, restored, persistence }
}

describe('SessionPersistence', () => {
  it('restores at the first frame of the session, once', () => {
    const { files, restored, persistence } = setup()
    files.save(saved())
    persistence.handleFrame(frame(4000))
    persistence.handleFrame(frame(4001))
    expect(restored).toHaveLength(1)
  })

  it('waits for a frame with cars before the check and does not save until then', () => {
    const { files, restored, persistence } = setup()
    files.save(saved())
    persistence.handleFrame(frame(4000, 0))
    persistence.handleTrackingState('lmu', trackingState(4000))
    expect(files.load('lmu', 'Monza|10|-none-')?.sessionTimeSec).toBe(3600)
    persistence.handleFrame(frame(4001))
    expect(restored).toHaveLength(1)
  })

  it('checks again after a restart and saves with the main part', () => {
    const { files, restored, persistence } = setup()
    files.save(saved())
    persistence.handleFrame(frame(4000))
    persistence.handleFrame(frame(0))
    expect(restored).toHaveLength(1)
    persistence.handleTrackingState('lmu', trackingState(60))
    expect(files.load('lmu', 'Monza|10|-none-')).toMatchObject({ sessionTimeSec: 60, savedAt: NOW, main: mainData() })
  })

  it('deletes the file of the current session on discard', () => {
    const { files, persistence } = setup()
    files.save(saved())
    persistence.handleFrame(frame(4000))
    persistence.discard()
    expect(files.load('lmu', 'Monza|10|-none-')).toBeNull()
  })
})
