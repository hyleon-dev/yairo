import { CAMERA_RETURN_MIN_SEC } from '../../shared/director'

export interface CameraReturnInput {
  cameraCarIdx: number | null
  favoriteCarIdx: number | null
  // Setting, 0 = off.
  returnSec: number
  // Hold, replay, driving.
  blocked: boolean
  nowMs: number
}

// Timer that brings the camera back to the favorite after it showed other cars for a while.
// It starts when the camera leaves the favorite and keeps running while the camera moves between other cars.
export class CameraReturn {
  private leftAtMs: number | null = null

  // returnAtMs: when the camera goes back, null = no return pending. fire: go back now.
  update(input: CameraReturnInput): { returnAtMs: number | null; fire: boolean } {
    const { cameraCarIdx, favoriteCarIdx, returnSec, blocked, nowMs } = input
    const away = favoriteCarIdx !== null && cameraCarIdx !== null && cameraCarIdx !== favoriteCarIdx
    if (returnSec <= 0 || blocked || !away) {
      this.leftAtMs = null
      return { returnAtMs: null, fire: false }
    }
    this.leftAtMs ??= nowMs
    const returnAtMs = this.leftAtMs + Math.max(CAMERA_RETURN_MIN_SEC, returnSec) * 1000
    if (nowMs < returnAtMs) return { returnAtMs, fire: false }
    // Starts again, so a camera command that did not work is sent again later.
    this.leftAtMs = null
    return { returnAtMs: null, fire: true }
  }

  reset(): void {
    this.leftAtMs = null
  }
}
