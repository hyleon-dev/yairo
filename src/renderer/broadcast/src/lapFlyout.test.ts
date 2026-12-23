import { describe, expect, it } from 'vitest'
import { LAP_TIME_WAIT_MS, watchLap, type LapWatch, type LapWatchCar } from './lapFlyout'

const car = (lapsCompleted: number, lastLapTime: number, status: LapWatchCar['status'] = 'running'): LapWatchCar => ({
  lapsCompleted,
  lastLapTime,
  status
})

// Feeds the cars one after another, returns what each step shows.
function run(steps: [LapWatchCar, number][]): (number | null)[] {
  let watch: LapWatch | null = null
  return steps.map(([entry, nowMs]) => {
    const result = watchLap(watch, entry, nowMs)
    watch = result.watch
    return result.show
  })
}

describe('watchLap', () => {
  it('shows nothing for a row seen first', () => {
    expect(run([[car(5, 90.1), 0]])).toEqual([null])
  })

  it('shows the lap time when the lap count goes up', () => {
    expect(run([[car(5, 90.1), 0], [car(6, 89.7), 1000]])).toEqual([null, 89.7])
  })

  it('waits for a lap time that comes after the line', () => {
    expect(run([[car(5, 90.1), 0], [car(6, 90.1), 1000], [car(6, 89.7), 1500]])).toEqual([null, null, 89.7])
  })

  it('shows a lap time that came before the line', () => {
    expect(run([[car(5, 90.1), 0], [car(5, 89.7), 900], [car(6, 89.7), 1000]])).toEqual([null, null, 89.7])
  })

  it('gives up when the lap time does not come in time', () => {
    expect(run([[car(5, 90.1), 0], [car(6, 90.1), 1000], [car(6, 89.7), 1000 + LAP_TIME_WAIT_MS + 1]])).toEqual([
      null,
      null,
      null
    ])
  })

  it('shows nothing in the pits and does not show that time later', () => {
    expect(run([[car(5, 90.1), 0], [car(6, 120.4, 'pit'), 1000], [car(6, 120.4), 2000]])).toEqual([null, null, null])
  })

  it('shows the first lap after the start', () => {
    expect(run([[car(0, -1), 0], [car(1, 104.2), 1000]])).toEqual([null, 104.2])
  })
})
