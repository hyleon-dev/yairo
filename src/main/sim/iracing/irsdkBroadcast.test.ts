import { describe, expect, it } from 'vitest'
import { padCarNumber } from './irsdkBroadcast'

describe('padCarNumber', () => {
  it('keeps numbers without leading zeros', () => {
    expect(padCarNumber('7')).toBe(7)
    expect(padCarNumber('123')).toBe(123)
  })

  it('encodes leading zeros like the iRacing SDK', () => {
    expect(padCarNumber('07')).toBe(2007)
    expect(padCarNumber('007')).toBe(3007)
    expect(padCarNumber('042')).toBe(3042)
  })

  it('rejects numbers with letters', () => {
    expect(padCarNumber('A1')).toBeNull()
  })
})
