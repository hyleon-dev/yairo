import { describe, expect, it } from 'vitest'
import type { SimCar, SimSnapshot } from '../snapshot'
import {
  buildDirectorFrame,
  discardDirectorTracking,
  exportDirectorTracking,
  importDirectorTracking,
  isReplayJump,
  lapsToGo,
  officialGrid,
  simGrid,
  updateDirectorTracking
} from './director'

const car = (carIdx: number, carNumber: string, inStall: boolean): SimCar =>
  ({
    carIdx,
    carNumber,
    isLive: true,
    surface: inStall ? 'in-pit-stall' : 'on-track',
    driverId: carIdx + 100,
    classId: 1,
    position: carIdx + 1,
    lap: 3,
    lapsCompleted: 2,
    lapDistPct: 0.5,
    lastLapTime: 90,
    bestLapTime: 90,
    gapToLeaderSec: 0
  }) as unknown as SimCar

const snap = (sessionKey: string, timeSec: number, cars: SimCar[], state = 'racing'): SimSnapshot =>
  ({
    sim: 'lmu',
    session: { sessionKey, sessionNum: 10, sessionTimeSec: timeSec, sessionType: 'Race', state },
    ownCarIdx: -1,
    focusCarIdx: -1,
    isDriving: false,
    isReplay: false,
    player: null,
    cars
  }) as unknown as SimSnapshot

describe('director tracking export/import', () => {
  it('keeps pit stops through export, discard and import, drops cars with another number', () => {
    updateDirectorTracking(snap('roundtrip', 10, [car(0, '7', false), car(1, '8', false)]))
    updateDirectorTracking(snap('roundtrip', 11, [car(0, '7', true), car(1, '8', true)]))
    const saved = exportDirectorTracking()!
    expect(saved.data.pitStops).toEqual([
      [0, 1],
      [1, 1]
    ])

    discardDirectorTracking()
    updateDirectorTracking(snap('roundtrip', 12, [car(0, '7', false), car(1, '99', false)]))
    expect(exportDirectorTracking()!.data.pitStops).toEqual([])

    importDirectorTracking(saved.data, saved.cars)
    updateDirectorTracking(snap('roundtrip', 13, [car(0, '7', false), car(1, '99', false)]))
    expect(exportDirectorTracking()!.data.pitStops).toEqual([[0, 1]])
  })

  it('returns the data of the ended session at a restart', () => {
    updateDirectorTracking(snap('restart', 50, [car(0, '7', false)]))
    updateDirectorTracking(snap('restart', 51, [car(0, '7', true)]))
    const ended = updateDirectorTracking(snap('restart', 0, [car(0, '7', false)]))
    expect(ended).toMatchObject({ sessionKey: 'restart', sessionTimeSec: 51, data: { pitStops: [[0, 1]] } })
    expect(exportDirectorTracking()!.data.pitStops).toEqual([])
  })

  it('keeps the green flag time through export and import', () => {
    updateDirectorTracking(snap('green', 41, [car(0, '7', false)], 'parade'))
    updateDirectorTracking(snap('green', 42, [car(0, '7', false)]))
    const saved = exportDirectorTracking()!
    expect(saved.data.greenTimeSec).toBe(42)

    discardDirectorTracking()
    updateDirectorTracking(snap('green', 60, [car(0, '7', false)]))
    expect(exportDirectorTracking()!.data.greenTimeSec).toBeNull()
    importDirectorTracking(saved.data, saved.cars)
    updateDirectorTracking(snap('green', 61, [car(0, '7', false)]))
    expect(exportDirectorTracking()!.data.greenTimeSec).toBe(42)
  })
})

describe('officialGrid', () => {
  const entry = (carIdx: number, classId: number, position: number, lapsCompleted = 0): SimCar =>
    ({ ...car(carIdx, String(carIdx), false), classId, official: { position, lapsCompleted } }) as unknown as SimCar

  it('numbers the official order per class', () => {
    const grid = officialGrid([entry(0, 2, 3), entry(1, 1, 1), entry(2, 2, 2), entry(3, 1, 4)])
    expect([...(grid ?? [])].sort((a, b) => a[0] - b[0])).toEqual([
      [0, 2],
      [1, 1],
      [2, 1],
      [3, 2]
    ])
  })

  it('is null without results or once a car has completed a lap', () => {
    expect(officialGrid([car(0, '7', false)])).toBeNull()
    expect(officialGrid([entry(0, 1, 1, 1), entry(1, 1, 2)])).toBeNull()
  })
})

