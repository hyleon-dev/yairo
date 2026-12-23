import { describe, expect, it } from 'vitest'
import { sanitizePitLossConfig } from './director'

describe('sanitizePitLossConfig', () => {
  it('keeps valid seconds and clamps them', () => {
    expect(sanitizePitLossConfig({ '123': { GT3: 34.5, LMP2: 1000 } })).toEqual({ '123': { GT3: 34.5, LMP2: 300 } })
  })

  it('drops wrong track ids, classes and values', () => {
    expect(sanitizePitLossConfig({ abc: { GT3: 30 }, '7': { GT3: 'x', '': 30, LMP2: null }, '8': 5 })).toEqual({})
    expect(sanitizePitLossConfig(null)).toEqual({})
    expect(sanitizePitLossConfig([1, 2])).toEqual({})
  })
})
