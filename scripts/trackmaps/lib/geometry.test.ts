import { describe, expect, it } from 'vitest'
import { applyMatrix, parseTransform, PointGrid, samplePath, splitSubpaths, viewBoxMatrix, type Matrix } from './geometry'

function expectPoint(matrix: Matrix, from: [number, number], to: [number, number]): void {
  const point = applyMatrix(matrix, { x: from[0], y: from[1] })
  expect(point.x).toBeCloseTo(to[0], 6)
  expect(point.y).toBeCloseTo(to[1], 6)
}

describe('parseTransform', () => {
  it('reads every transform type', () => {
    expectPoint(parseTransform('matrix(1 0 0 1 5 6)'), [1, 1], [6, 7])
    expectPoint(parseTransform('translate(10)'), [1, 1], [11, 1])
    expectPoint(parseTransform('scale(1 .5)'), [4, 4], [4, 2])
    expectPoint(parseTransform('rotate(90)'), [1, 0], [0, 1])
    expectPoint(parseTransform('rotate(90 10 10)'), [20, 10], [10, 20])
    expectPoint(parseTransform(undefined), [3, 4], [3, 4])
  })

  it('applies a list from right to left', () => {
    expectPoint(parseTransform('translate(100 0) rotate(-180) scale(2)'), [1, 0], [98, 0])
  })
})

describe('viewBoxMatrix', () => {
  it('centers the viewBox like the browser', () => {
    const matrix = viewBoxMatrix('0 0 10 10', { x: 100, y: 0, width: 40, height: 20 })
    expectPoint(matrix, [0, 0], [110, 0])
    expectPoint(matrix, [10, 10], [130, 20])
  })

  it('stretches with preserveAspectRatio none', () => {
    expectPoint(viewBoxMatrix('0 0 10 10', { x: 0, y: 0, width: 40, height: 20 }, 'none'), [10, 10], [40, 20])
  })
})

describe('samplePath', () => {
  it('splits subpaths with relative coordinates', () => {
    const subpaths = splitSubpaths(samplePath('m10,10 h10 v10 h-10 z m50,0 h10 v10 h-10 z'))
    expect(subpaths).toHaveLength(2)
    expect(subpaths[1][0]).toEqual({ x: 60, y: 10 })
  })

  it('reads arcs with a radius that is slightly too small', () => {
    // Arrow of track 207. The library gives NaN from the arc on.
    const d = 'M1231.37,195.72l28.18,20.43-52.85,31.79a5,5,0,0,0,5.16,8.57l52.84-31.79,4.85,34.46,56.13-77Z'
    const { points, total, subpathStarts } = samplePath(d)
    expect(points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
    expect(subpathStarts).toHaveLength(1)
    expect(total).toBeGreaterThan(350)
  })

  it('gives the same lengths with a coarse anchor step', () => {
    const d = 'M0,0 C100,0 100,100 0,100 Z'
    const fine = samplePath(d)
    const coarse = samplePath(d, 6)
    expect(coarse.total).toBeCloseTo(fine.total, 6)
    const middle = coarse.lengths.findIndex((length) => length >= coarse.total / 4)
    const same = fine.points[fine.lengths.findIndex((length) => length >= fine.total / 4)]
    expect(Math.hypot(coarse.points[middle].x - same.x, coarse.points[middle].y - same.y)).toBeLessThan(2)
  })
})

describe('PointGrid', () => {
  it('finds the same distance as a full search, also from outside', () => {
    const { points } = samplePath('M100,100 C900,0 900,900 500,500 S100,900 100,100 Z', 6)
    const grid = new PointGrid(points)
    for (let i = 0; i < 200; i++) {
      const target = { x: ((i * 397) % 2400) - 300, y: ((i * 211) % 1700) - 300 }
      const expected = Math.min(...points.map((p) => Math.hypot(p.x - target.x, p.y - target.y)))
      expect(grid.nearest(target).distance).toBeCloseTo(expected, 9)
    }
  })
})
