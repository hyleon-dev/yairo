import { describe, expect, it } from 'vitest'
import { assignDriverCodes } from './driverCodes'

describe('assignDriverCodes', () => {
  it('uses the first three letters of the last name', () => {
    const codes = assignDriverCodes([{ carIdx: 0, name: 'Max Verstappen' }])
    expect(codes.get(0)).toBe('VER')
  })

  it('resolves equal last names with the first name', () => {
    const codes = assignDriverCodes([
      { carIdx: 10, name: 'Max Verstappen' },
      { carIdx: 11, name: 'Jos Verstappen' }
    ])
    expect(codes.get(10)).toBe('VER')
    expect(codes.get(11)).toBe('JVE')
  })

  it('removes accents and handles short names', () => {
    const codes = assignDriverCodes([
      { carIdx: 20, name: 'Tom Bergström' },
      { carIdx: 21, name: 'Li' }
    ])
    expect(codes.get(20)).toBe('BER')
    expect(codes.get(21)).toBe('LIX')
  })

  it('keeps a code when another driver with the same name joins later', () => {
    assignDriverCodes([{ carIdx: 31, name: 'Lewis Hamilton' }])
    const codes = assignDriverCodes([
      { carIdx: 30, name: 'Laura Hamilton' },
      { carIdx: 31, name: 'Lewis Hamilton' }
    ])
    expect(codes.get(31)).toBe('HAM')
    expect(codes.get(30)).not.toBe('HAM')
  })

  it('gives the same codes for another order of the cars', () => {
    const ben = { carIdx: 41, name: 'Ben Hanley' }
    const lorcan = { carIdx: 42, name: 'Lorcan Hanafin' }
    const before = assignDriverCodes([ben, lorcan])
    assignDriverCodes([])
    expect(assignDriverCodes([lorcan, ben])).toEqual(before)
  })
})
