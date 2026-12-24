import { describe, expect, it } from 'vitest'
import { buildData, serializeByTrack } from './output'
import type { TrackResult } from './types'

const shape = { path: 'M0,0Z', direction: 1, offset: 0.123456 }
const result = (trackId: number, status: TrackResult['status']): TrackResult => ({
  record: { trackId, origins: [] }, status, shape, warnings: [], turns: []
})

describe('output', () => {
  it('writes one line per track in numeric order', () => {
    expect(serializeByTrack({ '10': { a: 1 }, '9': { a: 2 } })).toBe('{\n"9":{"a":2},\n"10":{"a":1}\n}\n')
  })

  it('ships only checked tracks and keeps the ones that were not processed', () => {
    const previous = { '1': shape, '2': shape, '7': shape }
    const data = buildData([result(1, 'review'), result(2, 'ok'), result(3, 'legacy'), result(4, 'excluded')], previous)
    expect(Object.keys(data)).toEqual(['2', '3', '7'])
    expect(data['2'].offset).toBe(0.1235)
    expect(data['7']).toBe(shape)
  })
})
