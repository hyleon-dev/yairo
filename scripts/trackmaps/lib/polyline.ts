import { samplePath, TRACK_ANCHOR_STEP } from './geometry'
import type { Point } from './types'

// Pixels along the path between two points of evenPoints().
export const STEP = 2
const POINT_TOLERANCE = 0.3

export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)
export const middle = (a: Point, b: Point): Point => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 })

export function evenPoints(path: string): Point[] {
  const { points, lengths, total } = samplePath(path, TRACK_ANCHOR_STEP)
  const result: Point[] = []
  let index = 0
  for (let length = 0; length < total; length += STEP) {
    while (index + 1 < lengths.length && lengths[index + 1] <= length) index++
    result.push(points[index])
  }
  return result
}

// Douglas-Peucker
export function simplify(points: Point[]): Point[] {
  const [first, last] = [points[0], points[points.length - 1]]
  const length = distance(first, last)
  let farthest = 0
  let maxError = 0
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i]
    const cross = Math.abs((last.x - first.x) * (first.y - p.y) - (first.x - p.x) * (last.y - first.y))
    const error = length > 0 ? cross / length : distance(first, p)
    if (error > maxError) [farthest, maxError] = [i, error]
  }
  if (maxError <= POINT_TOLERANCE) return [first, last]
  return [...simplify(points.slice(0, farthest + 1)).slice(0, -1), ...simplify(points.slice(farthest))]
}

export const toPath = (points: Point[]): string =>
  `M${points.map((p) => `${Number(p.x.toFixed(1))},${Number(p.y.toFixed(1))}`).join('L')}Z`
