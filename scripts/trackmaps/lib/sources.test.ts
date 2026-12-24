import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { parseManualFile, parseMeowmachineIndex, parseOverrideFile, repairMojibake, scanLocalConfigs } from './sources'

const BASE = 'https://members-assets.iracing.com/public/track-maps'
const created: string[] = []

afterEach(() => {
  for (const dir of created.splice(0)) fs.rmSync(dir, { recursive: true })
})

describe('scanLocalConfigs', () => {
  it('finds the deepest folders with their own .dat file', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'yairo-tracks-'))
    created.push(root)
    for (const file of [
      'roadamerica/2026/2026.dat',
      'roadamerica/2026/full/full.dat',
      'roadamerica/2026/Bend/bend.dat',
      'barber/2026/2026.dat',
      'adelaide/adelaide.dat',
      'shared/textures/other.dat'
    ]) {
      fs.mkdirSync(path.join(root, path.dirname(file)), { recursive: true })
      fs.writeFileSync(path.join(root, file), '')
    }
    expect(scanLocalConfigs(root)).toEqual(['adelaide', 'barber/2026', 'roadamerica/2026/bend', 'roadamerica/2026/full'])
  })
})

describe('parseMeowmachineIndex', () => {
  it('handles the BOM, broken names and foreign URLs', () => {
    const index = {
      tracks: [
        {
          track_name: 'AutÃ³dromo',
          configurations: [
            { track_id: 5, track_dirpath: 'a\\full', svg_folder_url: `${BASE}/tracks_a/5-a-full`, config_name: 'Full' },
            { track_id: 6, svg_folder_url: 'https://example.com/tracks_a/6-a-x' }
          ]
        }
      ]
    }
    const { records, warnings } = parseMeowmachineIndex(`\uFEFF${JSON.stringify(index)}`)
    expect(records).toEqual([
      { trackId: 5, folder: 'tracks_a/5-a-full', dirpath: 'a/full', name: 'Autódromo', config: 'Full', origins: ['meowmachine'] }
    ])
    expect(warnings).toHaveLength(1)
  })

  it('does not touch correct names', () => {
    expect(repairMojibake('Nürburgring')).toBe('Nürburgring')
  })
})

describe('parseManualFile', () => {
  it('accepts every kind of location', () => {
    const { records, warnings } = parseManualFile({
      tracks: {
        '1': { trackName: 'lemans full' },
        '2': { dirpath: 'midohio\\2026\\full', family: 'tracks_x' },
        '3': { url: `${BASE}/tracks_a/3-a/` },
        '4': { exclude: true }
      }
    })
    expect(warnings).toEqual([])
    expect(records).toMatchObject([
      { trackId: 1, slug: 'lemans-full', dirpath: 'lemans/full' },
      { trackId: 2, slug: 'midohio-2026-full', family: 'tracks_x' },
      { trackId: 3, folder: 'tracks_a/3-a' },
      { trackId: 4, excluded: true }
    ])
  })

  it('reports bad entries and keeps the others', () => {
    const { records, warnings } = parseManualFile({
      tracks: { x: { trackName: 'a' }, '1': {}, '2': { folder: 'tracks_a/3-a' }, '3': { trackName: 'a' } }
    })
    expect(records.map((r) => r.trackId)).toEqual([3])
    expect(warnings).toHaveLength(3)
  })
})

describe('parseOverrideFile', () => {
  it('drops values out of range', () => {
    const { file, warnings } = parseOverrideFile({ tracks: { '1': { offset: 2 }, '2': { direction: 1 } } })
    expect(Object.keys(file.tracks)).toEqual(['2'])
    expect(warnings).toHaveLength(1)
  })
})
