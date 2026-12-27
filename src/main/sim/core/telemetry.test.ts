import { describe, expect, it } from 'vitest'
import type { SimSnapshot } from '../snapshot'
import { buildTelemetry } from './telemetry'

const TRACK_M = 6000
const FRAME_SEC = 1 / 60
// 0.5 m per frame is 108 km/h.
const FRAME_PCT = 0.5 / TRACK_M

let nextCarIdx = 0

// Shows the speed of a watched car. Every call starts with a new car, so nothing is left from the last test.
function watch() {
  const carIdx = nextCarIdx++
  return (lapDistPct: number, sessionTimeSec: number, positionTimeSec?: number): number =>
    buildTelemetry({
      session: { sessionKey: 'race', sessionTimeSec, trackLengthM: TRACK_M },
      player: null,
      focusCarIdx: carIdx,
      positionTimeSec,
      cars: [{ carIdx, lapDistPct }]
    } as unknown as SimSnapshot).speedKph
}

describe('speed of a watched car', () => {
  it('stays steady when the session time of a replay stumbles', () => {
    const speed = watch()
    // Steps as iRacing sends them in a replay file, in ms.
    const steps = [16.7, 16.7, 23.3, 16.7, 16.7, 13.3, 16.7, 13.3, 16.7, 23.3]
    let sessionTime = 100
    speed(0.2, sessionTime, 5000 * FRAME_SEC)
    steps.forEach((step, i) => {
      sessionTime += step / 1000
      expect(speed(0.2 + (i + 1) * FRAME_PCT, sessionTime, (5001 + i) * FRAME_SEC)).toBeCloseTo(108, 3)
    })
  })

  it('uses the session time without a clock for the positions', () => {
    const speed = watch()
    expect(speed(0.2, 100)).toBe(0)
    expect(speed(0.2 + FRAME_PCT, 100 + FRAME_SEC)).toBeCloseTo(108, 3)
  })

  it('keeps the speed in a paused or slow replay', () => {
    const speed = watch()
    speed(0.2, 100)
    speed(0.2 + FRAME_PCT, 100 + FRAME_SEC)
    expect(speed(0.2 + FRAME_PCT, 100 + FRAME_SEC)).toBeCloseTo(108, 3)
    expect(speed(0.2 + 2 * FRAME_PCT, 100 + 2 * FRAME_SEC)).toBeCloseTo(108, 3)
  })

  it('counts over the start/finish line, also backwards in a rewind', () => {
    const speed = watch()
    speed(1 - FRAME_PCT / 2, 100)
    expect(speed(FRAME_PCT / 2, 100 + FRAME_SEC)).toBeCloseTo(108, 3)
    expect(speed(1 - FRAME_PCT / 2, 100)).toBeCloseTo(108, 3)
  })

  it('is 0 for a parked car and after a seek', () => {
    const speed = watch()
    speed(0.2, 100)
    speed(0.2 + FRAME_PCT, 100 + FRAME_SEC)
    expect(speed(0.2 + FRAME_PCT, 100 + 2 * FRAME_SEC)).toBe(0)
    expect(speed(0.7, 400)).toBe(0)
  })
})
