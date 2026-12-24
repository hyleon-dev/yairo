import { analyzeArrow, MIN_ARROW_RATIO } from './calibrate'
import { samplePath, TRACK_ANCHOR_STEP } from './geometry'
import type { Point, TrackMapFit } from './types'

const VIEW = { width: 1920, height: 1080 }
// Room for half of the track line and the player dot.
const PATH_MARGIN = 50
const MARKER_MARGIN = 10
// Maps that already use the space stay as they are.
const MIN_SCALE = 1.1
const SCALE_STEP = 0.99

interface Bounds {
  minX: number
  minY: number
  maxX: number
  maxY: number
}

function boundsOf(points: Point[], margin: number): Bounds {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return {
    minX: Math.min(...xs) - margin,
    minY: Math.min(...ys) - margin,
    maxX: Math.max(...xs) + margin,
    maxY: Math.max(...ys) + margin
  }
}

const union = (a: Bounds, b: Bounds): Bounds => ({
  minX: Math.min(a.minX, b.minX),
  minY: Math.min(a.minY, b.minY),
  maxX: Math.max(a.maxX, b.maxX),
  maxY: Math.max(a.maxY, b.maxY)
})

const round = (value: number, digits: number): number => Number(value.toFixed(digits))

// Enlarges and centers a small layout in the shared viewBox. The start/finish marker keeps
// its size and moves with the start/finish point.
export function computeFit(path: string, offset: number, markerShapes: Point[][]): TrackMapFit | undefined {
  const { points, lengths, total } = samplePath(path, TRACK_ANCHOR_STEP)
  const anchor = points[Math.max(0, lengths.findIndex((length) => length >= offset * total))]
  // Rallycross maps have a second line at another place, so their marker must scale with the track.
  const lines = markerShapes.filter((shape) => analyzeArrow(shape).ratio < MIN_ARROW_RATIO).map((shape) => boundsOf(shape, 0))
  const separateLines = lines.some((line) => lines.some((other) => line.minX > other.maxX || line.minY > other.maxY))

  const pathBounds = boundsOf(points, 0)
  const start = Math.min(
    (VIEW.width - 2 * PATH_MARGIN) / (pathBounds.maxX - pathBounds.minX),
    (VIEW.height - 2 * PATH_MARGIN) / (pathBounds.maxY - pathBounds.minY)
  )
  for (let candidate = start; candidate >= MIN_SCALE; candidate *= SCALE_STEP) {
    const scale = round(candidate, 4)
    const scaled = (p: Point): Point => ({ x: p.x * scale, y: p.y * scale })
    const target = scaled(anchor)
    const placeMarker = separateLines ? scaled : (p: Point): Point => ({ x: p.x - anchor.x + target.x, y: p.y - anchor.y + target.y })
    const track = boundsOf(points.map(scaled), PATH_MARGIN)
    const marker = markerShapes.flat().map(placeMarker)
    const all = marker.length > 0 ? union(track, boundsOf(marker, MARKER_MARGIN)) : track
    if (all.maxX - all.minX > VIEW.width || all.maxY - all.minY > VIEW.height) continue

    const x = round((VIEW.width - all.minX - all.maxX) / 2, 1)
    const y = round((VIEW.height - all.minY - all.maxY) / 2, 1)
    return {
      scale,
      x,
      y,
      marker: separateLines
        ? `translate(${x} ${y}) scale(${scale})`
        : `translate(${round(target.x - anchor.x + x, 1)} ${round(target.y - anchor.y + y, 1)})`
    }
  }
  return undefined
}
