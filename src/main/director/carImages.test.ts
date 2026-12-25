import { existsSync, mkdtempSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { CarImages, carPaintFiles, imageFileName, renderPath } from './carImages'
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

describe('paint files and names', () => {
  it('looks for the team paint first in team races', () => {
    expect(carPaintFiles('P', { ...appearance, teamId: 77 })).toEqual([
      { path: join('P', 'stockcars chevycamarozl12022', 'car_team_77.tga'), owner: 'team_77' },
      { path: join('P', 'stockcars chevycamarozl12022', 'car_437292.tga'), owner: '437292' }
    ])
  })

  it('gives a new name for a changed paint file only', () => {
    const path = renderPath('car', appearance, null)
    const name = (paint: { size: number; mtimeMs: number } | null) => imageFileName('437292', 'car', path, paint)
    expect(name(null)).toBe(name(null))
    expect(name({ size: 10, mtimeMs: 1 })).not.toBe(name({ size: 10, mtimeMs: 2 }))
    expect(name(null)).toMatch(/^437292_CAR_[0-9a-f]{32}\.png$/)
    expect(imageFileName('team_77', 'helmet', path, null)).toMatch(/^team_77_HELMET_[0-9a-f]{32}\.png$/)
  })
})

describe('CarImages', () => {
  let dir = ''
  afterEach(() => {
    if (dir) rmSync(dir, { recursive: true, force: true })
  })

  function setup(paintFile: string) {
    dir = mkdtempSync(join(tmpdir(), 'car-images-'))
    const paintDir = join(dir, 'paint')
    const cacheDir = join(dir, 'cache')
    mkdirSync(join(paintDir, appearance.carPath), { recursive: true })
    writeFileSync(join(paintDir, appearance.carPath, paintFile), 'tga')
    const fetch = vi.fn(async (_path: string) => Buffer.from('\x89PNG'))
    const images = new CarImages(cacheDir, paintDir, fetch)
    images.start()
    return { images, fetch, cacheDir }
  }

  it('renders once, caches on disk and serves only its own names', async () => {
    const { images, fetch } = setup('car_437292.tga')
    images.setAppearance([appearance])
    expect(images.get(1)).toEqual({ car: null, helmet: null })
    await vi.waitFor(() => expect(images.get(1)?.car).toMatch(/^\/director-cache\/437292_CAR_[0-9a-f]{32}\.png\?v=\d+$/))
    expect(images.get(1)?.helmet).toMatch(/\/437292_HELMET_[0-9a-f]{32}\.png\?v=\d+$/)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls.some(([path]) => String(path).includes('carCustPaint'))).toBe(true)

    images.setAppearance([appearance])
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(images.filePath('../config.json')).toBeNull()
    expect(images.filePath('437292_CAR_/../../config.json')).toBeNull()
    images.stop()
  })

  it('names the car after the team if it has a team paint', async () => {
    const { images } = setup('car_team_77.tga')
    images.setAppearance([{ ...appearance, teamId: 77 }])
    await vi.waitFor(() => expect(images.get(1)?.car).toMatch(/\/team_77_CAR_[0-9a-f]{32}\.png/))
    expect(images.get(1)?.helmet).toMatch(/\/437292_HELMET_/)
    images.stop()
  })

  it('clears the cache and renders the current cars again', async () => {
    const { images, fetch, cacheDir } = setup('car_437292.tga')
    const oldName = `${'a'.repeat(32)}.png`
    writeFileSync(join(cacheDir, oldName), 'png')
    writeFileSync(join(cacheDir, 'notes.txt'), 'text')
    images.setAppearance([appearance])
    await vi.waitFor(() => expect(images.get(1)?.helmet).not.toBeNull())

    images.clearCache()
    expect(images.get(1)).toEqual({ car: null, helmet: null })
    expect(readdirSync(cacheDir)).toEqual(['notes.txt'])
    await vi.waitFor(() => expect(images.get(1)?.helmet).not.toBeNull())
    expect(fetch).toHaveBeenCalledTimes(4)
    images.stop()
  })

  it('creates a deleted cache folder again', () => {
    const { images, cacheDir } = setup('car_437292.tga')
    rmSync(cacheDir, { recursive: true })
    expect(existsSync(images.folder())).toBe(true)
    images.stop()
  })
})
