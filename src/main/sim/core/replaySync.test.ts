import { describe, expect, it } from 'vitest'
import type { DirectorCar, DirectorFrame } from '../../../shared/director'
import { COARSE_INTERVAL_SEC, FINE_WINDOW_SEC, REPLAY_LAG_SEC, ReplayRecorder } from './replaySync'

function car(carIdx: number, position: number, lapDistPct: number, patch: Partial<DirectorCar> = {}): DirectorCar {
  return {
    carIdx,
    name: `Driver ${carIdx}`,
    classId: 1,
    position,
    classPosition: position,
    lapsCompleted: 3,
    lapDistPct,
    gapToClassLeaderSec: position === 1 ? 0 : position * 1.5,
    intervalSec: position === 1 ? null : 1.5,
    lapsDownToLeader: 0,
    lapsDownToAhead: 0,
    lastLapTime: 90,
    bestLapTime: 89,
    status: 'running',
    pitStops: 0,
    tireCompound: 0,
    isClassFastestLap: false,
    intervalTrendPerLapSec: 0.1,
    incident: null,
    sectors: null,
    ...patch
  } as DirectorCar
}

function frame(timeSec: number, cars: DirectorCar[], patch: Partial<DirectorFrame> = {}): DirectorFrame {
  return {
    session: { timeSec, leaderLap: 4, lapsToGo: null, timeRemainSec: 1000 - timeSec, raceElapsedSec: timeSec, flags: 0, state: 'racing' },
    cars,
    battle: null,
    driverGaps: null,
    pairLaps: null,
    pitWindow: null,
    liveLap: null,
    onboard: null,
    sync: { mode: 'live', pictureTimeSec: null },
    rivals: [],
    teamCar: null,
    ...patch
  } as DirectorFrame
}

