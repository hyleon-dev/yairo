import { createServer, request as httpRequest, type IncomingMessage, type ServerResponse } from 'http'
import { readFile } from 'fs/promises'
import { extname, resolve, sep } from 'path'
import { WebSocketServer, type WebSocket } from 'ws'
import { is } from './utils'
import type { ApiResponse } from './api'
import {
  DIRECTOR_CHANNEL_PREFIX,
  IPC,
  OVERLAY_SERVER_PORT,
  WS_OVERLAY_PARAM,
  WS_SCOPE_PARAM,
  type WsScope
} from '../shared/types'
import { IMAGE_CACHE_ROUTE } from './director/carImages'
import { isOverlayId, OverlayReceiver, type LiveUpdate } from './overlayUpdates'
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

// A page that stops reading, e.g. a frozen OBS source. Its unsent data would fill the memory.
const MAX_UNSENT_BYTES = 8 * 1024 * 1024

// Ends the connection of a page that hangs. It connects and loads again by itself once it runs again.
export function sendOrDrop(client: Pick<WebSocket, 'bufferedAmount' | 'send' | 'terminate'>, message: string): void {
  if (client.bufferedAmount <= MAX_UNSENT_BYTES) {
    client.send(message)
    return
  }
  console.warn('[overlay-server] a page does not read its data anymore, connection closed')
  client.terminate()
}

const OWN_HOSTS = [`127.0.0.1:${PORT}`, `localhost:${PORT}`]

// A web page can point its own domain to 127.0.0.1 (DNS rebinding). Its requests carry no
// Origin header then, but still the foreign host name.
export function isOwnHost({ headers }: Pick<IncomingMessage, 'headers'>): boolean {
  return OWN_HOSTS.includes(headers.host?.toLowerCase() ?? '')
}

// Browsers send an Origin header, tools like Companion or curl do not.
// Blocks other web pages from calling the API or reading the live data through the user's browser.
export function isForeignOrigin({ headers }: Pick<IncomingMessage, 'headers'>): boolean {
  const { origin } = headers
  return origin !== undefined && !OWN_HOSTS.some((host) => origin === `http://${host}`)
}

// The browser must not guess another type than the one sent.
const NO_SNIFF = { 'X-Content-Type-Options': 'nosniff' }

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

interface Client {
  scope: ClientScope
  // Only for a page that names its overlay. Without it a client gets every tick of the live data.
  receiver: OverlayReceiver | null
}

function describeClient(req: IncomingMessage): Client {
  if (req.headers['sec-websocket-protocol']?.includes('vite-hmr')) return { scope: 'none', receiver: null }
  // Not new URL(), it throws for a path like "//".
  const params = new URLSearchParams(req.url?.split('?')[1])
  const scope = params.get(WS_SCOPE_PARAM)
  const overlayId = params.get(WS_OVERLAY_PARAM)
  return {
    scope: scope === 'overlay' || scope === 'director' || scope === 'setup' ? scope : 'all',
    receiver: isOverlayId(overlayId) ? new OverlayReceiver(overlayId) : null
  }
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
    this.handleRequest(req, res).catch((err) => {
      console.error(`[overlay-server] request ${req.url} failed:`, err)
      if (!res.headersSent) res.writeHead(400)
      res.end()
    })
  })
  private wss = new WebSocketServer({
    server: this.server,
    // Incoming messages are ignored anyway.
    maxPayload: 1024,
    verifyClient: ({ req }: { req: IncomingMessage }) => isOwnHost(req) && !isForeignOrigin(req)
  })
  private clients = new Map<WebSocket, Client>()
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

  // onFailed: the server cannot start, mostly because another program uses the port.
  start(onFailed: () => void): void {
    // Also gets the errors of the HTTP server.
    this.wss.on('error', (err) => {
      console.error('[overlay-server] error:', err)
      if (!this.server.listening) onFailed()
    })
    this.wss.on('connection', (socket, req) => {
      socket.on('error', (err) => console.warn('[overlay-server] client error:', err.message))
      const client = describeClient(req)
      this.clients.set(socket, client)
      // Send last known state immediately, so late-connecting clients
      // don't have to wait for next telemetry tick.
      for (const [channel, payload] of this.snapshot) {
        if (!wantsChannel(client.scope, channel) || client.receiver?.shows(channel) === false) continue
        socket.send(JSON.stringify({ channel, payload }))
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
    for (const [client, { scope }] of this.clients) {
      if (client.readyState !== client.OPEN || !wantsChannel(scope, channel)) continue
      message ??= JSON.stringify({ channel, payload })
      sendOrDrop(client, message)
    }
  }

  broadcastLive(update: LiveUpdate): void {
    this.snapshot.set(update.channel, update.payload)
    for (const [client, { scope, receiver }] of this.clients) {
      if (client.readyState !== client.OPEN || !wantsChannel(scope, update.channel)) continue
      if (receiver && !receiver.accept(update)) continue
      sendOrDrop(client, `{"channel":"${update.channel}","payload":${update.json}}`)
    }
  }

  resetLive(): void {
    for (const { receiver } of this.clients.values()) receiver?.reset()
  }

  private async handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    if (!isOwnHost(req)) {
      res.writeHead(403)
      res.end('Forbidden')
      return
    }
    const url = new URL(req.url ?? '/', `http://127.0.0.1:${PORT}`)

    if (url.pathname.startsWith('/api/')) {
      const result = await this.handleApi(req, url)
      res.writeHead(result.status, { ...NO_SNIFF, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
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
      this.proxyToDevServer(url, req, res)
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
  private proxyToDevServer(url: URL, req: IncomingMessage, res: ServerResponse): void {
    const target = new URL(process.env['ELECTRON_RENDERER_URL']!)
    target.pathname = url.pathname
    target.search = url.search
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
      res.writeHead(200, {
        ...NO_SNIFF,
        'Content-Type': MIME_TYPES[extname(path)] ?? 'application/octet-stream',
        'Cache-Control': 'public, max-age=31536000, immutable'
      })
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
      res.writeHead(200, { ...NO_SNIFF, 'Content-Type': MIME_TYPES[extname(filePath)] ?? 'application/octet-stream' })
      res.end(data)
    } catch {
      res.writeHead(404)
      res.end('Not found')
    }
  }
}
