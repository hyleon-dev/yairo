import { describe, expect, it } from 'vitest'
import { computeFit } from './fit'
import { densify } from './geometry'
import type { Point } from './types'

const box = (x: number, y: number, width: number, height: number): Point[] =>
  densify([{ x, y }, { x: x + width, y }, { x: x + width, y: y + height }, { x, y: y + height }], true)

// 200 x 100 px in the lower left corner, start at the top left.
const SMALL = 'M100,900 L300,900 L300,1000 L100,1000 Z'

describe('computeFit', () => {
  it('enlarges and centers a small layout', () => {
    const fit = computeFit(SMALL, 0, [])!
    expect(fit.scale).toBeCloseTo(9.1, 1)
    expect(200 * fit.scale + fit.x).toBeCloseTo(960, 0)
    expect(950 * fit.scale + fit.y).toBeCloseTo(540, 0)
  })

  it('leaves full-size maps alone', () => {
    expect(computeFit('M60,60 L1860,60 L1860,1020 L60,1020 Z', 0, [])).toBeUndefined()
  })

  it('keeps the marker at its size and inside the viewBox', () => {
    // Line at the start point and an arrow far above it.
    const shapes = [box(95, 865, 10, 70), [{ x: 60, y: 780 }, { x: 140, y: 800 }, { x: 60, y: 820 }]]
    const fit = computeFit(SMALL, 0, shapes)!
    const [dx, dy] = /^translate\(([-\d.]+) ([-\d.]+)\)$/.exec(fit.marker)!.slice(1).map(Number)
    expect(100 + dx).toBeCloseTo(100 * fit.scale + fit.x, 0)
    expect(900 + dy).toBeCloseTo(900 * fit.scale + fit.y, 0)
    expect(780 + dy).toBeGreaterThanOrEqual(0)
  })

  it('scales a marker with two separate lines', () => {
    const fit = computeFit(SMALL, 0, [box(95, 865, 10, 70), box(250, 965, 10, 70)])!
    expect(fit.marker).toContain(`scale(${fit.scale})`)
  })
})
