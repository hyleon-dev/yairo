import { appendFileSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { SESSION_FILE_VERSION, sessionFileName } from '../sessionFiles'
import { DirectorSessionStore } from './sessionFileStore'
import type { SavedDirectorSession } from './sessionStore'

const KEY = 'Monza|10|-none-'
const FILE = sessionFileName('lmu', KEY)
const REPLAY_FILE = FILE.replace('.json', '.replay.jsonl')

const record = (...times: number[]) => ({
  fields: 15,
  entries: times.map((timeSec) => ({ timeSec, session: {} as never, cars: 'AAAA' }))
})

const doc = (sessionTimeSec: number, replayRecord?: ReturnType<typeof record>): SavedDirectorSession => ({
  version: SESSION_FILE_VERSION,
  sim: 'lmu',
  sessionKey: KEY,
  savedAt: 1,
  sessionTimeSec,
  cars: [],
  worker: { pitStops: [], startClassPositions: [], lapHistory: [], lapTimeStats: [], lastPitLaps: [], replayRecord },
  main: {
    log: [],
    nextEventId: 1,
    battle: null,
    focusCar: null,
    lowerThirdCar: null,
    favoriteCar: null,
    towerClassId: null
  }
})

let dir: string
let store: DirectorSessionStore
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'yairo-sessions-'))
  store = new DirectorSessionStore(dir)
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const times = async () => (await store.load('lmu', KEY))?.worker.replayRecord?.entries.map((entry) => entry.timeSec)

describe('DirectorSessionStore', () => {
  it('appends the replay entries and keeps them out of the main file', async () => {
    store.save(doc(60, record(0, 10)))
    store.save(doc(120, record(20)))
    store.save(doc(180, record()))
    // No wait: load runs after the saves.
    expect(await store.load('lmu', KEY)).toMatchObject({ sessionTimeSec: 180 })
    expect(await times()).toEqual([0, 10, 20])
    expect(readFileSync(join(dir, FILE), 'utf-8')).not.toContain('replayRecord')
    expect(readdirSync(dir).sort()).toEqual([FILE, REPLAY_FILE].sort())
  })

  it('survives a line cut off by a crash', async () => {
    store.save(doc(60, record(0)))
    await store.idle()
    appendFileSync(join(dir, REPLAY_FILE), '\n{"fields":15,"entr')
    store.save(doc(120, record(20)))
    expect(await times()).toEqual([0, 20])
  })

  it('moves the record of an older file into its own file', async () => {
    writeFileSync(join(dir, FILE), JSON.stringify(doc(60, record(0, 10))))
    expect(await times()).toEqual([0, 10])
    store.save(doc(120, record(20)))
    expect(await times()).toEqual([0, 10, 20])
  })

  it('removes and sets aside both files', async () => {
    store.save(doc(60, record(0)))
    store.setAside('lmu', KEY)
    expect(await store.load('lmu', KEY)).toBeNull()
    expect(readdirSync(dir).sort()).toEqual([FILE.replace('.json', '.rejected.json'), REPLAY_FILE.replace('.replay', '.rejected.replay')].sort())
    store.save(doc(60, record(0)))
    store.remove('lmu', KEY)
    await store.idle()
    expect(readdirSync(dir)).toHaveLength(2)
  })

  it('returns null without a file or with a broken one', async () => {
    expect(await store.load('lmu', KEY)).toBeNull()
    writeFileSync(join(dir, FILE), '{')
    expect(await store.load('lmu', KEY)).toBeNull()
  })
})
