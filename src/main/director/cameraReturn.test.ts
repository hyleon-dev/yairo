import { describe, expect, it } from 'vitest'
import { CameraReturn, type CameraReturnInput } from './cameraReturn'

const base: CameraReturnInput = { cameraCarIdx: 5, favoriteCarIdx: 1, returnSec: 10, blocked: false, nowMs: 0 }

describe('CameraReturn', () => {
  it('goes back to the favorite after the set time on other cars', () => {
    const timer = new CameraReturn()
    expect(timer.update(base)).toEqual({ returnAtMs: 10000, fire: false })
    // Another car does not start the timer again.
    expect(timer.update({ ...base, cameraCarIdx: 6, nowMs: 5000 })).toEqual({ returnAtMs: 10000, fire: false })
    expect(timer.update({ ...base, nowMs: 10000 })).toEqual({ returnAtMs: null, fire: true })
  })

  it('stops when the camera comes back to the favorite by itself', () => {
    const timer = new CameraReturn()
    timer.update(base)
    expect(timer.update({ ...base, cameraCarIdx: 1, nowMs: 4000 })).toEqual({ returnAtMs: null, fire: false })
    expect(timer.update({ ...base, nowMs: 6000 })).toEqual({ returnAtMs: 16000, fire: false })
  })

  it('does nothing while blocked, turned off or without favorite', () => {
    const timer = new CameraReturn()
    timer.update(base)
    expect(timer.update({ ...base, blocked: true, nowMs: 20000 }).fire).toBe(false)
    expect(timer.update({ ...base, returnSec: 0, nowMs: 30000 })).toEqual({ returnAtMs: null, fire: false })
    expect(timer.update({ ...base, favoriteCarIdx: null, nowMs: 40000 })).toEqual({ returnAtMs: null, fire: false })
  })

  it('raises short times to the minimum', () => {
    expect(new CameraReturn().update({ ...base, returnSec: 2 }).returnAtMs).toBe(5000)
  })
})
