import { describe, expect, it } from 'vitest'
import { CameraGroupMemory } from './cameraGroup'

const groups = [
  { id: 11, name: 'TV1' },
  { id: 20, name: 'Chase' }
]

describe('CameraGroupMemory', () => {
  it('keeps the last listed group while an unlisted one is active', () => {
    const memory = new CameraGroupMemory()
    expect(memory.update({ carIdx: 1, groupId: 20, groups }).lastGroupId).toBe(20)
    expect(memory.update({ carIdx: 1, groupId: 10, groups, unlistedGroupName: 'Scenic' })).toEqual({
      carIdx: 1,
      groupId: 10,
      groups,
      unlistedGroupName: 'Scenic',
      lastGroupId: 20
    })
  })

  it('finds the group by name if the IDs change', () => {
    const memory = new CameraGroupMemory()
    memory.update({ carIdx: 1, groupId: 20, groups })
    expect(memory.update({ carIdx: 1, groupId: 17, groups: [{ id: 12, name: 'Chase' }] }).lastGroupId).toBe(12)
  })

  it('is -1 without a known group', () => {
    expect(new CameraGroupMemory().update({ carIdx: 1, groupId: 10, groups })).toMatchObject({
      lastGroupId: -1,
      unlistedGroupName: null
    })
  })
})
