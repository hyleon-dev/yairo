import { describe, expect, it, vi } from 'vitest'
import type { DirectorFrame } from '../../shared/director'
import type { DirectorTrackingData, DirectorTrackingExport } from '../sim/core/director'
import type { DirectorMainData } from './directorService'
import { SESSION_FILE_VERSION } from '../sessionFiles'
import { parseSavedSession, SessionPersistence, type SavedDirectorSession, type SessionFiles } from './sessionStore'

const HOUR_MS = 60 * 60 * 1000
const NOW = 1_800_000_000_000

const cars = (count: number) => Array.from({ length: count }, (_, i) => ({ carIdx: i, carNumber: String(i + 1) }))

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

describe('parseSavedSession', () => {
  it('reads a saved file and rejects broken ones', () => {
    expect(parseSavedSession(JSON.stringify(saved()))).toEqual(saved())
    expect(parseSavedSession('{')).toBeNull()
    expect(parseSavedSession(JSON.stringify({ ...saved(), worker: { pitStops: 1 } }))).toBeNull()
  })
})

class MemoryFiles implements SessionFiles {
  docs = new Map<string, SavedDirectorSession>()
  get(key = 'Monza|10|-none-') {
    return this.docs.get(`lmu/${key}`) ?? null
  }
  async load(sim: string, key: string) {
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

const frame = (timeSec: number, carCount = 10, sessionKey = 'Monza|10|-none-'): DirectorFrame =>
  ({
    sim: 'lmu',
    isReplay: false,
    session: { sessionKey, timeSec },
    cars: cars(carCount)
  }) as unknown as DirectorFrame

const trackingState = (timeSec: number): DirectorTrackingExport => ({
  sessionKey: 'Monza|10|-none-',
  sessionTimeSec: timeSec,
  cars: cars(10),
  data: workerData()
})

const loaded = () => new Promise((resolve) => setImmediate(resolve))

function setup() {
  const files = new MemoryFiles()
  const restored: { saved: SavedDirectorSession; workerOnly: boolean }[] = []
  const sessionChanged = vi.fn()
  const persistence = new SessionPersistence(
    files,
    { exportMain: mainData, restore: (saved, workerOnly) => restored.push({ saved, workerOnly }), sessionChanged },
    () => NOW
  )
  return { files, restored, persistence, sessionChanged }
}

describe('SessionPersistence', () => {
  it('restores at the first frame of the session, once', async () => {
    const { files, restored, persistence } = setup()
    files.save(saved())
    persistence.handleFrame(frame(4000))
    persistence.handleFrame(frame(4001))
    await loaded()
    persistence.handleFrame(frame(4002))
    await loaded()
    expect(restored).toEqual([{ saved: saved(), workerOnly: false }])
  })

  it('waits for a frame with cars before the check and does not save until then', async () => {
    const { files, restored, persistence } = setup()
    files.save(saved())
    persistence.handleFrame(frame(4000, 0))
    persistence.handleTrackingState('lmu', trackingState(4000))
    expect(files.get()?.sessionTimeSec).toBe(3600)
    persistence.handleFrame(frame(4001))
    persistence.handleTrackingState('lmu', trackingState(4001))
    expect(files.get()?.sessionTimeSec).toBe(3600)
    await loaded()
    expect(restored).toHaveLength(1)
  })

  it('drops the data of a session that ended while it was loading', async () => {
    const { files, restored, persistence } = setup()
    files.save(saved())
    persistence.handleFrame(frame(4000))
    persistence.handleFrame(frame(5, 10, 'Spa|10|-none-'))
    await loaded()
    expect(restored).toHaveLength(0)
  })

  it('checks again after a restart and saves with the main part', async () => {
    const { files, restored, persistence } = setup()
    files.save(saved())
    persistence.handleFrame(frame(4000))
    await loaded()
    persistence.handleFrame(frame(0))
    await loaded()
    expect(restored).toHaveLength(1)
    persistence.handleTrackingState('lmu', trackingState(60))
    expect(files.get()).toMatchObject({ sessionTimeSec: 60, savedAt: NOW, main: mainData() })
  })

  it('restores only the worker after its crash', async () => {
    const { files, restored, persistence, sessionChanged } = setup()
    persistence.handleFrame(frame(4000))
    await loaded()
    persistence.handleTrackingState('lmu', trackingState(4060))
    persistence.workerCrashed()
    sessionChanged.mockClear()
    persistence.handleFrame(frame(4100))
    await loaded()
    expect(restored).toMatchObject([{ workerOnly: true, saved: { sessionTimeSec: 4060 } }])
    expect(sessionChanged).not.toHaveBeenCalled()
    expect(files.get()).not.toBeNull()
  })

  it('restores everything if another session runs after the crash', async () => {
    const { files, restored, persistence } = setup()
    files.save(saved({ sessionKey: 'Spa|10|-none-' }))
    persistence.handleFrame(frame(4000))
    await loaded()
    persistence.workerCrashed()
    persistence.handleFrame(frame(4100, 10, 'Spa|10|-none-'))
    await loaded()
    expect(restored).toMatchObject([{ workerOnly: false }])
  })

  it('deletes the file of the current session on discard', async () => {
    const { files, persistence } = setup()
    files.save(saved())
    persistence.handleFrame(frame(4000))
    await loaded()
    persistence.discard()
    expect(files.get()).toBeNull()
  })
})
