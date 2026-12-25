import { describe, expect, it } from 'vitest'
import { distanceToLine, outlinePoints, startFinishOf, startFromCar, wrap, type Point } from './startFinish'

const SIZE = 1000
const RADIUS = 300

// Starts on top, clockwise with direction 1.
const circle = (direction: number, center: Point = { x: 500, y: 500 }) => ({
  length: 2 * Math.PI * RADIUS,
  pointAt: (pct: number) => {
    const angle = direction * pct * 2 * Math.PI - Math.PI / 2
    return { x: center.x + RADIUS * Math.cos(angle), y: center.y + RADIUS * Math.sin(angle) }
  }
})

describe('startFinishOf', () => {
  it('points in driving direction, with the arrows outside the lap', () => {
    const right = startFinishOf(circle(1), SIZE, SIZE)
    expect(right.angleDeg).toBeCloseTo(0)
    expect(right.arrowSide).toBe(-1)

    const left = startFinishOf(circle(-1), SIZE, SIZE)
    expect(Math.abs(left.angleDeg)).toBeCloseTo(180)
    expect(left.arrowSide).toBe(1)
  })

  it('moves the arrows inside when they would leave the map', () => {
    expect(startFinishOf(circle(1, { x: 500, y: 350 }), SIZE, SIZE).arrowSide).toBe(1)
  })
})

describe('startFromCar', () => {
  const line = circle(1)
  const outline = Array.from({ length: 200 }, (_, i) => line.pointAt(i / 200))

  it('finds the line from the lap position of a car', () => {
    // The line is at 30 % of the outline, the car 90 % into its lap.
    const start = startFromCar(outline, line.pointAt(0.2), 0.9)
    expect(start).toBeCloseTo(0.3, 2)
  })

  it('ignores a car away from the track', () => {
    expect(startFromCar(outline, { x: 500, y: 500 }, 0.5)).toBeNull()
  })
})

it('reads the points of an outline', () => {
  expect(outlinePoints('M-1.5 2L3 -4.25Z')).toEqual([{ x: -1.5, y: 2 }, { x: 3, y: -4.25 }])
})

it('wraps around the line', () => {
  expect(wrap(-0.25)).toBe(0.75)
  expect(distanceToLine(0.75)).toBe(0.25)
})
