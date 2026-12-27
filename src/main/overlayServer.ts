import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'http'
import { readFile } from 'fs/promises'
import { extname, resolve, sep } from 'path'
import { WebSocketServer, type WebSocket } from 'ws'
import { is } from './utils'
import type { ApiResponse } from './api'
import { DIRECTOR_CHANNEL_PREFIX, IPC, OVERLAY_SERVER_PORT, WS_SCOPE_PARAM, type WsScope } from '../shared/types'
import { IMAGE_CACHE_ROUTE } from './director/carImages'
import { SETUP_COVER_IMAGE_ROUTE } from './setupCover'

const PORT = OVERLAY_SERVER_PORT

export type ApiHandler = (method: string, url: URL, body: string) => ApiResponse | null

const API_BODY_LIMIT = 64 * 1024

// null = too large. Reads to the end anyway, so the answer still gets through.
async function readBody(req: IncomingMessage): Promise<string | null> {
  const chunks: Buffer[] = []
  let size = 0
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length
    if (size <= API_BODY_LIMIT) chunks.push(chunk)
  }
  return size > API_BODY_LIMIT ? null : Buffer.concat(chunks).toString('utf8')
}

// Browsers send an Origin header, tools like Companion or curl do not.
// Blocks other web pages from calling the API or reading the live data through the user's browser.
function isForeignOrigin(req: IncomingMessage): boolean {
  const origin = req.headers.origin
  return origin !== undefined && origin !== `http://127.0.0.1:${PORT}` && origin !== `http://localhost:${PORT}`
}

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff'
}

// Static files live in the built renderer bundle, relative to this file
// after the build (out/main/overlayServer.js -> out/renderer).
const RENDERER_DIST_DIR = resolve(__dirname, '../renderer')

// 'all' for clients without a scope. 'none' for the Vite HMR client, which in dev mode
// also connects here (the page comes through our proxy) but needs none of our data.
type ClientScope = 'all' | WsScope | 'none'

function clientScope(req: IncomingMessage): ClientScope {
  if (req.headers['sec-websocket-protocol']?.includes('vite-hmr')) return 'none'
  const scope = new URL(req.url ?? '/', 'http://127.0.0.1').searchParams.get(WS_SCOPE_PARAM)
  return scope === 'overlay' || scope === 'director' || scope === 'setup' ? scope : 'all'
}

function wantsChannel(scope: ClientScope, channel: string): boolean {
  if (scope === 'all') return true
  if (scope === 'none') return false
  // The config holds the accent color.
  if (scope === 'setup') return channel === IPC.SETUP_VISIBLE || channel === IPC.SETUP_COVER || channel === IPC.CONFIG_UPDATED
  return channel.startsWith(DIRECTOR_CHANNEL_PREFIX) === (scope === 'director')
}

// Makes every overlay reachable at http://127.0.0.1:<PORT>/overlays/<id>,
// e.g. as an OBS browser source or for debugging in a normal browser.
// There is no window.overlayApi (Electron contextBridge) there,
// so we also mirror the same events via WebSocket on the same host/port
// (see useOverlayBridge.ts in the renderer).
export class OverlayServer {
  private server = createServer((req, res) => {
    void this.handleRequest(req, res)
  })
  private wss = new WebSocketServer({ server: this.server, verifyClient: (info: { req: IncomingMessage }) => !isForeignOrigin(info.req) })
  private clients = new Map<WebSocket, ClientScope>()
  private snapshot = new Map<string, unknown>()
  private apiHandler: ApiHandler | null = null
  // Route -> file path for a file name, null for a name that is not allowed.
  private imageRoutes = new Map<string, (file: string) => string | null>()

  setApiHandler(handler: ApiHandler): void {
    this.apiHandler = handler
  }

  // Rendered car and helmet images.
  setImageFiles(lookup: (file: string) => string | null): void {
    this.imageRoutes.set(IMAGE_CACHE_ROUTE, lookup)
  }

  setSetupCoverFiles(lookup: (file: string) => string | null): void {
    this.imageRoutes.set(SETUP_COVER_IMAGE_ROUTE, lookup)
  }

  start(): void {
    this.wss.on('connection', (socket, req) => {
      const scope = clientScope(req)
      this.clients.set(socket, scope)
      // Send last known state immediately, so late-connecting clients
      // don't have to wait for next telemetry tick.
      for (const [channel, payload] of this.snapshot) {
        if (wantsChannel(scope, channel)) socket.send(JSON.stringify({ channel, payload }))
      }
      socket.on('close', () => this.clients.delete(socket))
    })

    this.server.listen(PORT, '127.0.0.1', () => {
      console.log(`[overlay-server] running at http://127.0.0.1:${PORT} (e.g. /overlays/standings)`)
    })
  }

