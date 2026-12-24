import { describe, expect, it } from 'vitest'
import { figureEightLap } from './figureEight'
import { samplePath } from './geometry'

const OUTER = 'M900,100L500,290L100,100L100,500L500,310L900,500Z'
const RIGHT_HOLE = 'M880,130L530,300L880,470Z'
const LEFT_HOLE = 'M120,130L470,300L120,470Z'

describe('figureEightLap', () => {
  it('goes straight on at the crossing', () => {
    const { points } = samplePath(figureEightLap(OUTER + RIGHT_HOLE + LEFT_HOLE)!)
    const slopes = points.flatMap((p, i) => {
      const next = points[(i + 1) % points.length]
      return p.x > 500 !== next.x > 500 ? [Math.sign((next.y - p.y) * (next.x - p.x))] : []
    })
    // One line falls to the right, the other one rises.
    expect(slopes.sort()).toEqual([-1, 1])
  })

  it('leaves tracks alone that only come close to themselves', () => {
    expect(figureEightLap(OUTER)).toBeNull()
    expect(figureEightLap(OUTER + RIGHT_HOLE)).toBeNull()
    const straights = 'M100,100L900,100L900,500L500,120L100,500Z'
    expect(figureEightLap(straights + 'M600,130L880,130L880,400Z' + 'M400,130L120,130L120,400Z')).toBeNull()
  })
})
