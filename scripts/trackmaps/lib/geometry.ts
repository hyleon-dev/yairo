import { svgPathProperties } from 'svg-path-properties'
import type { Point } from './types'

// SVG matrix(a b c d e f)
export type Matrix = [number, number, number, number, number, number]
export const IDENTITY: Matrix = [1, 0, 0, 1, 0, 0]

export const SAMPLE_STEP = 1.5
export const TRACK_ANCHOR_STEP = 6
const SUBPATH_GAP = 0.01

export function multiply(m: Matrix, n: Matrix): Matrix {
  return [
    m[0] * n[0] + m[2] * n[1],
    m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3],
    m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4],
    m[1] * n[4] + m[3] * n[5] + m[5]
  ]
}

export function applyMatrix(m: Matrix, p: Point): Point {
  return { x: m[0] * p.x + m[2] * p.y + m[4], y: m[1] * p.x + m[3] * p.y + m[5] }
}

const parseNumbers = (text: string): number[] => (text.match(/[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? []).map(Number)
const radians = (degrees: number): number => (degrees * Math.PI) / 180

export function parseTransform(transform: string | undefined): Matrix {
  let result = IDENTITY
  for (const [, name, args] of (transform ?? '').matchAll(/(\w+)\s*\(([^)]*)\)/g)) {
    result = multiply(result, transformFunction(name, parseNumbers(args)))
  }
  return result
}

function transformFunction(name: string, n: number[]): Matrix {
  switch (name) {
    case 'matrix':
      return n.length === 6 ? (n as Matrix) : IDENTITY
    case 'translate':
      return [1, 0, 0, 1, n[0] ?? 0, n[1] ?? 0]
    case 'scale':
      return [n[0] ?? 1, 0, 0, n[1] ?? n[0] ?? 1, 0, 0]
    case 'rotate': {
      const cos = Math.cos(radians(n[0] ?? 0))
      const sin = Math.sin(radians(n[0] ?? 0))
      const rotation: Matrix = [cos, sin, -sin, cos, 0, 0]
      if (n.length < 3) return rotation
      return multiply(multiply([1, 0, 0, 1, n[1], n[2]], rotation), [1, 0, 0, 1, -n[1], -n[2]])
    }
    case 'skewX':
      return [1, 0, Math.tan(radians(n[0] ?? 0)), 1, 0, 0]
    case 'skewY':
      return [1, Math.tan(radians(n[0] ?? 0)), 0, 1, 0, 0]
    default:
      return IDENTITY
  }
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

// Maps a symbol's viewBox onto the box of its <use>, like the browser does.
export function viewBoxMatrix(viewBox: string | undefined, box: Box, preserveAspectRatio = 'xMidYMid meet'): Matrix {
  const [vx, vy, vw, vh] = parseNumbers(viewBox ?? '')
  if (!vw || !vh) return [1, 0, 0, 1, box.x, box.y]
  let sx = box.width / vw
  let sy = box.height / vh
  const align = /x(Min|Mid|Max)Y(Min|Mid|Max)/.exec(preserveAspectRatio)
  if (align) {
    sx = sy = /\bslice\b/.test(preserveAspectRatio) ? Math.max(sx, sy) : Math.min(sx, sy)
  }
  const shift = { Min: 0, Mid: 0.5, Max: 1 }
  const restX = align ? (box.width - vw * sx) * shift[align[1] as keyof typeof shift] : 0
  const restY = align ? (box.height - vh * sy) * shift[align[2] as keyof typeof shift] : 0
  return [sx, 0, 0, sy, box.x + restX - vx * sx, box.y + restY - vy * sy]
}

export function parsePoints(points: string): Point[] {
  const numbers = parseNumbers(points)
  const result: Point[] = []
  for (let i = 0; i + 1 < numbers.length; i += 2) result.push({ x: numbers[i], y: numbers[i + 1] })
  return result
}

export function densify(points: Point[], closed: boolean, step = SAMPLE_STEP): Point[] {
  const result: Point[] = []
  const segments = closed ? points.length : points.length - 1
  for (let i = 0; i < segments; i++) {
    const a = points[i]
    const b = points[(i + 1) % points.length]
    const count = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / step))
    for (let j = 0; j < count; j++) result.push({ x: a.x + ((b.x - a.x) * j) / count, y: a.y + ((b.y - a.y) * j) / count })
  }
  if (!closed && points.length > 0) result.push(points[points.length - 1])
  return result
}

export interface SampledPath {
  points: Point[]
  // Arc length at each point.
  lengths: number[]
  total: number
  // Point index where each subpath starts.
  subpathStarts: number[]
}

type PathPart = ReturnType<InstanceType<typeof svgPathProperties>['getParts']>[number]
type SampledPart = Pick<PathPart, 'start' | 'end' | 'length' | 'getPointAtLength'>