  stop(): void {
    for (const client of this.clients.keys()) client.close()
    this.wss.close()
    this.server.close()
  }

  broadcast(channel: string, payload: unknown): void {
    this.snapshot.set(channel, payload)
    let message: string | null = null
    for (const [client, scope] of this.clients) {
      if (client.readyState !== client.OPEN || !wantsChannel(scope, channel)) continue
      message ??= JSON.stringify({ channel, payload })
      client.send(message)
    }
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`)

    if (url.pathname.startsWith('/api/')) {
      const result = await this.handleApi(req, url)
      res.writeHead(result.status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(result.body))
      return
    }

    if (/^\/overlays\/setup-cover\/?$/.test(url.pathname)) {
      res.writeHead(302, { Location: '/setup-cover/index.html' })
      res.end()
      return
    }

    // Short memorable URL for OBS/debugging: /overlays/<id> -> redirects to
    // the actual overlay page with ?overlay=<id> (the same page the Electron
    // overlay windows load).
    const overlayMatch = url.pathname.match(/^\/overlays\/([\w-]+)\/?$/)
    if (overlayMatch) {
      res.writeHead(302, { Location: `/overlay/index.html?overlay=${overlayMatch[1]}` })
      res.end()
      return
    }

    // TV director scenes: /director/scene/<scene> -> broadcast page with all graphics.
    const sceneMatch = url.pathname.match(/^\/director\/scene\/([\w-]+)\/?$/)
    if (sceneMatch) {
      res.writeHead(302, { Location: `/broadcast/index.html?${new URLSearchParams({ scene: sceneMatch[1] })}` })
      res.end()
      return
    }

    // TV director graphics: /director/<graphic> -> broadcast page.
    const graphicMatch = url.pathname.match(/^\/director\/([\w-]+)\/?$/)
    if (graphicMatch) {
      res.writeHead(302, { Location: `/broadcast/index.html?${new URLSearchParams({ graphic: graphicMatch[1] })}` })
      res.end()
      return
    }

    for (const [route, lookup] of this.imageRoutes) {
      if (!url.pathname.startsWith(route)) continue
      await this.serveImage(lookup(url.pathname.slice(route.length)), res)
      return
    }

    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
      this.proxyToDevServer(req, res)
      return
    }

    await this.serveStatic(url.pathname, res)
  }

  private async handleApi(req: IncomingMessage, url: URL): Promise<ApiResponse> {
    const failed = (status: number, error: string): ApiResponse => ({ status, body: { ok: false, error } })
    if (isForeignOrigin(req)) return failed(403, 'foreign origin')
    let body: string | null
    try {
      body = await readBody(req)
    } catch {
      return failed(400, 'request aborted')
    }
    if (body === null) return failed(413, 'body too large')
    return this.apiHandler?.(req.method ?? 'GET', url, body) ?? failed(404, 'not found')
  }

  // Nothing is prebuilt in dev mode. electron-vite's Vite dev server
  // already serves renderer files live over HTTP. We just pass the request through.
  private proxyToDevServer(req: IncomingMessage, res: ServerResponse): void {
    const target = new URL(req.url ?? '/', process.env['ELECTRON_RENDERER_URL'])
    const proxyReq = httpRequest(target, { method: req.method, headers: req.headers }, (proxyRes) => {
      res.writeHead(proxyRes.statusCode ?? 502, proxyRes.headers)
      proxyRes.pipe(res)
    })
    proxyReq.on('error', () => {
      res.writeHead(502)
      res.end('Dev server unreachable')
    })
    req.pipe(proxyReq)
  }

  private async serveImage(path: string | null, res: ServerResponse): Promise<void> {
    try {
      if (!path) throw new Error('not allowed')
      const data = await readFile(path)
      // A new render gets a new URL (?v=), so the answer never changes.
      res.writeHead(200, { 'Content-Type': MIME_TYPES[extname(path)] ?? 'application/octet-stream', 'Cache-Control': 'public, max-age=31536000, immutable' })
      res.end(data)
    } catch {
      res.writeHead(404)
      res.end('Not found')
    }
  }

  private async serveStatic(pathname: string, res: ServerResponse): Promise<void> {
    const relative = pathname === '/' ? '/overlay/index.html' : decodeURIComponent(pathname)
    const filePath = resolve(RENDERER_DIST_DIR, '.' + relative)

    // Don't allow escaping the renderer directory.
    if (filePath !== RENDERER_DIST_DIR && !filePath.startsWith(RENDERER_DIST_DIR + sep)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }

    try {
      const data = await readFile(filePath)
      res.writeHead(200, { 'Content-Type': MIME_TYPES[extname(filePath)] ?? 'application/octet-stream' })
      res.end(data)
    } catch {
      res.writeHead(404)
      res.end('Not found')
    }
  }
}
