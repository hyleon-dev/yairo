import { describe, expect, it } from 'vitest'
import { configSuffix, emptyProbeCache, guessSlugs, runProbe, slugBase, type ProbeInput } from './probe'

function setup(online: string[], input: Partial<ProbeInput> = {}) {
  const asked: string[] = []
  const options: ProbeInput = {
    folders: new Map([
      [10, 'tracks_midohio/10-midohio-full'],
      [11, 'tracks_midohio/11-midohio-short']
    ]),
    otherIds: [],
    maxIndexId: 11,
    unknownSlugs: [],
    hints: [],
    localSlugs: [],
    deep: false,
    refresh: false,
    maxRequests: 2000,
    cache: emptyProbeCache(),
    exists: async (folder) => {
      asked.push(folder)
      return online.includes(folder)
    },
    concurrency: 4,
    now: () => '2026-01-01',
    ...input
  }
  return { asked, options }
}

describe('slug helpers', () => {
  it('split off the config', () => {
    expect(configSuffix('charlotte-2025-rallycrosslong-nojoker')).toBe('rallycrosslong-nojoker')
    expect(configSuffix('adelaide')).toBe('')
    expect(slugBase('midohio-2026-full')).toBe('midohio-2026')
    expect(slugBase('barber-2026')).toBe('barber-2026')
    expect(slugBase('lemans-full')).toBe('lemans')
  })

  it('guess the configs of the same track', () => {
    expect(guessSlugs('midohio-2026', ['midohio-full', 'monza-gp', 'midohio-2020-oval'])).toEqual([
      'midohio-2026',
      'midohio-2026-full',
      'midohio-2026-oval'
    ])
  })
})

describe('runProbe', () => {
  it('finds the ID of a local config', async () => {
    const { options } = setup(['tracks_road/14-road-2026'], { unknownSlugs: ['road-2026', 'nomap'] })
    const result = await runProbe(options)
    expect([...result.hits]).toEqual([[14, 'tracks_road/14-road-2026']])
    expect(result.unresolvedSlugs).toEqual(['nomap'])
    expect(options.cache.hits).toEqual({ '14': 'tracks_road/14-road-2026' })
  })

  it('finds configs from a hint and closes the gaps between hits', async () => {
    const online = ['tracks_midohio/12-midohio-2026-full', 'tracks_midohio/14-midohio-2026-short']
    const { options } = setup(online, { hints: ['midohio-2026'] })
    expect([...(await runProbe(options)).hits.keys()].sort()).toEqual([12, 14])

    // Without a hint, the free ID 13 is guessed from its neighbors.
    const gap = setup(['tracks_midohio/13-midohio-2026-short'], {
      folders: new Map([
        [10, 'tracks_midohio/10-midohio-full'],
        [11, 'tracks_midohio/11-midohio-short'],
        [12, 'tracks_midohio/12-midohio-2026-full'],
        [14, 'tracks_x/14-x']
      ])
    })
    expect([...(await runProbe(gap.options)).hits.keys()]).toEqual([13])
  })

  it('does not repeat misses until there is a higher ID', async () => {
    const first = setup([], { unknownSlugs: ['nomap'] })
    await runProbe(first.options)
    expect(first.asked).toHaveLength(40)

    const second = setup([], { unknownSlugs: ['nomap'], cache: first.options.cache })
    await runProbe(second.options)
    expect(second.asked).toHaveLength(0)

    const higher = setup([], { unknownSlugs: ['nomap'], cache: first.options.cache, otherIds: [12] })
    await runProbe(higher.options)
    expect(higher.asked.length).toBeGreaterThan(0)
  })

  it('stops after network errors and does not remember them as misses', async () => {
    const { options } = setup([], {
      unknownSlugs: ['nomap'],
      exists: async () => {
        throw new Error('offline')
      }
    })
    const result = await runProbe(options)
    expect(result.warnings.length).toBeLessThan(12)
    expect(options.cache.misses).toEqual({})
  })
})