describe('ReplayRecorder', () => {
  it('shows a car as finished only from its finish on', () => {
    const recorder = new ReplayRecorder()
    recorder.record(frame(100, [car(1, 1, 0.99)]))
    recorder.record(frame(101, [car(1, 1, 0.01, { finished: true, isClassFastestLap: true })]))
    const live = frame(200, [car(1, 1, 0.5, { finished: true })])
    expect(recorder.displayFrame(live, 100).cars[0].finished).toBe(false)
    expect(recorder.displayFrame(live, 101).cars[0]).toMatchObject({ finished: true, isClassFastestLap: true })
  })

  it('passes the live frame through when the sim reports no picture time', () => {
    const recorder = new ReplayRecorder()
    const live = frame(10, [car(1, 1, 0.5)])
    expect(recorder.displayFrame(live, undefined)).toBe(live)
  })

  it('shows the recorded order at the picture time and keeps names live', () => {
    const recorder = new ReplayRecorder()
    recorder.record(frame(100, [car(1, 1, 0.5), car(2, 2, 0.48)]))
    recorder.record(frame(100.5, [car(1, 1, 0.51), car(2, 2, 0.49)]))
    const live = frame(200, [car(2, 1, 0.6, { name: 'New name' }), car(1, 2, 0.58)])
    const shown = recorder.displayFrame(live, 100)
    expect(shown.sync).toEqual({ mode: 'replay', pictureTimeSec: 100 })
    expect(shown.cars.map((entry) => [entry.carIdx, entry.position])).toEqual([
      [1, 1],
      [2, 2]
    ])
    expect(shown.cars[1].name).toBe('New name')
    expect(shown.session.timeRemainSec).toBe(900)
    expect(shown.cars[0].intervalTrendPerLapSec).toBeNull()
  })

  it('interpolates the track position between two entries, also over the line', () => {
    const recorder = new ReplayRecorder()
    recorder.record(frame(100, [car(1, 1, 0.98)]))
    recorder.record(frame(100.5, [car(1, 1, 0.02)]))
    const shown = recorder.displayFrame(frame(200, [car(1, 1, 0.5)]), 100.25)
    expect(shown.cars[0].lapDistPct).toBeCloseTo(0)
  })

  it('shows the picture moment while watching live, without dropping live-only data', () => {
    const recorder = new ReplayRecorder()
    recorder.record(frame(99, [car(1, 1, 0.4), car(2, 2, 0.3)]))
    const liveLap = {} as DirectorFrame['liveLap']
    const shown = recorder.displayFrame(frame(100, [car(2, 1, 0.45), car(1, 2, 0.44)], { liveLap }), 99)
    expect(shown.sync.mode).toBe('live')
    expect(shown.cars[0].carIdx).toBe(1)
    expect(shown.liveLap).toBe(liveLap)
  })

  it('drops live-only data in a replay and rebuilds the battle gap', () => {
    const recorder = new ReplayRecorder()
    recorder.record(frame(100, [car(1, 1, 0.5), car(2, 2, 0.48)]))
    const battle = { aheadCarIdx: 2, behindCarIdx: 1, gapSec: 0.4, lapsDown: 0, trendPerLapSec: -0.1, history: [1], lapsToCatch: 3 }
    const shown = recorder.displayFrame(frame(200, [car(2, 1, 0.6), car(1, 2, 0.58)], { battle, liveLap: {} as DirectorFrame['liveLap'] }), 100)
    expect(shown.liveLap).toBeNull()
    expect(shown.battle).toEqual({
      aheadCarIdx: 1,
      behindCarIdx: 2,
      gapSec: 3,
      lapsDown: 0,
      trendPerLapSec: null,
      history: [],
      lapsToCatch: null
    })
  })

  it('marks a moment before the record, and a picture of another session, as unrecorded', () => {
    const recorder = new ReplayRecorder()
    recorder.record(frame(100, [car(1, 1, 0.5)]))
    const live = frame(200, [car(1, 1, 0.5)])
    expect(recorder.displayFrame(live, 50).sync.mode).toBe('unrecorded')
    expect(recorder.displayFrame(live, null).sync.mode).toBe('unrecorded')
    expect(recorder.displayFrame(live, 200 - REPLAY_LAG_SEC + 1)).toBe(live)
  })

  it('treats a gap in the record as unrecorded', () => {
    const recorder = new ReplayRecorder()
    recorder.record(frame(100, [car(1, 1, 0.5)]))
    recorder.record(frame(300, [car(1, 1, 0.5)]))
    expect(recorder.displayFrame(frame(400, [car(1, 1, 0.5)]), 200).sync.mode).toBe('unrecorded')
  })

  it('keeps only coarse entries outside of the fine window', () => {
    const recorder = new ReplayRecorder()
    for (let t = 0; t <= FINE_WINDOW_SEC + 600; t += 0.5) recorder.record(frame(t, [car(1, 1, (t / 90) % 1)]))
    expect(recorder.oldestSec()).toBe(0)
    const old = recorder.displayFrame(frame(FINE_WINDOW_SEC + 700, [car(1, 1, 0)]), 15)
    expect(old.sync.mode).toBe('replay')
    // No interpolation across the 10 s between two coarse entries.
    expect(old.cars[0].lapDistPct).toBeCloseTo(COARSE_INTERVAL_SEC / 90)
  })

  it('restores saved entries before the recorded ones and drops cars with another number', () => {
    const saved = new ReplayRecorder()
    saved.record(frame(10, [car(1, 1, 0.5), car(2, 2, 0.4)]))
    const recorder = new ReplayRecorder()
    recorder.record(frame(100, [car(1, 1, 0.5), car(2, 2, 0.4)]))
    recorder.importState(saved.takeNewEntries(), (carIdx) => carIdx === 1)
    expect(recorder.oldestSec()).toBe(10)
    const shown = recorder.displayFrame(frame(200, [car(2, 1, 0.9), car(1, 2, 0.8)]), 12)
    expect(shown.cars.find((entry) => entry.carIdx === 1)?.lapDistPct).toBeCloseTo(0.5)
    // Car 2 has no saved row, so it keeps its live values.
    expect(shown.cars.find((entry) => entry.carIdx === 2)?.lapDistPct).toBeCloseTo(0.9)
  })

  it('hands out every entry once, also after a restore', () => {
    const times = (recorder: ReplayRecorder) => recorder.takeNewEntries().entries.map((entry) => entry.timeSec)
    const first = new ReplayRecorder()
    for (const t of [0, 10, 20]) first.record(frame(t, [car(1, 1, 0.5)]))
    const state = first.takeNewEntries()
    expect(state.entries.map((entry) => entry.timeSec)).toEqual([0, 10, 20])
    first.record(frame(30, [car(1, 1, 0.5)]))
    expect(times(first)).toEqual([30])
    expect(times(first)).toEqual([])

    const second = new ReplayRecorder()
    second.record(frame(100, [car(1, 1, 0.5)]))
    // The file can hold an entry twice.
    second.importState({ ...state, entries: [...state.entries, ...state.entries] }, () => true)
    expect(second.oldestSec()).toBe(0)
    expect(times(second)).toEqual([100])
    second.reset()
    second.record(frame(5, [car(1, 1, 0.5)]))
    expect(times(second)).toEqual([5])
  })
})
