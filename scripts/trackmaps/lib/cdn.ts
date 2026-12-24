import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { folderToUrl, type Layer } from './folders'
import { readJson } from './sources'

const USER_AGENT = 'yairo-trackmap-builder'
export const CONCURRENCY = 4
const DOWNLOAD_TIMEOUT_MS = 15_000
const PROBE_TIMEOUT_MS = 8_000
const RETRIES = 2
const RETRY_DELAY_MS = 500
const MAX_SVG_BYTES = 2 * 1024 * 1024
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000
export const LAYERS: Layer[] = ['active', 'start-finish', 'turns']

const sleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms))

export async function mapLimit<T, R>(items: T[], limit: number, run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  const worker = async (): Promise<void> => {
    while (next < items.length) {
      const index = next++
      results[index] = await run(items[index])
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return results
}

interface HttpResult {
  status: number
  headers: Headers
  body: string
}

async function request(url: string, method: 'GET' | 'HEAD', headers: Record<string, string>): Promise<HttpResult> {
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(url, {
        method,
        headers: { 'User-Agent': USER_AGENT, ...headers },
        signal: AbortSignal.timeout(method === 'HEAD' ? PROBE_TIMEOUT_MS : DOWNLOAD_TIMEOUT_MS)
      })
      const body = await response.text()
      if (response.status < 500) return { status: response.status, headers: response.headers, body }
      if (attempt >= RETRIES) throw new Error(`HTTP ${response.status}`)
    } catch (error) {
      if (attempt >= RETRIES) throw new Error(`${url}: ${(error as Error).message}`)
    }
    await sleep(RETRY_DELAY_MS * 2 ** attempt)
  }
}

interface LayerMeta {
  etag?: string
  lastModified?: string
  fetchedAt: string
  sha1?: string
  // The CDN has no such layer.
  missing?: boolean
}

interface TrackMeta {
  folder: string
  layers: Partial<Record<Layer, LayerMeta>>
}

export interface TrackLayers {
  // Missing entry: the CDN does not have the layer, or it could not be loaded.
  svg: Partial<Record<Layer, string>>
  errors: string[]
}

export interface CdnOptions {
  cacheDir: string
  offline: boolean
  refresh: boolean
}

export class CdnClient {
  readonly requests = { downloaded: 0, notModified: 0, probed: 0 }

  constructor(private readonly options: CdnOptions) {}

  async loadLayers(trackId: number, folder: string): Promise<TrackLayers> {
    const dir = path.join(this.options.cacheDir, 'cdn', String(trackId))
    const metaFile = path.join(dir, 'meta.json')
    const cached = readJson<TrackMeta>(metaFile)
    const meta: TrackMeta = cached?.folder === folder ? cached : { folder, layers: {} }
    const result: TrackLayers = { svg: {}, errors: [] }
    let changed = false

    for (const layer of LAYERS) {
      const file = path.join(dir, `${layer}.svg`)
      const known = meta.layers[layer]
      const usable = known !== undefined && (known.missing === true || fs.existsSync(file))
      if (!this.options.offline && (!usable || this.isOld(known))) {
        try {
          const updated = await this.downloadLayer(folderToUrl(folder, layer), usable ? known : undefined, file)
          meta.layers[layer] = updated
          changed = true
        } catch (error) {
          result.errors.push(`${layer}.svg: ${(error as Error).message}`)
        }
      }
      const current = meta.layers[layer]
      if (current && !current.missing && fs.existsSync(file)) result.svg[layer] = fs.readFileSync(file, 'utf8')
    }
    if (changed) {
      fs.mkdirSync(dir, { recursive: true })
      fs.writeFileSync(metaFile, JSON.stringify(meta, null, 2), 'utf8')
    }
    return result
  }

  private isOld(meta: LayerMeta): boolean {
    return this.options.refresh || Date.now() - Date.parse(meta.fetchedAt) > MAX_AGE_MS
  }

  private async downloadLayer(url: string, known: LayerMeta | undefined, file: string): Promise<LayerMeta> {
    const response = await request(url, 'GET', conditionalHeaders(known))
    const fetchedAt = new Date().toISOString()
    if (response.status === 304 && known) {
      this.requests.notModified++
      return { ...known, fetchedAt }
    }
    this.requests.downloaded++
    // S3 answers 403 for files that do not exist.
    if (response.status === 403 || response.status === 404) return { fetchedAt, missing: true }
    if (response.status !== 200) throw new Error(`HTTP ${response.status}`)
    assertSvg(response)
    fs.mkdirSync(path.dirname(file), { recursive: true })
    fs.writeFileSync(file, response.body, 'utf8')
    return {
      etag: response.headers.get('etag') ?? undefined,
      lastModified: response.headers.get('last-modified') ?? undefined,
      fetchedAt,
      sha1: createHash('sha1').update(response.body).digest('hex')
    }
  }

  async folderExists(folder: string): Promise<boolean> {
    this.requests.probed++
    const { status } = await request(folderToUrl(folder, 'active'), 'HEAD', {})
    if (status === 200) return true
    if (status === 403 || status === 404) return false
    throw new Error(`${folder}: HTTP ${status}`)
  }

  // Text file with an ETag cache. Falls back to the cache when the network fails.
  async loadIndex(name: string, url: string): Promise<{ text?: string; warning?: string }> {
    const file = path.join(this.options.cacheDir, 'index-cache', `${name}.json`)
    const metaFile = path.join(this.options.cacheDir, 'index-cache', `${name}.meta.json`)
    const cachedText = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : undefined
    if (this.options.offline) {
      return cachedText ? { text: cachedText } : { warning: `${name} index: not cached, skipped (offline)` }
    }
    try {
      const response = await request(url, 'GET', cachedText ? conditionalHeaders(readJson<LayerMeta>(metaFile)) : {})
      if (response.status === 304) return { text: cachedText }
      if (response.status !== 200) throw new Error(`HTTP ${response.status}`)
      JSON.parse(response.body.replace(/^\uFEFF/, ''))
      fs.mkdirSync(path.dirname(file), { recursive: true })
      fs.writeFileSync(file, response.body, 'utf8')
      const meta: LayerMeta = { etag: response.headers.get('etag') ?? undefined, fetchedAt: new Date().toISOString() }
      fs.writeFileSync(metaFile, JSON.stringify(meta, null, 2), 'utf8')
      return { text: response.body }
    } catch (error) {
      const suffix = cachedText ? 'using the cached copy' : 'skipped'
      return { text: cachedText, warning: `${name} index: ${(error as Error).message}, ${suffix}` }
    }
  }
}

function conditionalHeaders(meta: LayerMeta | undefined): Record<string, string> {
  return {
    ...(meta?.etag ? { 'If-None-Match': meta.etag } : {}),
    ...(meta?.lastModified ? { 'If-Modified-Since': meta.lastModified } : {})
  }
}

function assertSvg({ headers, body }: HttpResult): void {
  if (!headers.get('content-type')?.includes('svg')) throw new Error(`unexpected type ${headers.get('content-type')}`)
  if (body.length > MAX_SVG_BYTES) throw new Error('file is too large')
  if (!/^\uFEFF?\s*<(\?xml|svg|!--|!DOCTYPE)/i.test(body)) throw new Error('content is not an SVG')
}
