import { describe, expect, it } from 'vitest'
import { deriveFolderCandidates, folderToUrl, parseCdnUrl, slugFromDirpath, slugFromTrackName } from './folders'

const BASE = 'https://members-assets.iracing.com/public/track-maps'

describe('slugs', () => {
  it('come from the SDK name and from the folder path', () => {
    expect(slugFromTrackName('lemans full')).toBe('lemans-full')
    expect(slugFromDirpath('roadamerica\\2026\\full')).toBe('roadamerica-2026-full')
    expect(slugFromDirpath('Adelaide')).toBe('adelaide')
  })
})

describe('parseCdnUrl', () => {
  it('accepts folder and layer URLs', () => {
    expect(parseCdnUrl(`${BASE}/tracks_summit/8-summit-jefferson/`, 8)).toBe('tracks_summit/8-summit-jefferson')
    expect(parseCdnUrl(folderToUrl('tracks_summit/8-summit-jefferson', 'start-finish'))).toBe('tracks_summit/8-summit-jefferson')
  })

  it('rejects other hosts, wrong IDs and unusual characters', () => {
    expect(parseCdnUrl('https://example.com/public/track-maps/tracks_summit/8-summit-jefferson/', 8)).toBeNull()
    expect(parseCdnUrl(`${BASE}/tracks_summit/8-summit-jefferson/`, 9)).toBeNull()
    expect(parseCdnUrl(`${BASE}/tracks_summit/8-Summit-jefferson/`, 8)).toBeNull()
    expect(parseCdnUrl(`${BASE}/tracks_summit/../8-summit/`, 8)).toBeNull()
  })
})

describe('deriveFolderCandidates', () => {
  it('starts with the basic rule, then known families', () => {
    const knownFamilies = ['tracks_daytona_2011', 'tracks_daytona', 'tracks_monza', 'tracks_daytona_2011']
    expect(deriveFolderCandidates({ trackId: 26, slug: 'daytona-road', knownFamilies })).toEqual([
      'tracks_daytona/26-daytona-road',
      'tracks_daytona_2011/26-daytona-road',
      'tracks_daytona_road/26-daytona-road'
    ])
  })

  it('uses only the given family', () => {
    expect(deriveFolderCandidates({ trackId: 26, slug: 'daytona-road', family: 'tracks_x' })).toEqual(['tracks_x/26-daytona-road'])
  })
})
