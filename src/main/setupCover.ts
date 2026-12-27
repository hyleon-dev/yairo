import { mkdirSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { SetupCoverImageError, SetupCoverState } from '../shared/types'

export const SETUP_COVER_IMAGE_ROUTE = '/setup-cover-image/'
const MAX_IMAGE_BYTES = 20 * 1024 * 1024
const FILE_PATTERN = /^custom\.(png|jpg|webp)$/

// From the file content, the name can be wrong.
export function imageExtension(data: Buffer): 'png' | 'jpg' | 'webp' | null {
  if (data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'jpg'
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'webp'
  return null
}

// The user's own image for the setup cover. A copy, so the original file can be moved or deleted.
export class SetupCoverStore {
  constructor(private readonly dir: string) {}

  state(): SetupCoverState {
    const file = this.currentFile()
    // A new image gets a new URL, so the browser never shows the old one from its cache.
    return { customImage: file ? `${SETUP_COVER_IMAGE_ROUTE}${file.name}?v=${file.version}` : null }
  }

  filePath(name: string): string | null {
    return FILE_PATTERN.test(name) ? join(this.dir, name) : null
  }

  setImage(source: string): SetupCoverImageError | null {
    try {
      if (statSync(source).size > MAX_IMAGE_BYTES) return 'too-large'
      const data = readFileSync(source)
      const extension = imageExtension(data)
      if (!extension) return 'not-an-image'
      const name = `custom.${extension}`
      const temporary = join(this.dir, `${name}.tmp`)
      mkdirSync(this.dir, { recursive: true })
      writeFileSync(temporary, data)
      renameSync(temporary, join(this.dir, name))
      this.removeImages(name)
      return null
    } catch (err) {
      console.error('setup cover image could not be saved:', err)
      return 'failed'
    }
  }

  reset(): void {
    this.removeImages(null)
  }

  private removeImages(keep: string | null): void {
    for (const name of this.imageNames()) {
      if (name !== keep) rmSync(join(this.dir, name), { force: true })
    }
  }

  private imageNames(): string[] {
    try {
      return readdirSync(this.dir).filter((name) => FILE_PATTERN.test(name))
    } catch {
      return []
    }
  }

  private currentFile(): { name: string; version: number } | null {
    const files = this.imageNames().map((name) => ({ name, version: Math.round(statSync(join(this.dir, name)).mtimeMs) }))
    return files.sort((a, b) => b.version - a.version)[0] ?? null
  }
}
