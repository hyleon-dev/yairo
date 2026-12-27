import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from 'fs'
import { tmpdir } from 'os'
import { join } from 'path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { writeFileAtomic, writeFileAtomicSync } from './atomicFile'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'yairo-atomic-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

const writers = {
  sync: async (path: string, text: string) => writeFileAtomicSync(path, text, true),
  async: writeFileAtomic
}

describe.each(Object.entries(writers))('atomic write (%s)', (_name, write) => {
  it('creates the folder, replaces the file and leaves no temp file', async () => {
    const path = join(dir, 'sub', 'config.json')
    await write(path, 'old')
    await write(path, 'new')
    expect(readFileSync(path, 'utf-8')).toBe('new')
    expect(readdirSync(join(dir, 'sub'))).toEqual(['config.json'])
  })

  it('reports a failed write and removes the temp file', async () => {
    const path = join(dir, 'taken')
    mkdirSync(join(path, 'child'), { recursive: true })
    await expect(write(path, 'text')).rejects.toThrow()
    expect(readdirSync(dir)).toEqual(['taken'])
  })
})
