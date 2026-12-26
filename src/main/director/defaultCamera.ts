import type { DirectorCamera, DirectorCameraGroup, DirectorFrame, DirectorSettings } from '../../shared/director'
import { SessionWatch } from '../../shared/sessionWatch'

export function defaultGroupName(settings: DirectorSettings['camera'], sim: string): string {
  return sim === 'lmu' ? settings.defaultGroupLmu : sim === 'iracing' ? settings.defaultGroupIracing : ''
}

function groupByName(camera: DirectorCamera, groupName: string): DirectorCameraGroup | undefined {
  const name = groupName.trim().toLowerCase()
  return camera.groups.find((group) => group.name.toLowerCase() === name)
}

// null = keep the current group. An unlisted one (e.g. scenic) becomes the default, else the last listed one.
export function commandGroupId(camera: DirectorCamera | null, groupId: number | null, defaultName: string): number | null {
  if (!camera || camera.groups.length === 0) return groupId
  const wanted = groupId ?? camera.groupId
  if (camera.groups.some((group) => group.id === wanted)) return groupId
  return groupByName(camera, defaultName)?.id ?? (camera.lastGroupId >= 0 ? camera.lastGroupId : null)
}

// Switches to the default camera group once per session. After that the user's choice counts.
export class DefaultCameraGroup {
  private watch = new SessionWatch()
  private pending = false

  reset(): void {
    this.watch.reset()
    this.pending = false
  }

  // Camera command for this frame, or null.
  handleFrame(frame: DirectorFrame, groupName: string): { carIdx: number; groupId: number } | null {
    if (this.watch.changed(frame.session.sessionKey, frame.session.timeSec, frame.isReplay)) this.pending = true
    const camera = frame.camera
    // Waits until camera data is there. While driving the sim allows no camera change.
    if (!this.pending || !camera || camera.carIdx < 0 || camera.groups.length === 0 || frame.isDriving) return null
    this.pending = false
    const group = groupByName(camera, groupName)
    return group && group.id !== camera.groupId ? { carIdx: camera.carIdx, groupId: group.id } : null
  }
}
