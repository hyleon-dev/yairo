import { describe, expect, it, vi } from 'vitest'
import { parseOverlaySession, type SavedOverlaySession } from './overlaySessions'
import type { SimSnapshot } from './sim/snapshot'

const LAP_SEC = 90
const PIT_LAP = 5

interface Car {
  number?: string
  name?: string
}

const snap = (sessionKey: string, lap: number, { number = '7', name = 'GT3' }: Car = {}, isReplay = false): SimSnapshot =>
  ({
    sim: 'iracing',
    session: { sessionKey, sessionTimeSec: lap * LAP_SEC },
    ownCarIdx: 0,
    isReplay,
    player: { lap, fuelLevelL: 100 - lap * 3, virtualEnergyPct: null },
    cars: [
      {
        carIdx: 0,
        carNumber: number,
        carName: name,
        driverId: 70,
        isLive: true,
        surface: lap === PIT_LAP ? 'in-pit-stall' : 'on-track',
        lapsCompleted: lap,
        lastLapTime: LAP_SEC
      }
    ]
  }) as unknown as SimSnapshot

class MemoryFiles {
  docs = new Map<string, string>()
  load(sim: string, key: string): SavedOverlaySession | null {
    return parseOverlaySession(this.docs.get(`${sim}/${key}`) ?? '')
  }
  save(doc: SavedOverlaySession): void {
    this.docs.set(`${doc.sim}/${doc.sessionKey}`, JSON.stringify(doc))
  }
}

// Fresh module state, like a real start of the app.
async function startApp(files: MemoryFiles) {
  vi.resetModules()
  const { OverlaySessions } = await import('./overlaySessions')
  const tracking = await import('./sim/core/tracking')
  const fuel = await import('./sim/core/fuel')
  const sessions = new OverlaySessions(files)
  return {
    tick(data: SimSnapshot) {
      tracking.updateStintTracking(data)
      fuel.trackFuelConsumption(data)
      tracking.updateLapStats(data)
      sessions.update(data, 1_800_000_000_000 + data.session.sessionTimeSec * 1000)
    },
    drive(key: string, fromLap: number, toLap: number, car?: Car) {
      for (let lap = fromLap; lap <= toLap; lap++) this.tick(snap(key, lap, car))
    },
    quit: () => sessions.save(),
    values: (lap: number) => ({
      average: tracking.avgLapTimeSec(70),
      stintLaps: tracking.stintLaps(0, lap),
      fuelLaps: fuel.exportFuelHistory().map((entry) => entry.lap)
    })
  }
}

describe('OverlaySessions', () => {
  it('brings lap average, stint laps and fuel use back after a restart', async () => {
    const files = new MemoryFiles()
    const before = await startApp(files)
    before.drive('race', 0, 10)
    const values = before.values(10)
    expect(values).toEqual({ average: LAP_SEC, stintLaps: 5, fuelLaps: [5, 6, 7, 8, 9] })
    before.quit()

    const after = await startApp(files)
    after.tick(snap('race', 10))
    expect(after.values(10)).toEqual(values)
  })

  it('finds the data again after another session in between', async () => {
    const files = new MemoryFiles()
    const app = await startApp(files)
    app.drive('race', 0, 10)
    app.drive('practice', 0, 2)
    expect(app.values(2).stintLaps).toBe(2)
    app.tick(snap('race', 12))
    expect(app.values(12)).toMatchObject({ average: LAP_SEC, stintLaps: 7 })
  })

  it('starts empty for a restarted session and for another car', async () => {
    const files = new MemoryFiles()
    const before = await startApp(files)
    before.drive('race', 0, 10)
    before.quit()

    const empty = { average: -1, fuelLaps: [] }
    const restarted = await startApp(files)
    restarted.tick(snap('race', 1))
    expect(restarted.values(1)).toMatchObject(empty)

    const otherNumber = await startApp(files)
    otherNumber.tick(snap('race', 10, { number: '8' }))
    expect(otherNumber.values(10)).toMatchObject({ ...empty, stintLaps: 10 })

    const otherModel = await startApp(files)
    otherModel.tick(snap('race', 10, { name: 'GT4' }))
    expect(otherModel.values(10).fuelLaps).toEqual([])
  })

  it('does not save in a replay', async () => {
    const files = new MemoryFiles()
    const app = await startApp(files)
    app.drive('race', 0, 3)
    app.quit()
    const live = new Map(files.docs)
    app.tick(snap('race', 1, {}, true))
    app.quit()
    expect(files.docs).toEqual(live)
  })
})

describe('parseOverlaySession', () => {
  it('rejects broken files', () => {
    const base = { version: 1, sim: 'iracing', sessionKey: 'race', savedAt: 1, sessionTimeSec: 1, cars: [] }
    const lapStats = { lapTimeStats: [], lastPitLaps: [] }
    expect(parseOverlaySession(JSON.stringify({ ...base, lapStats, fuel: null }))).not.toBeNull()
    expect(parseOverlaySession('{')).toBeNull()
    expect(parseOverlaySession(JSON.stringify({ ...base, lapStats }))).toBeNull()
    expect(parseOverlaySession(JSON.stringify({ ...base, lapStats: {}, fuel: null }))).toBeNull()
    expect(parseOverlaySession(JSON.stringify({ lapStats, fuel: null }))).toBeNull()
  })
})
