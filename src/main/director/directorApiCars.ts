import { closestPair, findBattles, type ClosestPair } from '../../shared/battleFinder'
import { isRecord } from '../../shared/utils'
import { ApiError, invalid } from '../api'
import type { DirectorApiHost } from './directorApi'

export function parseIndex(value: string | undefined, what: string): number {
  if (value === undefined || !/^\d+$/.test(value)) throw new ApiError(400, `invalid ${what}`)
  return Number(value)
}

function carByIdx(host: DirectorApiHost, carIdx: number): number {
  if (!host.frame()?.cars.some((car) => car.carIdx === carIdx)) throw new ApiError(404, `no car with carIdx ${carIdx}`)
  return carIdx
}

// Car number as shown on the car, e.g. "7" or "007".
function carByNumber(host: DirectorApiHost, value: string): number {
  const car = host.frame()?.cars.find((entry) => entry.carNumber === value)
  if (!car) throw new ApiError(404, `no car with number ${value}`)
  return car.carIdx
}

// A plain number is refused, it could mean the car number or the carIdx.
export function parseCar(host: DirectorApiHost, value: unknown, name: string): number {
  if (typeof value === 'string') return carByNumber(host, value)
  if (isRecord(value) && typeof value.carIdx === 'number') return carByIdx(host, value.carIdx)
  throw invalid(name, 'a car number as text, e.g. "7", or {"carIdx": 3}')
}

// The carIdx only if the number is missing or used twice.
export function showCar(host: DirectorApiHost, carIdx: number): unknown {
  const cars = host.frame()?.cars ?? []
  const number = cars.find((car) => car.carIdx === carIdx)?.carNumber
  const unique = number !== undefined && cars.filter((car) => car.carNumber === number).length === 1
  return unique ? number : { carIdx }
}

export function closestBattle(host: DirectorApiHost): ClosestPair {
  const pair = closestPair(findBattles(host.frame(), host.settings().battleFinder), host.state().towerClassId)
  if (!pair) throw new ApiError(404, 'no close battle')
  return pair
}
