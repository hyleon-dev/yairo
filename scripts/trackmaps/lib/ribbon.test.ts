import { describe, expect, it } from 'vitest'
import { PointGrid, samplePath } from './geometry'
import { ribbonCenterLine } from './ribbon'

// Band of 20 px around a square lap, cut open at the lower right.
const RIBBON =
  'M900,890 L110,890 L110,110 L890,110 L890,800 L910,800 L910,90 L90,90 L90,910 L900,910 Z'

describe('ribbonCenterLine', () => {
  it('gives one lap in the middle of the band', () => {
    const center = samplePath(ribbonCenterLine(RIBBON)!)
    const grid = new PointGrid(center.points)
    expect(grid.nearest({ x: 500, y: 100 }).distance).toBeLessThan(2)
    expect(grid.nearest({ x: 100, y: 500 }).distance).toBeLessThan(2)
    expect(center.total).toBeGreaterThan(3050)
    expect(center.total).toBeLessThan(3200)
  })

  it('leaves normal laps alone, also with a tight hairpin', () => {
    expect(ribbonCenterLine('M100,100 L1100,100 L1100,1100 L100,1100 Z')).toBeNull()
    expect(ribbonCenterLine('M100,500 L900,500 C930,500 930,540 900,540 L500,540 L500,900 L100,900 Z')).toBeNull()
  })
})
