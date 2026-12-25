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
    updateDirectorTracking(snap('green', 10, [car(0, '7', false)], 'parade'))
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

