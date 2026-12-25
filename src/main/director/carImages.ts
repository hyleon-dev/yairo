import { createHash } from 'crypto'
import { get } from 'http'
import { existsSync, mkdirSync, readdirSync, statSync, unlinkSync, utimesSync, writeFileSync } from 'fs'
import { join } from 'path'
import type { CarAppearance } from '../sim/snapshot'
import type { CarAppearanceEntry } from '../simWorkerMessages'

// Local render server of the iRacing service (undocumented, car-helmet-images.md).
const RENDER_URL = 'http://127.0.0.1:32034'
const RENDER_TIMEOUT_MS = 10_000
// Biggest size the server renders: car 508x272, helmet 316x316.
const RENDER_SIZE = 2
const PARALLEL_FETCHES = 2
// Trading Paints downloads paints during the session.
const PAINT_CHECK_MS = 30_000
const CACHE_DAYS = 30
// Not again for this run after a failed render.
const RETRY_MS = 5 * 60_000
export const IMAGE_CACHE_ROUTE = '/director-cache/'
// "<userId>_CAR_<hash>.png" or "team_<teamId>_CAR_<hash>.png". Older versions used the hash only.
export const IMAGE_FILE_PATTERN = /^(?:(?:team_)?-?\d+_[A-Z]+_)?[0-9a-f]{32}\.png$/

export type ImageKind = 'car' | 'helmet'

export interface CarImageUrls {
  car: string | null
  helmet: string | null
}

// "<pattern>,<color1>,<color2>,..." The server ignores extra parts like ".000000" or ";000000".
function splitDesign(design: string): { pattern: string; colors: string } {
  const comma = design.indexOf(',')
  return comma < 0 ? { pattern: design, colors: '' } : { pattern: design.slice(0, comma), colors: design.slice(comma + 1) }
}

interface PaintFile {
  path: string
  // First part of the image name.
  owner: string
}

export function carPaintFiles(paintDir: string, appearance: CarAppearance): PaintFile[] {
  const dir = join(paintDir, appearance.carPath)
  const own = { path: join(dir, `car_${appearance.userId}.tga`), owner: String(appearance.userId) }
  if (appearance.teamId <= 0) return [own]
  return [{ path: join(dir, `car_team_${appearance.teamId}.tga`), owner: `team_${appearance.teamId}` }, own]
}

export function helmetPaintFile(paintDir: string, appearance: CarAppearance): PaintFile {
  return { path: join(paintDir, `helmet_${appearance.userId}.tga`), owner: String(appearance.userId) }
}

// Path and query of the render request. customPaint = TGA from Trading Paints, null = design colors.
export function renderPath(kind: ImageKind, appearance: CarAppearance, customPaint: string | null): string {
  const params = new URLSearchParams({ size: String(RENDER_SIZE) })
  if (kind === 'car') {
    const car = splitDesign(appearance.carDesign)
    const number = appearance.numberDesign.split(',')
    // The server wants a backslash where the YAML has a space.
    params.set('carPath', appearance.carPath.replace(/ /g, '\\'))
    params.set('carPat', car.pattern)
    params.set('carCol', car.colors)
    params.set('numPat', number[0] ?? '0')
    params.set('numSlnt', number[1] ?? '0')
    params.set('numCol', number.slice(2).join(','))
    params.set('number', String(appearance.number))
    params.set('sponsors', appearance.sponsors.join(','))
    if (customPaint) params.set('carCustPaint', customPaint)
    return `/pk_car.png?${params}`
  }
  const helmet = splitDesign(appearance.helmetDesign)
  params.set('hlmtPat', helmet.pattern)
  params.set('hlmtCol', helmet.colors)
  if (customPaint) params.set('hlmtCustPaint', customPaint)
  return `/pk_helmet.png?${params}`
}

// A new or changed paint file gives a new hash, so the image is rendered again.
export function imageFileName(
  owner: string,
  kind: ImageKind,
  path: string,
  paint: { size: number; mtimeMs: number } | null
): string {
  const paintPart = paint ? `${paint.size}:${Math.round(paint.mtimeMs)}` : ''
  const hash = createHash('sha256').update(`${path}|${paintPart}`).digest('hex').slice(0, 32)
  return `${owner}_${kind.toUpperCase()}_${hash}.png`
}

function fetchRender(path: string): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const req = get(RENDER_URL + path, { timeout: RENDER_TIMEOUT_MS }, (res) => {
      const chunks: Buffer[] = []
      res.on('data', (chunk: Buffer) => chunks.push(chunk))
      res.on('end', () => {
        const body = Buffer.concat(chunks)
        if (res.statusCode === 200 && body.subarray(1, 4).toString() === 'PNG') resolve(body)
        else reject(new Error(`render answered ${res.statusCode}`))
      })
    })
    req.on('timeout', () => req.destroy(new Error('render timeout')))
    req.on('error', reject)
  })
}

