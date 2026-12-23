import { describe, expect, it } from 'vitest'
import { availableCameraTargets, resolveCameraTarget } from './cameraTargets'
import type { DirectorFrame } from './director'

const frame = (sim: string) =>
  ({ sim, cars: [{ carIdx: 4, position: 2 }, { carIdx: 9, position: 1 }] }) as unknown as DirectorFrame

describe('camera targets', () => {
  it('uses the own cameras of iRacing', () => {
    expect(availableCameraTargets('iracing')).toEqual(['incident', 'leader', 'exciting'])
    expect(resolveCameraTarget(frame('iracing'), 'incident')).toEqual({ kind: 'sim' })
  })

  it('points the camera at the leader in LMU, other targets are not available', () => {
    expect(availableCameraTargets('lmu')).toEqual(['leader'])
    expect(resolveCameraTarget(frame('lmu'), 'leader')).toEqual({ kind: 'car', carIdx: 9 })
    expect(resolveCameraTarget(frame('lmu'), 'incident')).toBeNull()
    expect(resolveCameraTarget(null, 'leader')).toBeNull()
  })
})
