import { describe, expect, it } from 'vitest'
import { MAX_HISTORY_LAPS, RaceHistory, resolveHistoryCars, type RaceHistoryContext, type RaceHistorySample } from './raceHistory'

const conditions = { airTemp: 20, trackTemp: 30, trackWetness: 1, rain: 0, yellow: false }

function context(timeSec: number, patch: Partial<RaceHistoryContext> = {}): RaceHistoryContext {
  return {
    timeSec,
    recordLaps: true,
    recordConditions: true,
    yellow: false,
    classPosition: () => 3,
    conditions: () => conditions,
    ...patch
  }
}

function sample(lapsCompleted: number, lastLapTime: number, inPits = false): RaceHistorySample {
  return { carIdx: 1, driverId: 7, lapsCompleted, lastLapTime, inPits }
}

describe('RaceHistory', () => {
  it('adds one entry per lap with the lap time that comes a few ticks later', () => {
    const history = new RaceHistory()
    history.update(context(0), [sample(0, -1)])
    history.update(context(90), [sample(1, -1)])
    history.update(context(90.2), [sample(1, 90.1)])
    expect(history.laps(1)).toEqual([
      { lap: 1, timeSec: 90, classPosition: 3, lapTimeSec: 90.1, pit: false, yellow: false, driverId: 7 }
    ])
  })

  it('takes a lap time that came before the lap counter', () => {
    const history = new RaceHistory()
    history.update(context(0), [sample(0, -1)])
    history.update(context(89.9), [sample(0, 90.1)])
    history.update(context(90), [sample(1, 90.1)])
    expect(history.laps(1)[0].lapTimeSec).toBe(90.1)
  })

  it('marks pit and yellow laps', () => {
    const history = new RaceHistory()
    history.update(context(0), [sample(0, -1)])
    history.update(context(80, { yellow: true }), [sample(0, -1, true)])
    history.update(context(90), [sample(1, 95)])
    history.update(context(180), [sample(2, 90)])
    expect(history.laps(1).map((lap) => [lap.pit, lap.yellow])).toEqual([
      [true, true],
      [false, false]
    ])
  })

  it('records no laps outside of racing', () => {
    const history = new RaceHistory()
    history.update(context(0, { recordLaps: false }), [sample(0, -1)])
    history.update(context(90, { recordLaps: false }), [sample(1, 90)])
    expect(history.laps(1)).toEqual([])
  })

  it('records the conditions once per minute', () => {
    const history = new RaceHistory()
    for (let t = 0; t <= 150; t += 10) history.update(context(t), [])
    expect(history.allConditions().map((entry) => entry.timeSec)).toEqual([0, 60, 120])
  })

  it('keeps at most the last laps', () => {
    const history = new RaceHistory()
    history.update(context(0), [sample(0, -1)])
    for (let lap = 1; lap <= MAX_HISTORY_LAPS + 5; lap++) history.update(context(lap * 10), [sample(lap, 10)])
    expect(history.laps(1)).toHaveLength(MAX_HISTORY_LAPS)
    expect(history.laps(1)[0].lap).toBe(6)
  })

  it('changes the version only when the chosen cars or the conditions change', () => {
    const history = new RaceHistory()
    history.update(context(0), [sample(0, -1), { ...sample(0, -1), carIdx: 2 }])
    const before = history.version([1])
    history.update(context(10), [{ ...sample(1, 90), carIdx: 2 }])
    expect(history.version([1])).toBe(before)
    history.update(context(20), [sample(1, 90)])
    expect(history.version([1])).not.toBe(before)
  })

  it('restores saved laps before the live ones, only for kept cars', () => {
    const saved = new RaceHistory()
    saved.update(context(0), [sample(0, -1), { ...sample(0, -1), carIdx: 2 }])
    saved.update(context(90, { yellow: true }), [sample(1, 90, true), { ...sample(1, 90), carIdx: 2 }])
    saved.update(context(180), [sample(2, 90)])

    const history = new RaceHistory()
    history.update(context(200), [sample(2, 90)])
    history.update(context(270), [sample(3, 90)])
    history.importState(saved.exportState(), (carIdx) => carIdx === 1)
    expect(history.laps(1).map((lap) => lap.lap)).toEqual([1, 2, 3])
    expect(history.laps(1)[0]).toMatchObject({ pit: true, yellow: true })
    expect(history.laps(2)).toEqual([])
    expect(history.allConditions().map((entry) => entry.timeSec)).toEqual([0, 90, 180, 200, 270])
  })
})

describe('resolveHistoryCars', () => {
  const cars = [...Array(10).keys()].map((i) => ({ carIdx: i, classId: i < 8 ? 1 : 2, classPosition: i < 8 ? i + 1 : i - 7 }))
  const request = { carIdxs: null, favoriteCarIdx: null, battle: null, classId: null }

  it('takes the picked cars that exist, at most six', () => {
    expect(resolveHistoryCars({ ...request, carIdxs: [3, 42, 1] }, cars, [1, 2])).toEqual([3, 1])
  })

  it('puts the favorite first, with its class neighbors', () => {
    expect(resolveHistoryCars({ ...request, favoriteCarIdx: 4 }, cars, [1, 2])).toEqual([4, 2, 3, 5, 6])
    expect(resolveHistoryCars({ ...request, favoriteCarIdx: 0 }, cars, [1, 2])).toEqual([0, 1, 2, 3, 4])
    expect(resolveHistoryCars({ ...request, favoriteCarIdx: 7 }, cars, [1, 2])).toEqual([7, 3, 4, 5, 6])
  })

  it('falls back to the battle pair, then to the top five of the main class', () => {
    expect(resolveHistoryCars({ ...request, battle: [5, 6] }, cars, [1, 2])).toEqual([5, 6])
    expect(resolveHistoryCars(request, cars, [1, 2])).toEqual([0, 1, 2, 3, 4])
    expect(resolveHistoryCars({ ...request, classId: 2 }, cars, [1, 2])).toEqual([8, 9])
  })
})