// The library returns NaN for an arc whose radius is slightly too small, and for all parts
// after it. Only short arcs in markers are affected, so a straight line is close enough.
function withFiniteLength(part: PathPart, previousEnd: Point | null): SampledPart {
  if (Number.isFinite(part.length)) return part
  const [x, y] = part.details.slice(-2) as number[]
  const start = Number.isFinite(part.start.x) ? part.start : (previousEnd ?? { x, y })
  const end = Number.isFinite(part.end.x) ? part.end : { x, y }
  const length = Math.hypot(end.x - start.x, end.y - start.y)
  return {
    start,
    end,
    length,
    getPointAtLength: (at) => {
      const t = length > 0 ? at / length : 0
      return { x: start.x + (end.x - start.x) * t, y: start.y + (end.y - start.y) * t }
    }
  }
}

// Exact points on a curve are slow to compute. Long track paths use a larger anchorStep,
// the points between two anchors are interpolated.
export function samplePath(d: string, anchorStep = SAMPLE_STEP): SampledPath {
  const result: SampledPath = { points: [], lengths: [], total: 0, subpathStarts: [] }
  let previousEnd: Point | null = null
  for (const rawPart of new svgPathProperties(d).getParts()) {
    const part = withFiniteLength(rawPart, previousEnd)
    // The library resolves relative coordinates, so a jump marks a new subpath.
    if (!previousEnd || Math.hypot(part.start.x - previousEnd.x, part.start.y - previousEnd.y) > SUBPATH_GAP) {
      result.subpathStarts.push(result.points.length)
    }
    const anchorCount = Math.max(1, Math.ceil(part.length / anchorStep))
    const perAnchor = Math.max(1, Math.ceil(part.length / anchorCount / SAMPLE_STEP))
    let from = part.start
    for (let i = 0; i < anchorCount; i++) {
      const to = i === anchorCount - 1 ? part.end : part.getPointAtLength(((i + 1) / anchorCount) * part.length)
      for (let j = 0; j < perAnchor; j++) {
        const t = j / perAnchor
        result.points.push({ x: from.x + (to.x - from.x) * t, y: from.y + (to.y - from.y) * t })
        result.lengths.push(result.total + ((i + t) / anchorCount) * part.length)
      }
      from = to
    }
    result.total += part.length
    previousEnd = part.end
  }
  return result
}

export function splitSubpaths(path: SampledPath): Point[][] {
  return path.subpathStarts.map((start, i) => path.points.slice(start, path.subpathStarts[i + 1]))
}

export interface Nearest {
  index: number
  distance: number
}

const CELL = 32

export class PointGrid {
  private readonly cells = new Map<string, number[]>()
  private readonly maxRing: number
  private readonly bounds: { minX: number; minY: number; maxX: number; maxY: number }

  constructor(private readonly points: Point[]) {
    let minX = Infinity
    let minY = Infinity
    let maxX = -Infinity
    let maxY = -Infinity
    points.forEach((p, i) => {
      const key = `${Math.floor(p.x / CELL)},${Math.floor(p.y / CELL)}`
      const cell = this.cells.get(key)
      if (cell) cell.push(i)
      else this.cells.set(key, [i])
      minX = Math.min(minX, p.x)
      minY = Math.min(minY, p.y)
      maxX = Math.max(maxX, p.x)
      maxY = Math.max(maxY, p.y)
    })
    this.bounds = { minX, minY, maxX, maxY }
    this.maxRing = Math.ceil(Math.max(maxX - minX, maxY - minY) / CELL) + 1
  }

  nearest(target: Point): Nearest {
    let best: Nearest = { index: -1, distance: Infinity }
    if (this.points.length === 0) return best
    // Start the ring search inside the bounds, so far away targets stay cheap.
    const inside = {
      x: Math.min(Math.max(target.x, this.bounds.minX), this.bounds.maxX),
      y: Math.min(Math.max(target.y, this.bounds.minY), this.bounds.maxY)
    }
    const cx = Math.floor(inside.x / CELL)
    const cy = Math.floor(inside.y / CELL)
    const outside = Math.hypot(target.x - inside.x, target.y - inside.y)
    for (let ring = 0; ring <= this.maxRing; ring++) {
      // Every point in this ring is at least this far from the clamped point.
      const ringDistance = (ring - 1) * CELL
      if (ringDistance > 0 && ringDistance - outside > best.distance) break
      for (let x = cx - ring; x <= cx + ring; x++) {
        for (let y = cy - ring; y <= cy + ring; y++) {
          if (Math.max(Math.abs(x - cx), Math.abs(y - cy)) !== ring) continue
          for (const index of this.cells.get(`${x},${y}`) ?? []) {
            const p = this.points[index]
            const distance = Math.hypot(p.x - target.x, p.y - target.y)
            if (distance < best.distance) best = { index, distance }
          }
        }
      }
    }
    return best
  }
}
