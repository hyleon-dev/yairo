import { describe, expect, it } from 'vitest'
import type { DirectorFrame } from '../../shared/director'
import { DefaultCameraGroup } from './defaultCamera'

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