describe('replay file', () => {
  const replaySnap = (timeSec: number, cars: SimCar[]): SimSnapshot => ({
    ...snap('replay-file', timeSec, cars),
    isReplay: true,
    isReplayFile: true
  })

  it('starts the trackers again after a seek, without saving', () => {
    updateDirectorTracking(replaySnap(100, [car(0, '7', false)]))
    updateDirectorTracking(replaySnap(100.1, [car(0, '7', true)]))
    expect(exportDirectorTracking()!.data.pitStops).toEqual([[0, 1]])
    expect(updateDirectorTracking(replaySnap(40, [car(0, '7', false)]))).toBeNull()
    expect(exportDirectorTracking()!.data.pitStops).toEqual([])
  })

  it('keeps the trackers while the replay plays on', () => {
    updateDirectorTracking(replaySnap(200, [car(0, '7', false)]))
    updateDirectorTracking(replaySnap(200.5, [car(0, '7', true)]))
    updateDirectorTracking(replaySnap(201, [car(0, '7', true)]))
    expect(exportDirectorTracking()!.data.pitStops).toEqual([[0, 1]])
  })

  it('detects jumps back and far forward', () => {
    expect(isReplayJump(100, 98)).toBe(true)
    expect(isReplayJump(100, 103)).toBe(true)
    expect(isReplayJump(100, 100.5)).toBe(false)
    expect(isReplayJump(100, 100)).toBe(false)
  })
})

describe('order at the finish', () => {
  // Official positions stay at 0 before 1 until `officialSwapped`, like iRacing's late results.
  const at = (timeSec: number, state: string, distances: [number, number], officialSwapped = false) => {
    const cars = distances.map((distance, carIdx) => ({
      ...car(carIdx, String(carIdx), false),
      position: officialSwapped ? 2 - carIdx : carIdx + 1,
      lapsCompleted: Math.floor(distance),
      lapDistPct: distance % 1
    }))
    const tick = snap('finish', timeSec, cars, state)
    updateDirectorTracking(tick)
    const frame = buildDirectorFrame(tick)
    return frame.cars.map((entry) => `${entry.carIdx}:P${entry.classPosition}${entry.finished ? ' finished' : ''}`)
  }

  it('keeps a pass on the last lap until the official result is there', () => {
    for (let i = 0; i <= 50; i++) at(100 + i, 'racing', [34.4 + i * 0.008, 34.38 + i * 0.01])
    expect(at(151, 'checkered', [34.808, 34.9])).toEqual(['1:P1', '0:P2'])
    expect(at(161, 'checkered', [34.9, 35.001])).toEqual(['1:P1 finished', '0:P2'])
    expect(at(171, 'checkered', [35.001, 35.05])).toEqual(['1:P1 finished', '0:P2 finished'])
    // The winner slows down on the cool-down lap.
    expect(at(181, 'cooldown', [35.2, 35.06])).toEqual(['1:P1 finished', '0:P2 finished'])
    expect(at(187, 'cooldown', [35.3, 35.07], true)).toEqual(['1:P1 finished', '0:P2 finished'])
  })
})

describe('position history', () => {
  // Car 1 passes car 0, the official positions stay old.
  const drive = (sessionKey: string, state: string) => {
    for (let i = 0; i <= 100; i++) {
      const cars = [34.4 + i * 0.008, 34.38 + i * 0.01].map((distance, carIdx) => ({
        ...car(carIdx, String(carIdx), false),
        lapsCompleted: Math.floor(distance),
        lapDistPct: distance % 1
      }))
      updateDirectorTracking(snap(sessionKey, 100 + i, cars, i < 45 ? 'racing' : state))
    }
    const history = exportDirectorTracking()!.data.raceHistory!
    return history.laps.flatMap(([carIdx, laps]) => laps.map(([lap, , classPosition]) => `${carIdx}: lap ${lap} P${classPosition}`))
  }

  it.each(['racing', 'checkered'])('stores the position at the line in state %s', (state) => {
    expect(drive(`history-${state}`, state).sort()).toEqual(['0: lap 35 P2', '1: lap 35 P1'])
  })
})

