import { describe, expect, it } from 'vitest'
import { buildPace } from './pace'

describe('buildPace', () => {
  it('gives null without cars in the pace line', () => {
    expect(buildPace([{ carIdx: 1, row: -1, line: -1, flags: 1 }], true)).toBeNull()
  })

  it('orders a single file restart and renumbers the rows from 1', () => {
    const pace = buildPace(
      [
        { carIdx: 4, row: 3, line: 0, flags: 0 },
        { carIdx: 2, row: 1, line: 0, flags: 0x02 },
        { carIdx: 9, row: -1, line: -1, flags: 0 },
        { carIdx: 7, row: 4, line: 0, flags: 0x05 }
      ],
      true
    )
    expect(pace).toEqual({
      restart: true,
      doubleFile: false,
      cars: [
        { carIdx: 2, row: 1, line: 0, mark: 'freePass' },
        { carIdx: 4, row: 2, line: 0, mark: null },
        { carIdx: 7, row: 3, line: 0, mark: 'waveAround' }
      ]
    })
  })

  it('orders a double file start by row and line', () => {
    const pace = buildPace(
      [
        { carIdx: 3, row: 1, line: 0, flags: 0 },
        { carIdx: 1, row: 0, line: 1, flags: 0 },
        { carIdx: 0, row: 0, line: 0, flags: 0 },
        { carIdx: 5, row: 1, line: 1, flags: 0x01 }
      ],
      false
    )
    expect(pace?.doubleFile).toBe(true)
    expect(pace?.cars.map((car) => [car.carIdx, car.row, car.line])).toEqual([
      [0, 1, 0],
      [1, 1, 1],
      [3, 2, 0],
      [5, 2, 1]
    ])
    expect(pace?.cars[3].mark).toBe('endOfLine')
  })

  it('pairs a double file restart by place in line, line 1 counts from 0 there', () => {
    // From a live NASCAR restart: leader in line 0 row 1, beside him line 1 row 0.
    const pace = buildPace(
      [
        { carIdx: 16, row: 0, line: 1, flags: 0 },
        { carIdx: 3, row: 1, line: 0, flags: 0 },
        { carIdx: 6, row: 1, line: 1, flags: 0 },
        { carIdx: 10, row: 2, line: 0, flags: 0 },
        { carIdx: 14, row: 3, line: 0, flags: 0x02 },
        { carIdx: 8, row: 4, line: 0, flags: 0x04 }
      ],
      true
    )
    expect(pace?.cars.map((car) => [car.carIdx, car.row, car.line])).toEqual([
      [3, 1, 0],
      [16, 1, 1],
      [10, 2, 0],
      [6, 2, 1],
      [14, 3, 0],
      [8, 4, 0]
    ])
  })
})
