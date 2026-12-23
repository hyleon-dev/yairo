import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CarImages, carPaintPaths, imageKey, renderPath } from './carImages'
import type { CarAppearanceEntry } from '../simWorkerMessages'

// Values from a live NASCAR session.
const appearance: CarAppearanceEntry = {
  carIdx: 1,
  userId: 437292,
  teamId: 0,
  carPath: 'stockcars chevycamarozl12022',
  carDesign: '9,ff2929,000000,000000.000000',
  numberDesign: '35,3,ffffff,942a2a,000000',
  helmetDesign: '56,000000,f65302,9b9b9b',
  number: 2,
  sponsors: [8, 72]
}

function query(path: string): Record<string, string> {
  return Object.fromEntries(new URL(path, 'http://x').searchParams)
}

describe('renderPath', () => {
  it('maps the design strings to the car render parameters', () => {
    const path = renderPath('car', appearance, null)
    expect(path.startsWith('/pk_car.png?')).toBe(true)
    expect(query(path)).toEqual({
      size: '2',
      carPath: 'stockcars\\chevycamarozl12022',
      carPat: '9',
      carCol: 'ff2929,000000,000000.000000',
      numPat: '35',
      numSlnt: '3',
      numCol: 'ffffff,942a2a,000000',
      number: '2',
      sponsors: '8,72'
    })
  })

  it('adds the custom paint and builds the helmet request', () => {
    expect(query(renderPath('car', appearance, 'C:\\paint\\car_437292.tga')).carCustPaint).toBe('C:\\paint\\car_437292.tga')
    const helmet = renderPath('helmet', appearance, 'C:\\paint\\helmet_437292.tga')
    expect(helmet.startsWith('/pk_helmet.png?')).toBe(true)
    expect(query(helmet)).toEqual({
      size: '2',
      hlmtPat: '56',
      hlmtCol: '000000,f65302,9b9b9b',
      hlmtCustPaint: 'C:\\paint\\helmet_437292.tga'
    })
  })
})

describe('paint files and keys', () => {
  it('looks for the team paint first in team races', () => {
    expect(carPaintPaths('P', { ...appearance, teamId: 77 })).toEqual([
      join('P', 'stockcars chevycamarozl12022', 'car_team_77.tga'),
      join('P', 'stockcars chevycamarozl12022', 'car_437292.tga')
    ])
  })

  it('gives a new key for a changed paint file only', () => {
    const path = renderPath('car', appearance, null)
    expect(imageKey(path, null)).toBe(imageKey(path, null))
    expect(imageKey(path, { size: 10, mtimeMs: 1 })).not.toBe(imageKey(path, { size: 10, mtimeMs: 2 }))
    expect(imageKey(path, null)).toMatch(/^[0-9a-f]{32}$/)
  })
})

describe('CarImages', () => {
  let dir = ''
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  it('renders once, caches on disk and serves only hash names', async () => {
    dir = mkdtempSync(join(tmpdir(), 'car-images-'))
    const paintDir = join(dir, 'paint')
    mkdirSync(join(paintDir, appearance.carPath), { recursive: true })
    writeFileSync(join(paintDir, appearance.carPath, 'car_437292.tga'), 'tga')
    const fetch = vi.fn(async (_path: string) => Buffer.from('\x89PNG'))
    const images = new CarImages(join(dir, 'cache'), paintDir, fetch)
    images.start()
    images.setAppearance([appearance])
    expect(images.get(1)).toEqual({ car: null, helmet: null })
    await vi.waitFor(() => expect(images.get(1)?.car).toMatch(/^\/director-cache\/[0-9a-f]{32}\.png$/))
    expect(images.get(1)?.helmet).toMatch(/\.png$/)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls.some(([path]) => String(path).includes('carCustPaint'))).toBe(true)

    images.setAppearance([appearance])
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(images.filePath('../config.json')).toBeNull()
    images.stop()
  })
})