interface Job {
  file: string
  path: string
}

export class CarImages {
  private appearance: CarAppearanceEntry[] = []
  private urls = new Map<number, CarImageUrls>()
  private queue: Job[] = []
  private running = new Set<string>()
  private failedAt = new Map<string, number>()
  private touched = new Set<string>()
  private readonly createdAt = Date.now()
  private renderedAt = new Map<string, number>()
  private paintTimer: NodeJS.Timeout | null = null

  constructor(
    private readonly cacheDir: string,
    private readonly paintDir: string,
    private readonly fetch: (path: string) => Promise<Buffer> = fetchRender
  ) {}

  start(): void {
    this.prune()
    this.paintTimer ??= setInterval(() => this.resolveAll(), PAINT_CHECK_MS)
  }

  stop(): void {
    if (this.paintTimer) clearInterval(this.paintTimer)
    this.paintTimer = null
    this.queue = []
  }

  // Created again if the user deleted it.
  folder(): string {
    mkdirSync(this.cacheDir, { recursive: true })
    return this.cacheDir
  }

  // Images of the current cars are rendered again right away.
  clearCache(): void {
    this.removeFiles(() => true)
    this.failedAt.clear()
    this.touched.clear()
    this.resolveAll()
  }

  setAppearance(entries: CarAppearanceEntry[]): void {
    this.appearance = entries
    this.resolveAll()
  }

  get(carIdx: number): CarImageUrls | undefined {
    return this.urls.get(carIdx)
  }

  filePath(file: string): string | null {
    return IMAGE_FILE_PATTERN.test(file) ? join(this.cacheDir, file) : null
  }

  private resolveAll(): void {
    const urls = new Map<number, CarImageUrls>()
    for (const entry of this.appearance) {
      urls.set(entry.carIdx, {
        car: this.resolve('car', entry, carPaintFiles(this.paintDir, entry)),
        helmet: this.resolve('helmet', entry, [helmetPaintFile(this.paintDir, entry)])
      })
    }
    this.urls = urls
    this.pump()
  }

  // URL of the cached image, null while it is rendered or if it failed.
  private resolve(kind: ImageKind, appearance: CarAppearance, paints: PaintFile[]): string | null {
    let paint: (PaintFile & { size: number; mtimeMs: number }) | null = null
    for (const candidate of paints) {
      try {
        const stat = statSync(candidate.path)
        paint = { ...candidate, size: stat.size, mtimeMs: stat.mtimeMs }
        break
      } catch {
        // No custom paint for this driver.
      }
    }
    const path = renderPath(kind, appearance, paint?.path ?? null)
    const file = imageFileName(paint?.owner ?? String(appearance.userId), kind, path, paint)
    if (existsSync(join(this.cacheDir, file))) {
      this.touch(file)
      // Browsers and OBS keep the image per URL, so a new render needs a new one.
      return `${IMAGE_CACHE_ROUTE}${file}?v=${this.renderedAt.get(file) ?? this.createdAt}`
    }
    const failedAt = this.failedAt.get(file)
    if (failedAt === undefined || Date.now() - failedAt > RETRY_MS) {
      if (!this.running.has(file) && !this.queue.some((job) => job.file === file)) this.queue.push({ file, path })
    }
    return null
  }

  private pump(): void {
    while (this.running.size < PARALLEL_FETCHES && this.queue.length > 0) {
      const job = this.queue.shift()!
      this.running.add(job.file)
      this.fetch(job.path)
        .then((png) => {
          writeFileSync(join(this.cacheDir, job.file), png)
          this.renderedAt.set(job.file, Date.now())
          this.failedAt.delete(job.file)
        })
        .catch((error: Error) => {
          this.failedAt.set(job.file, Date.now())
          console.warn(`[car images] ${error.message}`)
        })
        .finally(() => {
          this.running.delete(job.file)
          if (this.queue.length === 0 && this.running.size === 0) this.resolveAll()
          else this.pump()
        })
    }
  }

  // The file date marks the last use, for prune().
  private touch(file: string): void {
    if (this.touched.has(file)) return
    this.touched.add(file)
    try {
      const now = new Date()
      utimesSync(join(this.cacheDir, file), now, now)
    } catch {
      // Not important.
    }
  }

  private prune(): void {
    const limit = Date.now() - CACHE_DAYS * 24 * 3600_000
    this.removeFiles((path) => statSync(path).mtimeMs < limit)
  }

  private removeFiles(shouldRemove: (path: string) => boolean): void {
    const folder = this.folder()
    for (const file of readdirSync(folder)) {
      if (!IMAGE_FILE_PATTERN.test(file)) continue
      const path = join(folder, file)
      try {
        if (shouldRemove(path)) unlinkSync(path)
      } catch {
        // Gone already.
      }
    }
  }
}
