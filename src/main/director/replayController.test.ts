import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { SimReplayCommand } from '../sim/snapshot'
import { REPLAY_SETTLE_MS, ReplayController, type ReplayStatus, type ReplayTarget } from './replayController'

const options = { preRollSec: 6, durationSec: 12, slowMotion: false }
const camera = { carIdx: 3, groupId: 9, groups: [], unlistedGroupName: null, lastGroupId: 9 }

function target(eventId: number, timeSec: number, carIdx: number | null = eventId): ReplayTarget {
  return { eventId, sessionNum: 2, timeSec, carIdx }
}

const last = <T>(list: T[]): T | undefined => list[list.length - 1]

function setup() {
  const sent: SimReplayCommand[] = []
  const cameras: [number, number | null][] = []
  const statuses: (ReplayStatus | null)[] = []
  const controller = new ReplayController(
    {
      send: (command) => sent.push(command),
      focusCamera: (carIdx, groupId) => cameras.push([carIdx, groupId]),
      changed: (status) => statuses.push(status)
    },
    () => Date.now()
  )
  return { controller, sent, cameras, statuses }
}

describe('ReplayController', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())

  it('seeks before the event, sets speed and camera after the seek and goes live after the duration', () => {
    const { controller, sent, cameras, statuses } = setup()
    controller.play([target(7, 100)], options, camera)
    // A speed command right after the seek would cancel it.
    expect(sent).toEqual([{ action: 'seek', sessionNum: 2, timeSec: 94 }])
    expect(cameras).toEqual([])
    vi.advanceTimersByTime(REPLAY_SETTLE_MS)
    expect(sent[1]).toEqual({ action: 'speed', speed: 1, slowMotion: false })
    expect(cameras).toEqual([[7, null]])
    expect(last(statuses)).toMatchObject({ eventId: 7, queue: [] })

    vi.advanceTimersByTime(12_000)
    expect(last(sent)).toEqual({ action: 'live' })
    expect(last(statuses)).toBeNull()
    vi.advanceTimersByTime(REPLAY_SETTLE_MS)
    expect(last(cameras)).toEqual([3, 9])
  })

  it('takes twice as long in slow motion', () => {
    const { controller, sent } = setup()
    controller.play([target(1, 50)], { ...options, slowMotion: true }, camera)
    vi.advanceTimersByTime(REPLAY_SETTLE_MS)
    expect(sent[1]).toEqual({ action: 'speed', speed: 1, slowMotion: true })
    vi.advanceTimersByTime(23_000 - REPLAY_SETTLE_MS)
    expect(controller.active).toBe(true)
    vi.advanceTimersByTime(1_000)
    expect(controller.active).toBe(false)
  })

  it('plays highlights one after the other, then live once', () => {
    const { controller, sent, statuses } = setup()
    controller.play([target(1, 100), target(2, 300)], options, camera)
    expect(last(statuses)).toMatchObject({ eventId: 1, queue: [2] })
    vi.advanceTimersByTime(12_000)
    expect(last(statuses)).toMatchObject({ eventId: 2, queue: [] })
    expect(sent.filter((command) => command.action === 'seek')).toEqual([
      { action: 'seek', sessionNum: 2, timeSec: 94 },
      { action: 'seek', sessionNum: 2, timeSec: 294 }
    ])
    vi.advanceTimersByTime(12_000)
    expect(sent.filter((command) => command.action === 'live')).toHaveLength(1)
  })

  it('goes live at once on stop and restores the camera from before the first replay', () => {
    const { controller, sent, cameras } = setup()
    controller.play([target(1, 100)], options, camera)
    controller.play([target(2, 200)], options, { ...camera, carIdx: 1 })
    controller.stop()
    expect(last(sent)).toEqual({ action: 'live' })
    vi.advanceTimersByTime(60_000)
    expect(last(cameras)).toEqual([3, 9])
    expect(sent.filter((command) => command.action === 'live')).toHaveLength(1)
  })

  it('cleans up without commands when the sim goes live by itself', () => {
    const { controller, sent, statuses } = setup()
    controller.play([target(1, 100)], options, camera)
    // Not live yet: the sim did not report the replay after the seek.
    controller.handleFrame(false)
    expect(controller.active).toBe(true)
    controller.handleFrame(true)
    const before = sent.length
    controller.handleFrame(false)
    expect(controller.active).toBe(false)
    expect(sent).toHaveLength(before)
    expect(last(statuses)).toBeNull()
  })

  it('never seeks before the session start', () => {
    const { controller, sent } = setup()
    controller.play([target(1, 2)], options, null)
    expect(sent[0]).toEqual({ action: 'seek', sessionNum: 2, timeSec: 0 })
  })
})
