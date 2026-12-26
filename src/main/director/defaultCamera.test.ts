import { describe, expect, it } from 'vitest'
import type { DirectorCamera, DirectorFrame } from '../../shared/director'
import { commandGroupId, DefaultCameraGroup } from './defaultCamera'

const groups = [
  { id: 1, name: 'Nose' },
  { id: 2, name: 'TV1' }
]

const frame = (sessionKey: string, timeSec: number, patch: Partial<DirectorFrame> = {}) =>
  ({
    session: { sessionKey, timeSec },
    isReplay: false,
    isDriving: false,
    camera: { carIdx: 5, groupId: 1, groups },
    ...patch
  }) as unknown as DirectorFrame

describe('commandGroupId', () => {
  const camera = (groupId: number, lastGroupId = -1): DirectorCamera => ({
    carIdx: 5,
    groupId,
    groups,
    unlistedGroupName: null,
    lastGroupId
  })

  it('keeps the current group or takes the wanted one if it is listed', () => {
    expect(commandGroupId(camera(1), null, 'TV1')).toBeNull()
    expect(commandGroupId(camera(10), 1, 'TV1')).toBe(1)
  })

  it('replaces an unlisted group by the default camera', () => {
    expect(commandGroupId(camera(10, 1), null, 'tv1')).toBe(2)
    expect(commandGroupId(camera(1), 10, 'tv1')).toBe(2)
  })

  it('falls back to the last listed group without a usable default', () => {
    expect(commandGroupId(camera(10, 1), null, '')).toBe(1)
    expect(commandGroupId(camera(10, 1), null, 'Blimp')).toBe(1)
    expect(commandGroupId(camera(10), null, '')).toBeNull()
  })

  it('changes nothing without camera data', () => {
    expect(commandGroupId(null, null, 'TV1')).toBeNull()
    expect(commandGroupId({ ...camera(10), groups: [] }, 3, 'TV1')).toBe(3)
  })
})

describe('DefaultCameraGroup', () => {
  it('switches once per session, by name without case', () => {
    const camera = new DefaultCameraGroup()
    expect(camera.handleFrame(frame('a', 1), 'tv1')).toEqual({ carIdx: 5, groupId: 2 })
    expect(camera.handleFrame(frame('a', 2), 'tv1')).toBeNull()
    expect(camera.handleFrame(frame('b', 0), 'tv1')).toEqual({ carIdx: 5, groupId: 2 })
  })

  it('waits for camera data and does nothing while driving', () => {
    const camera = new DefaultCameraGroup()
    expect(camera.handleFrame(frame('a', 1, { camera: null }), 'TV1')).toBeNull()
    expect(camera.handleFrame(frame('a', 2, { isDriving: true }), 'TV1')).toBeNull()
    expect(camera.handleFrame(frame('a', 3), 'TV1')).toEqual({ carIdx: 5, groupId: 2 })
  })

  it('does nothing without a name, with an unknown name or if the group is active', () => {
    expect(new DefaultCameraGroup().handleFrame(frame('a', 1), '')).toBeNull()
    expect(new DefaultCameraGroup().handleFrame(frame('a', 1), 'Blimp')).toBeNull()
    expect(new DefaultCameraGroup().handleFrame(frame('a', 1), 'Nose')).toBeNull()
  })
})
