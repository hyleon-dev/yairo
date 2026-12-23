import type { DirectorFrame, DirectorSettings } from '../../shared/director'
import { SessionWatch } from '../../shared/sessionWatch'

export function defaultGroupName(settings: DirectorSettings['camera'], sim: string): string {
  return sim === 'lmu' ? settings.defaultGroupLmu : sim === 'iracing' ? settings.defaultGroupIracing : ''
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
    const name = groupName.trim().toLowerCase()
    if (!name) return null
    const group = camera.groups.find((entry) => entry.name.toLowerCase() === name)
    return group && group.id !== camera.groupId ? { carIdx: camera.carIdx, groupId: group.id } : null
  }
}
