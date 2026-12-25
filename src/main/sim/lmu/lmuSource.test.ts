import { describe, expect, it } from 'vitest'
import type { LmuFrame, LmuVehicleScoring } from './lmuParse'
import { buildSnapshot, type LmuRestData } from './lmuSource'

const vehicle = (id: number, vehicleClass: string, lapDist: number): LmuVehicleScoring =>
  ({ id, driverName: 'Driver', vehFilename: `veh${id}`, vehicleClass, lapDist, totalLaps: 2, qualification: -1 }) as LmuVehicleScoring

const rest = {
  focusCarId: -1,
  cameraGroupId: -1,
  vehicles: { nationality: () => null, carModel: (file: string) => (file === 'veh1' ? 'Ford Mustang LMGT3' : undefined) },
  standings: { carNumber: () => '1', teamName: () => undefined },
  pitMenu: { veTargetPct: null, pitStopTimeSec: null },
  gameState: { isReplay: true, windMps: null }
} as LmuRestData

const build = (vehicles: LmuVehicleScoring[], telemetry: unknown[] = []) =>
  buildSnapshot(
    { scoring: { currentET: 10, lapDist: 5000, sectorFlags: [11, 11, 11] }, vehicles, telemetry, playerHasVehicle: false } as unknown as LmuFrame,
    rest,
    false
  ).cars

describe('buildSnapshot cars', () => {
  it('knows class and model without telemetry, like in a replay file', () => {
    const cars = build([vehicle(1, 'GT3', 100), vehicle(2, 'Hyper', 100), vehicle(3, 'LMP2', 100)])
    expect(cars.map((car) => [car.carIdx, car.classId, car.className])).toEqual([
      [2, 0, 'Hypercar'],
      [3, 3, 'LMP2'],
      [1, 6, 'GT3']
    ])
    expect(cars[2].carName).toBe('Ford Mustang LMGT3')
  })

  it('ignores telemetry of the last session', () => {
    const stale = { id: 1, elapsedTime: 1064, localVel: { x: 0, y: 0, z: 0 }, pos: { x: 1, y: 0, z: 1 }, wheels: [], vehicleClass: 0 }
    const [car] = build([vehicle(1, 'LMP2_ELMS', 100)], [stale])
    expect(car.classId).toBe(2)
  })

  it('keeps the progress growing when the car is past the line before the lap counts', () => {
    const telemetry = { id: 1, elapsedTime: 10.1, localVel: { x: 0, y: 0, z: -80 }, pos: { x: 1, y: 0, z: 1 }, wheels: [], vehicleClass: 6 }
    const [car] = build([vehicle(1, 'GT3', 4996)], [telemetry])
    expect(car.lapsCompleted).toBe(2)
    expect(car.lapDistPct).toBeCloseTo(0.0008)
    expect(car.raceProgress).toBeCloseTo(3.0008)
  })
})
