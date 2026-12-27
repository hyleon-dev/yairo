import { mkdtempSync, readdirSync, rmSync, writeFileSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { imageExtension, SetupCoverStore } from './setupCover'

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2])
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2])
const WEBP = Buffer.from('RIFF\x01\x02\x03\x04WEBPVP8 ', 'latin1')

describe('imageExtension', () => {
  it('knows the supported formats', () => {
    expect([PNG, JPG, WEBP].map(imageExtension)).toEqual(['png', 'jpg', 'webp'])
  })

  it('rejects other content', () => {
    expect(imageExtension(Buffer.from('<svg></svg>'))).toBeNull()
    expect(imageExtension(Buffer.from('RIFF\x01\x02\x03\x04WAVE', 'latin1'))).toBeNull()
    expect(imageExtension(Buffer.alloc(0))).toBeNull()
  })
})

describe('SetupCoverStore', () => {
  let root: string
  let store: SetupCoverStore
  const source = (name: string, data: Buffer): string => {
    writeFileSync(join(root, name), data)
    return join(root, name)
  }

  beforeEach(() => {
    root = mkdtempSync(join(tmpdir(), 'yairo-cover-'))
    store = new SetupCoverStore(join(root, 'cover'))
  })
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  it('has no image at first', () => {
    expect(store.state()).toEqual({ customImage: null })
  })

  it('replaces the old image and removes it on reset', () => {
    expect(store.setImage(source('a.png', PNG))).toBeNull()
    expect(store.state().customImage).toMatch(/^\/setup-cover-image\/custom\.png\?v=\d+$/)
    // The content counts, not the file name.
    expect(store.setImage(source('b.png', WEBP))).toBeNull()
    expect(readdirSync(join(root, 'cover'))).toEqual(['custom.webp'])
    store.reset()
    expect(store.state()).toEqual({ customImage: null })
  })

  it('keeps the old image when the new file is not usable', () => {
    store.setImage(source('a.png', PNG))
    const before = store.state()
    expect(store.setImage(source('text.png', Buffer.from('text')))).toBe('not-an-image')
    expect(store.setImage(source('big.png', Buffer.alloc(20 * 1024 * 1024 + 1)))).toBe('too-large')
    expect(store.state()).toEqual(before)
  })

  it('only gives paths of its own images', () => {
    expect(store.filePath('custom.png')).toBe(join(root, 'cover', 'custom.png'))
    expect(store.filePath('../config.json')).toBeNull()
    expect(store.filePath('custom.png.tmp')).toBeNull()
  })
})
