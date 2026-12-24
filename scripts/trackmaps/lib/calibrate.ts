import { PointGrid, samplePath, TRACK_ANCHOR_STEP, type SampledPath } from './geometry'
import type { Calibration, CalibrationOverride, CalibrationSignals, Direction, Point, TurnLabel } from './types'

const MAX_SF_DISTANCE = 15
export const MIN_ARROW_RATIO = 1.5
const STRONG_TURN_MARGIN = 2
const TIP_ZONE = 0.04
const TANGENT_SPAN = 4
// Pixels.
const PASS_TOLERANCE = 5
// Share of the lap.
const SAME_PASS = 0.02

const mod1 = (value: number): number => ((value % 1) + 1) % 1
export const roundOffset = (offset: number): number => Number(mod1(offset).toFixed(4)) % 1

export function offsetDifference(a: number, b: number): number {
  const difference = mod1(a - b)
  return Math.min(difference, 1 - difference)
}

export interface ArrowShape {
  // Unit vector to the tip.
  tip: Point
  // Width of the wide end divided by the width of the narrow end.
  ratio: number
}

// The tip is the narrow end along the main axis. This fits both arrow styles in the
// iRacing maps: a full arrow with a shaft, and a bare notched arrow head.
export function analyzeArrow(points: Point[]): ArrowShape {
  const mx = points.reduce((sum, p) => sum + p.x, 0) / points.length
  const my = points.reduce((sum, p) => sum + p.y, 0) / points.length
  let cxx = 0
  let cyy = 0
  let cxy = 0
  for (const p of points) {
    cxx += (p.x - mx) ** 2
    cyy += (p.y - my) ** 2
    cxy += (p.x - mx) * (p.y - my)
  }
  const angle = 0.5 * Math.atan2(2 * cxy, cxx - cyy)
  const axis = { x: Math.cos(angle), y: Math.sin(angle) }
  const projected = points.map((p) => ({
    along: (p.x - mx) * axis.x + (p.y - my) * axis.y,
    across: (p.y - my) * axis.x - (p.x - mx) * axis.y
  }))
  const max = Math.max(...projected.map((p) => p.along))
  const min = Math.min(...projected.map((p) => p.along))
  const zone = (max - min) * TIP_ZONE
  const width = (inZone: (along: number) => boolean): number => {
    const across = projected.filter((p) => inZone(p.along)).map((p) => p.across)
    return Math.max(...across) - Math.min(...across)
  }
  const plus = width((along) => along >= max - zone)
  const minus = width((along) => along <= min + zone)
  const sign = plus <= minus ? 1 : -1
  return {
    tip: { x: axis.x * sign, y: axis.y * sign },
    ratio: Math.max(plus, minus) / Math.max(1e-6, Math.min(plus, minus))
  }
}

export function turnSignal(positions: number[], offset: number): CalibrationSignals['turns'] {
  if (positions.length < 2) return undefined
  const score = (direction: Direction): number => {
    const forward = positions.map((position) => mod1((position - offset) * direction))
    return forward.filter((value, i) => i > 0 && value > forward[i - 1]).length
  }
  const plus = score(1)
  const minus = score(-1)
  if (plus === minus) return undefined
  return { dir: plus > minus ? 1 : -1, plus, minus }
}

export interface Decision {
  status: 'ok' | 'review'
  confidence: Calibration['confidence']
  // Missing when no signal is available.
  direction?: Direction
  reason?: string
}

export function decide(signals: CalibrationSignals): Decision {
  const { sfDistance, arrow, turns } = signals
  const direction = arrow?.dir ?? turns?.dir
  const review = (reason: string): Decision => ({ status: 'review', confidence: 'low', direction, reason })

  if (sfDistance === undefined) return review('no start/finish position')
  if (sfDistance > MAX_SF_DISTANCE) return review(`start/finish line is ${sfDistance.toFixed(0)} px away from the path`)
  if (signals.ambiguous) return review('the track passes the start/finish line more than once')
  if (arrow && turns) {
    if (arrow.dir !== turns.dir) return review('arrow and turn numbers disagree about the direction')
    return { status: 'ok', confidence: 'high', direction }
  }
  if (arrow) return { status: 'ok', confidence: 'medium', direction, reason: 'direction only from the arrow' }
  if (!turns) return review('no direction signal')
  if (Math.abs(turns.plus - turns.minus) < STRONG_TURN_MARGIN) return review('only a weak signal from the turn numbers')
  return { status: 'ok', confidence: 'medium', direction, reason: 'direction only from the turn numbers' }
}

export interface CalibrationInput {
  path: string
  shapes: Point[][]
  turns: TurnLabel[]
  // Hash of the current active path, to detect outdated overrides.
  pathHash: string
  override?: CalibrationOverride
}

export interface CalibrationOutput {
  calibration: Calibration
  status: 'ok' | 'review'
  warnings: string[]
}

