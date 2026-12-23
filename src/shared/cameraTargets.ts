import type { DirectorFrame } from './director'
import { CAMERA_TARGETS, SIM_FEATURES, type CameraTarget, type SimulatorId } from './types'

export type CameraTargetAction = { kind: 'sim' } | { kind: 'car'; carIdx: number }

function features(sim: string) {
  return SIM_FEATURES[sim as SimulatorId] ?? null
}

// "leader" also works without the sim's own camera: camera to the overall P1.
export function availableCameraTargets(sim: string): CameraTarget[] {
  const own = features(sim)?.cameraTargets ?? []
  return CAMERA_TARGETS.filter((target) => own.includes(target) || target === 'leader')
}

// null = not available in this sim or no leader yet.
export function resolveCameraTarget(frame: DirectorFrame | null, target: CameraTarget): CameraTargetAction | null {
  if (!frame) return null
  if (features(frame.sim)?.cameraTargets.includes(target)) return { kind: 'sim' }
  if (target !== 'leader') return null
  const leader = frame.cars.find((car) => car.position === 1)
  return leader ? { kind: 'car', carIdx: leader.carIdx } : null
}

export function isCameraTarget(value: unknown): value is CameraTarget {
  return CAMERA_TARGETS.includes(value as CameraTarget)
}