describe('LMU race', () => {
  const at = (sessionKey: string, timeSec: number, distances: number[], extra: Partial<SimCar> = {}) => {
    const cars = distances.map((distance, carIdx) => ({
      ...car(carIdx, String(carIdx), false),
      lapsCompleted: Math.floor(distance),
      lapDistPct: distance % 1,
      ...extra
    }))
    const tick = snap(sessionKey, timeSec, cars)
    updateDirectorTracking(tick)
    return buildDirectorFrame(tick)
  }

  // Car 0 is 0.05 laps ahead. Only its lap position is close to the one before the jump.
  it('keeps the order after the session time jumped from the menu into the race', () => {
    at('time-jump', 0, [0.73, 0.73])
    const epoch = at('time-jump', 0.1, [0.73, 0.73]).trackingEpoch
    let frame = at('time-jump', 228, [1.56, 1.51])
    expect(frame.trackingEpoch).toBe(epoch + 1)
    for (let i = 1; i <= 220; i++) {
      frame = at('time-jump', 228 + i / 2, [1.56 + i * 0.005, 1.51 + i * 0.005])
      expect(frame.cars.map((entry) => entry.carIdx)).toEqual([0, 1])
    }
  })

  // Car 1 pulls away faster, then falls back beside car 0.
  it('keeps the grid order when cars swap in the formation lap', () => {
    const tick = (timeSec: number, distances: number[], state: string) => {
      const cars = distances.map((lapDistPct, carIdx) => ({ ...car(carIdx, String(carIdx), false), position: carIdx + 1, lapDistPct }))
      const frame = snap('formation', timeSec, cars, state)
      updateDirectorTracking(frame)
      return buildDirectorFrame(frame)
    }
    for (let i = 0; i < 100; i++) tick(i / 2, [0.82 + i * 0.001, 0.821 + i * 0.001], 'parade')
    for (let i = 0; i < 20; i++) tick(50 + i / 2, [0.92 + i * 0.001, 0.92 + i * 0.001], 'parade')
    const green = tick(60, [0.94, 0.94], 'racing')
    expect(green.cars.map((entry) => entry.carIdx)).toEqual([0, 1])
  })

  it('shows no lap down while the lap counter is late at the line', () => {
    const leader = { ...car(0, '7', false), lapsCompleted: 3, lapDistPct: 0.03, raceProgress: 3.03 }
    const late = { ...car(1, '8', false), lapsCompleted: 2, lapDistPct: 0.001, raceProgress: 3.001 }
    const tick = snap('late-counter', 100, [leader, late])
    updateDirectorTracking(tick)
    expect(buildDirectorFrame(tick).cars[1].lapsDownToLeader).toBe(0)
  })

  it('counts whole laps at the finish, also for a retired car', () => {
    const at = (carIdx: number, lapsCompleted: number, lapDistPct: number, extra: Partial<SimCar>): SimCar =>
      ({ ...car(carIdx, String(carIdx), false), lapsCompleted, lapDistPct, raceProgress: lapsCompleted + lapDistPct, ...extra }) as SimCar
    // Real result in LMU: the winner stands just after the line, the retired car is in its garage.
    const cars = [
      at(0, 19, 0.01, { finished: true }),
      at(1, 18, 0.3, { finished: true }),
      at(2, 18, 0.4, { finished: false }),
      at(3, 9, 0.02, { finished: false, isLive: false })
    ]
    const tick = snap('finish-laps', 100, cars, 'checkered')
    updateDirectorTracking(tick)
    expect(buildDirectorFrame(tick).cars.map((entry) => entry.lapsDownToLeader)).toEqual([0, 1, 0, 10])
  })

  it('takes the grid of the sim when the start was not seen', () => {
    const cars = [
      { ...car(0, '7', false), gridPosition: 5 },
      { ...car(1, '8', false), gridPosition: 2 },
      { ...car(2, '9', false), classId: 2, gridPosition: 3 }
    ]
    expect([...simGrid(cars)]).toEqual([[1, 1], [2, 1], [0, 2]])
    const tick = snap('sim-grid', 100, cars)
    updateDirectorTracking(tick)
    expect(buildDirectorFrame(tick).cars.find((entry) => entry.carIdx === 0)?.startClassPosition).toBe(2)
  })
})

describe('lapsToGo', () => {
  it('counts the current lap of the leader in lap races', () => {
    expect(lapsToGo(true, 'racing', 50, 46)).toBe(5)
    expect(lapsToGo(true, 'racing', 50, 50)).toBe(1)
  })

  it('is null outside of racing lap races', () => {
    expect(lapsToGo(true, 'racing', null, 10)).toBeNull()
    expect(lapsToGo(true, 'parade', 50, 0)).toBeNull()
    expect(lapsToGo(false, 'racing', 50, 10)).toBeNull()
    expect(lapsToGo(true, 'checkered', 50, 50)).toBeNull()
  })
})

