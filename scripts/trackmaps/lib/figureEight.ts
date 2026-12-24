import { PointGrid, samplePath, splitSubpaths } from './geometry'
import { distance, evenPoints, middle, simplify, STEP, toPath } from './polyline'
import { firstLoop } from './svg'
import type { Point } from './types'

// Pixels along the path.
const ARM = 60
const SEARCH_STEP = 10
const MAX_WIDTH = 50
const MIN_LOOP_SHARE = 0.25
const MIN_HOLE_POINTS = 50

// Figure-8 tracks are drawn as an outer edge with two holes. At the crossing the outer edge
// turns away instead of going straight on, so one of the two loops runs the wrong way.
// Gives the middle of the track with that loop turned around, or null for other tracks.
export function figureEightLap(outline: string): string | null {
  const holes = splitSubpaths(samplePath(outline)).slice(1).filter((hole) => hole.length > MIN_HOLE_POINTS)
  if (holes.length !== 2) return null

  const points = evenPoints(firstLoop(outline))
  const count = points.length
  const at = (index: number): Point => points[((index % count) + count) % count]

  const stride = SEARCH_STEP / STEP
  let [first, second] = [0, 0]
  let closest = MAX_WIDTH
  for (let i = 0; i < count; i += stride) {
    for (let j = i + Math.ceil(count * MIN_LOOP_SHARE); j < Math.min(count, i + count * (1 - MIN_LOOP_SHARE)); j += stride) {
      const gap = distance(points[i], points[j])
      if (gap < closest) [first, second, closest] = [i, j, gap]
    }
  }
  if (closest === MAX_WIDTH) return null

  const arm = ARM / STEP
  const center = middle(points[first], points[second])
  const angle = (a: Point, b: Point): number => {
    const [ax, ay, bx, by] = [a.x - center.x, a.y - center.y, b.x - center.x, b.y - center.y]
    return (Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) * 180) / Math.PI
  }
  const [firstIn, firstOut, secondIn, secondOut] = [first - arm, first + arm, second - arm, second + arm].map(at)
  const straight = angle(firstIn, secondIn) > 155 && angle(firstOut, secondOut) > 155
  const turn = angle(firstIn, firstOut)
  if (!straight || turn < 40 || turn > 140) return null

  // Leave out the corners at the crossing, so both lines go straight through it.
  const inner = holes.flat()
  const grid = new PointGrid(inner)
  const toMiddle = (point: Point): Point => middle(point, inner[grid.nearest(point).index])
  const loop = points.slice(first + arm, second - arm + 1).map(toMiddle)
  const restLength = count - (second - first) - 2 * arm + 1
  const rest = Array.from({ length: restLength }, (_, i) => toMiddle(at(second + arm + i)))
  return toPath([...simplify(rest), ...simplify(loop.reverse())])
}
