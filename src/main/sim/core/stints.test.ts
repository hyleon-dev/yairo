import { describe, expect, it } from 'vitest'
import { StintTracker, type StintContext, type StintSample } from './stints'

function context(timeSec: number, extra: Partial<StintContext> = {}): StintContext {
  return { timeSec, racing: true, finished: false, classPosition: () => 3, stallSec: () => 25, ...extra }
}

function sample(extra: Partial<StintSample> = {}): StintSample {
  return { carIdx: 1, driverId: 100, driverName: 'Mueller', lapsCompleted: 0, lastLapTime: 0, inPits: false, ...extra }
}

// Race start seen live, then laps of 100 s.
function started(): StintTracker {
  const tracker = new StintTracker()
  tracker.update(context(0, { racing: false }), [sample()])
  tracker.update(context(1), [sample()])
  return tracker
}

function lap(tracker: StintTracker, timeSec: number, laps: number, lapTime = 100, extra: Partial<StintSample> = {}) {
  tracker.update(context(timeSec), [sample({ lapsCompleted: laps, lastLapTime: lapTime, ...extra })])
}

describe('StintTracker', () => {
  it('starts the first stint at the green flag and ends it at the pit entry', () => {
    const tracker = started()
    lap(tracker, 101, 1, 110)
    lap(tracker, 201, 2, 100)
    lap(tracker, 301, 3, 102)
    tracker.update(context(350), [sample({ lapsCompleted: 3, inPits: true })])
    const [stint] = tracker.get(1).stints
    expect(stint).toMatchObject({
      startLap: 0,
      endLap: 3,
      startTimeSec: 1,
      endTimeSec: 350,
      laps: 3,
      startClassPosition: 3,
      endClassPosition: 3,
      bestLapSec: 100,
      incomplete: false
    })
    // Without the start lap.
    expect(stint.avgLapSec).toBe(101)
  })

  it('starts the next stint at the pit exit and keeps the stop times', () => {
    const tracker = started()
    lap(tracker, 101, 1)
    tracker.update(context(150), [sample({ lapsCompleted: 1, inPits: true })])
    tracker.update(context(160), [sample({ lapsCompleted: 2, inPits: true })])
    tracker.update(context(200), [sample({ lapsCompleted: 2 })])
    const { stints } = tracker.get(1)
    expect(stints).toHaveLength(2)
    expect(stints[0]).toMatchObject({ pitLaneSec: 50, stallSec: 25 })
    expect(stints[1]).toMatchObject({ startLap: 2, startTimeSec: 200, endTimeSec: null })
    expect(tracker.summary(1, 260)).toEqual({ stintSec: 60, stintCount: 2, driverChanges: 0 })
  })

  it('gives the next stint the new driver after a change in the pits', () => {
    const tracker = started()
    tracker.update(context(150), [sample({ inPits: true })])
    tracker.update(context(170), [sample({ inPits: true, driverId: 200, driverName: 'Schmidt' })])
    tracker.update(context(200), [sample({ driverId: 200, driverName: 'Schmidt' })])
    const { stints, drivers } = tracker.get(1)
    expect(stints.map((stint) => stint.driverName)).toEqual(['Mueller', 'Schmidt'])
    expect(drivers).toEqual([
      { driverId: 100, driverName: 'Mueller', driveSec: 149 },
      { driverId: 200, driverName: 'Schmidt', driveSec: 0 }
    ])
    expect(tracker.summary(1, 200).driverChanges).toBe(1)
  })

  it('moves a driver change that comes late after the pit exit to the new stint', () => {
    const tracker = started()
    tracker.update(context(150), [sample({ inPits: true })])
    tracker.update(context(200), [sample()])
    tracker.update(context(230), [sample({ driverId: 200, driverName: 'Schmidt' })])
    const { stints } = tracker.get(1)
    expect(stints).toHaveLength(2)
    expect(stints[1]).toMatchObject({ driverId: 200, driverName: 'Schmidt', startTimeSec: 200 })
  })

  it('splits the stint on a driver change without a seen pit visit', () => {
    const tracker = started()
    tracker.update(context(500), [sample({ driverId: 200, driverName: 'Schmidt' })])
    const { stints } = tracker.get(1)
    expect(stints.map((stint) => [stint.driverName, stint.startTimeSec, stint.endTimeSec])).toEqual([
      ['Mueller', 1, 500],
      ['Schmidt', 500, null]
    ])
  })

  it('marks the first stint as incomplete when the director starts during the race', () => {
    const tracker = new StintTracker()
    tracker.update(context(5000), [sample({ lapsCompleted: 40 })])
    expect(tracker.get(1).stints[0]).toMatchObject({ startLap: 40, incomplete: true, startClassPosition: null })
  })

  it('starts a car in the pits at its pit exit', () => {
    const tracker = new StintTracker()
    tracker.update(context(0, { racing: false }), [sample({ inPits: true })])
    tracker.update(context(1), [sample({ inPits: true })])
    expect(tracker.get(1).stints).toHaveLength(0)
    tracker.update(context(30), [sample()])
    expect(tracker.get(1).stints[0]).toMatchObject({ startTimeSec: 30, incomplete: false })
  })

  it('ends the running stints when the session is over', () => {
    const tracker = started()
    lap(tracker, 101, 1)
    tracker.update(context(300, { finished: true }), [sample({ lapsCompleted: 2 })])
    expect(tracker.get(1).stints[0]).toMatchObject({ endTimeSec: 300 })
    expect(tracker.summary(1, 400).stintSec).toBeNull()
  })

  it('changes the version only when the stints change', () => {
    const tracker = started()
    const before = tracker.version(1)
    tracker.update(context(50), [sample()])
    expect(tracker.version(1)).toBe(before)
    lap(tracker, 101, 1)
    expect(tracker.version(1)).toBeGreaterThan(before)
  })

  it('restores stints and keeps counting the running one', () => {
    const tracker = started()
    lap(tracker, 101, 1, 110)
    lap(tracker, 201, 2, 100)
    lap(tracker, 301, 3, 102)
    const restored = new StintTracker()
    restored.importState(JSON.parse(JSON.stringify(tracker.exportState())), () => true)
    restored.update(context(400), [sample({ lapsCompleted: 4, lastLapTime: 98 })])
    expect(restored.get(1).stints[0]).toMatchObject({ laps: 4, bestLapSec: 98 })
    expect(restored.get(1).stints[0].avgLapSec).toBeCloseTo(100)
    const other = new StintTracker()
    other.importState(tracker.exportState(), () => false)
    expect(other.get(1).stints).toHaveLength(0)
  })
})
