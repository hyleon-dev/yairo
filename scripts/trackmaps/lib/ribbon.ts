import { distance, evenPoints, middle, simplify, STEP, toPath } from './polyline'
import type { Point } from './types'

// Pixels along the path.
const CAP_REACH = { from: 20, to: 160, step: 10 }
const SEARCH_AHEAD = 60
const MAX_WIDTH = 50
const MAX_GAP = 200
const MAX_END_ERROR = 80

// Tracks with a bridge are drawn as the outline of a band that is cut open at the bridge.
// The path runs along one edge to the cut, turns, and comes back along the other edge.
// Gives the middle of the band as one closed lap, or null for a normal path.
export function ribbonCenterLine(path: string): string | null {
  const points = evenPoints(path)
  const count = points.length
  const at = (index: number): Point => points[((index % count) + count) % count]

  // At an end of the band, both directions along the path stay side by side.
  const spread = points.map((_, i) => {
    let widest = 0
    for (let reach = CAP_REACH.from; reach <= CAP_REACH.to && widest <= MAX_WIDTH; reach += CAP_REACH.step) {
      const offset = Math.round(reach / STEP)
      widest = Math.max(widest, distance(at(i - offset), at(i + offset)))
    }
    return widest
  })
  const narrowest = (candidates: number[]): number | undefined =>
    candidates.reduce<number | undefined>((best, i) => (best === undefined || spread[i] < spread[best] ? i : best), undefined)
  const start = narrowest(points.map((_, i) => i))
  if (start === undefined || spread[start] > MAX_WIDTH) return null
  const end = narrowest(
    points.map((_, i) => i).filter((i) => {
      const apart = Math.abs(i - start) / count
      return Math.min(apart, 1 - apart) > 0.3
    })
  )
  if (end === undefined || spread[end] > MAX_WIDTH || distance(at(start), at(end)) > MAX_GAP) return null

  const forward = (end - start + count) % count
  const backward = count - forward
  const center: Point[] = []
  const widths: number[] = []
  let other = 0
  for (let i = 0; i <= forward; i++) {
    const point = at(start + i)
    // Only look close ahead on the other edge. The band can cross itself.
    let best = other
    for (let j = other; j <= Math.min(backward, other + SEARCH_AHEAD / STEP); j++) {
      if (distance(point, at(start - j)) < distance(point, at(start - best))) best = j
    }
    other = best
    const width = distance(point, at(start - other))
    if (width > MAX_WIDTH) return null
    widths.push(width)
    center.push(middle(point, at(start - other)))
  }
  if ((backward - other) * STEP > MAX_END_ERROR) return null
  // The middle is wrong close to the ends of the band, so cut off two band widths.
  const width = widths.sort((a, b) => a - b)[Math.floor(widths.length / 2)]
  const trim = Math.ceil((2 * width) / STEP)
  return toPath(simplify(center.slice(trim, -trim)))
}
