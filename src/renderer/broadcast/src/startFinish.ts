export interface Point {
  x: number
  y: number
}

// Track outline from the start/finish line in driving direction.
export interface TrackLine {
  pointAt: (lapPct: number) => Point
  length: number
}

export interface StartFinish extends Point {
  angleDeg: number
  // 1 or -1, side of the track with room for the direction arrows.
  arrowSide: number
}

export const ARROW_DISTANCE = 78
const ARROW_MARGIN = 36
const TANGENT_LENGTH = 20
const OUTLINE_SAMPLES = 400
// Below this difference both sides are equal and the arrows go outside the lap.
const SAME_ROOM = 4

function lapSamples({ pointAt }: TrackLine): Point[] {
  return Array.from({ length: OUTLINE_SAMPLES }, (_, i) => pointAt(i / OUTLINE_SAMPLES))
}

function isClockwise(points: Point[]): boolean {
  const area = points.reduce((sum, a, i) => {
    const b = points[(i + 1) % points.length]
    return sum + a.x * b.y - b.x * a.y
  }, 0)
  return area > 0
}

export function startFinishOf(line: TrackLine, width: number, height: number): StartFinish {
  const step = TANGENT_LENGTH / line.length
  const start = line.pointAt(0)
  const before = line.pointAt(-step)
  const after = line.pointAt(step)
  const angle = Math.atan2(after.y - before.y, after.x - before.x)
  const outline = lapSamples(line)

  // Distance to the closest part of the track, negative outside of the map.
  const room = (side: number): number => {
    const x = start.x - Math.sin(angle) * side * ARROW_DISTANCE
    const y = start.y + Math.cos(angle) * side * ARROW_DISTANCE
    const inMap = Math.min(x, y, width - x, height - y) - ARROW_MARGIN
    return inMap < 0 ? inMap : Math.min(...outline.map((point) => Math.hypot(point.x - x, point.y - y)))
  }
  const outside = isClockwise(outline) ? -1 : 1
  const arrowSide = room(-outside) > room(outside) + SAME_ROOM ? -outside : outside
  return { ...start, angleDeg: (angle * 180) / Math.PI, arrowSide }
}

const MAX_OFF_PATH_M = 30

// Points of an LMU outline, which has only straight segments.
export function outlinePoints(path: string): Point[] {
  const numbers = (path.match(/-?[\d.]+/g) ?? []).map(Number)
  return Array.from({ length: numbers.length >> 1 }, (_, i) => ({ x: numbers[2 * i], y: numbers[2 * i + 1] }))
}

// The LMU outline does not start at the line. A car with known lap position tells where it is.
// null = the car is too far off the outline.
export function startFromCar(outline: Point[], pos: Point, lapDistPct: number): number | null {
  let length = 0
  let nearest = { at: 0, distance: Infinity }
  outline.forEach((point, i) => {
    const distance = Math.hypot(point.x - pos.x, point.y - pos.y)
    if (distance < nearest.distance) nearest = { at: length, distance }
    const next = outline[(i + 1) % outline.length]
    length += Math.hypot(next.x - point.x, next.y - point.y)
  })
  if (nearest.distance > MAX_OFF_PATH_M) return null
  return wrap(nearest.at / length - lapDistPct)
}

export function wrap(pct: number): number {
  return ((pct % 1) + 1) % 1
}

export function distanceToLine(lapDistPct: number): number {
  return Math.min(lapDistPct, 1 - lapDistPct)
}