export function calibrate(input: CalibrationInput): CalibrationOutput {
  const { override } = input
  const path = samplePath(input.path, TRACK_ANCHOR_STEP)
  const grid = new PointGrid(path.points)
  const warnings: string[] = []

  const stale = isStale(input)
  if (stale) {
    warnings.push(
      override?.pathHash
        ? `override is outdated: made for path ${override.pathHash}, current path is ${input.pathHash}`
        : `override has no pathHash, expected ${input.pathHash}`
    )
  }
  const active = stale ? undefined : override

  const auto = measure(path, grid, input.shapes, input.turns)
  const used = active?.sfPoint ? measure(path, grid, input.shapes, input.turns, active.sfPoint) : auto
  const decision = decide(used.signals)

  const direction = active?.direction ?? decision.direction
  const offset = active?.offset ?? used.offset
  const overridden = active?.direction !== undefined || active?.offset !== undefined || active?.sfPoint !== undefined

  let { status, confidence } = decision
  if (stale) {
    status = 'review'
    confidence = 'low'
  } else if (direction === undefined || offset === undefined) {
    status = 'review'
  } else if (overridden || active?.confirmed) {
    const directionKnown = active?.direction !== undefined || active?.confirmed || decision.status === 'ok'
    const offsetKnown = active?.offset !== undefined || active?.sfPoint || active?.confirmed || decision.status === 'ok' ||
      (used.signals.sfDistance ?? Infinity) <= MAX_SF_DISTANCE
    status = directionKnown && offsetKnown ? 'ok' : 'review'
    if (status === 'ok') confidence = 'high'
  }

  if (status === 'review' && decision.reason && !stale) warnings.push(decision.reason)
  if (status === 'ok' && confidence === 'medium' && decision.reason) warnings.push(decision.reason)

  return {
    status,
    warnings,
    calibration: {
      direction: direction ?? 1,
      offset: roundOffset(offset ?? 0),
      method: overridden && !stale ? 'override' : 'auto',
      confidence,
      signals: used.signals,
      ...(overridden && !stale && auto.offset !== undefined
        ? { auto: { direction: decide(auto.signals).direction ?? 1, offset: roundOffset(auto.offset) } }
        : {})
    }
  }
}

function isStale({ override, pathHash }: CalibrationInput): boolean {
  if (!override) return false
  const { direction, offset, sfPoint, confirmed } = override
  const tiedToPath = direction !== undefined || offset !== undefined || sfPoint !== undefined || confirmed === true
  if (!override.pathHash) return tiedToPath
  return override.pathHash !== pathHash
}

function measure(
  path: SampledPath,
  grid: PointGrid,
  shapes: Point[][],
  turns: TurnLabel[],
  sfPoint?: Point
): { offset?: number; signals: CalibrationSignals } {
  const distanceToPath = (points: Point[]): number => Math.min(...points.map((point) => grid.nearest(point).distance))
  const scored = shapes
    .map((points) => ({ points, distance: distanceToPath(points), arrow: analyzeArrow(points) }))
    .sort((a, b) => a.distance - b.distance)

  // The line crosses the track and is symmetric. An arrow can also touch the track.
  const line = scored.find((shape) => shape.arrow.ratio < MIN_ARROW_RATIO) ?? scored[0]
  const anchor = sfPoint ?? (line && center(line.points))
  if (!anchor) return { signals: {} }

  const hit = grid.nearest(anchor)
  const offset = path.lengths[hit.index] / path.total
  const signals: CalibrationSignals = {
    sfDistance: sfPoint ? hit.distance : line.distance,
    ambiguous: passesTwice(path, anchor, hit.distance, offset)
  }

  const arrow = scored
    .filter((shape) => shape !== line)
    .sort((a, b) => b.arrow.ratio - a.arrow.ratio)[0]?.arrow
  if (arrow && arrow.ratio >= MIN_ARROW_RATIO) {
    const count = path.points.length
    const before = path.points[(hit.index - TANGENT_SPAN + count) % count]
    const after = path.points[(hit.index + TANGENT_SPAN) % count]
    const dot = (after.x - before.x) * arrow.tip.x + (after.y - before.y) * arrow.tip.y
    signals.arrow = { dir: dot >= 0 ? 1 : -1, ratio: arrow.ratio }
  }

  const positions = [...turns]
    .sort((a, b) => a.num - b.num || a.label.localeCompare(b.label))
    .map((turn) => path.lengths[grid.nearest(turn).index] / path.total)
  signals.turns = turnSignal(positions, offset)
  return { offset, signals }
}

function center(points: Point[]): Point {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 }
}

// True when another part of the track runs past the same spot, e.g. a crossing.
function passesTwice(path: SampledPath, anchor: Point, distance: number, offset: number): boolean {
  return path.points.some(
    (p, i) =>
      Math.hypot(p.x - anchor.x, p.y - anchor.y) <= distance + PASS_TOLERANCE &&
      offsetDifference(path.lengths[i] / path.total, offset) > SAME_PASS
  )
}
