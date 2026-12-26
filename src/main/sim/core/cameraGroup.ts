import type { DirectorCamera } from '../../../shared/director'
import type { SimCamera } from '../snapshot'

// Remembers the last listed camera group while the sim shows another one, e.g. iRacing's scenic camera.
export class CameraGroupMemory {
  // By name, the IDs differ per track.
  private lastName: string | null = null

  update(camera: SimCamera): DirectorCamera {
    const current = camera.groups.find((group) => group.id === camera.groupId)
    if (current) this.lastName = current.name
    return {
      ...camera,
      unlistedGroupName: camera.unlistedGroupName ?? null,
      lastGroupId: camera.groups.find((group) => group.name === this.lastName)?.id ?? -1
    }
  }
}
