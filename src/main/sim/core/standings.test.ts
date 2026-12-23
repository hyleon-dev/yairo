import { describe, expect, it } from 'vitest'
import { classRelativeGaps } from './standings'

describe('classRelativeGaps', () => {
  it('turns gaps to the overall leader into gaps to the class leader', () => {
    const gaps = classRelativeGaps([71.25, 75, 84.75])
    expect(gaps).toEqual([0, 3.75, 13.5])
  })

  it('keeps gaps that already count to the class leader', () => {
    expect(classRelativeGaps([0, 3.35, 5.07])).toEqual([0, 3.35, 5.07])
  })

  it('marks every gap unknown when the class leader has none', () => {
    expect(classRelativeGaps([-1, 4, 9])).toEqual([-1, -1, -1])
  })

  it('keeps unknown gaps unknown', () => {
    expect(classRelativeGaps([10, -1, 12])).toEqual([0, -1, 2])
  })

  it('never returns a negative gap', () => {
    expect(classRelativeGaps([10, 9.5])).toEqual([0, 0])
  })

  it('handles an empty class', () => {
    expect(classRelativeGaps([])).toEqual([])
  })
})
