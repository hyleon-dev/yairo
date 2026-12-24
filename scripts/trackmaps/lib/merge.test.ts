import { describe, expect, it } from 'vitest'
import { mergeSources, processTrack, type Sources } from './merge'
import { pathHash } from './svg'
import type { TrackMapShape } from './types'

const EMPTY: Sources = {
  manual: [], sdk: [], meowmachine: [], apex: [], probeHits: {}, localDirpaths: [], legacy: {}, manifest: {}, data: {}
}
const merge = (sources: Partial<Sources>) => mergeSources({ ...EMPTY, ...sources })

const PATH = 'M100,100 L1100,100 L1100,1100 L100,1100 Z'
const ACTIVE = `<svg><path d="${PATH}"/></svg>`
const MARKER = '<svg><rect x="595" y="65" width="10" height="70"/><polygon points="700 20 600 0 623 20 600 40 700 20"/></svg>'
const SHIPPED: TrackMapShape = { path: PATH, direction: -1, offset: 0.4, startFinishMarkup: '<rect/>' }

describe('mergeSources', () => {
  it('prefers manual over index over probe', () => {
    const index = { trackId: 1, folder: 'tracks_a/1-a', name: 'Index', origins: ['meowmachine' as const] }
    const manual = { trackId: 1, folder: 'tracks_b/1-b', name: 'Manual', origins: ['manual' as const] }
    const probeHits = { '1': 'tracks_c/1-c' }
    expect(merge({ meowmachine: [index], probeHits }).records.get(1)?.folder).toBe('tracks_a/1-a')
    expect(merge({ meowmachine: [index], manual: [manual], probeHits }).records.get(1)).toMatchObject({
      folder: 'tracks_b/1-b',
      name: 'Manual',
      origins: ['manual', 'meowmachine', 'probe']
    })
  })

  it('keeps the known folder when a manual path fits to it', () => {
    const manual = { trackId: 26, slug: 'daytona-road', origins: ['manual' as const] }
    const index = { trackId: 26, folder: 'tracks_daytona_2011/26-daytona-road', origins: ['apex' as const] }
    const record = merge({ manual: [manual], apex: [index] }).records.get(26)
    expect(record?.folder).toBe('tracks_daytona_2011/26-daytona-road')
    expect(record?.slug).toBeUndefined()
  })

  it('leaves the folder open for a new manual path', () => {
    const manual = { trackId: 600, slug: 'x-full', dirpath: 'x/full', origins: ['manual' as const] }
    expect(merge({ manual: [manual] }).records.get(600)).toMatchObject({ slug: 'x-full', dirpath: 'x/full' })
  })

  it('warns when the indexes disagree', () => {
    const { records, warnings } = merge({
      meowmachine: [{ trackId: 1, folder: 'tracks_a/1-a', origins: ['meowmachine'] }],
      apex: [{ trackId: 1, folder: 'tracks_b/1-b', origins: ['apex'] }]
    })
    expect(records.get(1)?.folder).toBe('tracks_a/1-a')
    expect(warnings).toHaveLength(1)
  })

  it('marks local configs', () => {
    const record = merge({ probeHits: { '596': 'tracks_x/596-x-2026-full' }, localDirpaths: ['x/2026/full'] }).records.get(596)
    expect(record).toMatchObject({ dirpath: 'x/2026/full', origins: ['local', 'probe'] })
  })
})

describe('processTrack', () => {
  const cdnRecord = { trackId: 1, folder: 'tracks_a/1-a', origins: [] }
  const legacyRecord = { trackId: 1, origins: ['legacy' as const] }
  const layers = { svg: { active: ACTIVE, 'start-finish': MARKER }, errors: [] }

  it('calibrates a CDN track', () => {
    const result = processTrack({ record: cdnRecord, layers })
    expect(result.status).toBe('ok')
    expect(result.shape).toMatchObject({ path: PATH, direction: 1 })
  })

  it('keeps the shipped entry when the layer is missing', () => {
    const result = processTrack({ record: cdnRecord, layers: { svg: {}, errors: ['x'] }, previous: SHIPPED })
    expect(result).toMatchObject({ status: 'missing-layers', shape: SHIPPED })
  })

  it('measures shipped retired tracks again', () => {
    const previous = { ...SHIPPED, startFinishMarkup: MARKER.replace(/<\/?svg>/g, '') }
    const result = processTrack({ record: legacyRecord, previous })
    expect(result).toMatchObject({ status: 'legacy', shape: { path: PATH, direction: 1 } })
    expect(processTrack({ record: legacyRecord, previous: result.shape }).shape).toEqual(result.shape)
  })

  it('applies an override to a retired track', () => {
    const override = { direction: 1 as const, offset: 0.2, pathHash: pathHash(PATH) }
    const result = processTrack({ record: legacyRecord, previous: SHIPPED, override })
    expect(result).toMatchObject({ status: 'legacy', shape: { direction: 1, offset: 0.2 } })
  })

  it('measures retired tracks that were never shipped', () => {
    const result = processTrack({ record: legacyRecord, legacy: { activePath: PATH, startFinishSvg: MARKER } })
    expect(result).toMatchObject({ status: 'legacy', shape: { direction: 1 } })
    expect(processTrack({ record: legacyRecord, legacy: { activePath: PATH } }).status).toBe('review')
    expect(processTrack({ record: legacyRecord }).status).toBe('unresolved')
  })

  it('excludes tracks but keeps the drawing for the preview', () => {
    const result = processTrack({ record: { ...cdnRecord, excluded: true }, layers })
    expect(result.status).toBe('excluded')
    expect(result.shape).toBeDefined()
  })
})
