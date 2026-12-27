import { createHash } from 'crypto'
import WebSocket from 'ws'
import { obsUrl, type ObsConnectionState } from '../../shared/obs'
import { isRecord } from '../../shared/utils'

// obs-websocket v5 protocol: https://github.com/obsproject/obs-websocket/blob/master/docs/generated/protocol.md
const OP_HELLO = 0
const OP_IDENTIFY = 1
const OP_IDENTIFIED = 2
const OP_EVENT = 5
const OP_REQUEST = 6
const OP_REQUEST_RESPONSE = 7
// Scenes, transitions, outputs.
const EVENT_SUBSCRIPTIONS = (1 << 2) | (1 << 4) | (1 << 6)
const CLOSE_AUTH_FAILED = 4009
const REQUEST_TIMEOUT_MS = 5000
const RECONNECT_MS = 5000

export function obsAuth(password: string, salt: string, challenge: string): string {
  const secret = createHash('sha256').update(password + salt).digest('base64')
  return createHash('sha256').update(secret + challenge).digest('base64')
}

export interface ObsSocket {
  send(data: string): void
  close(): void
  on(event: 'message', listener: (data: unknown) => void): void
  on(event: 'close', listener: (code: number) => void): void
  on(event: 'error', listener: (error: Error) => void): void
}

export interface ObsClientHandlers {
  onState(state: ObsConnectionState, error: string | null): void
  onIdentified(): void
  onEvent(type: string, data: Record<string, unknown>): void
}

interface Pending {
  resolve: (data: Record<string, unknown>) => void
  reject: (error: Error) => void
  timer: ReturnType<typeof setTimeout>
}

// Connects to OBS and tries again every 5 s until close().
export class ObsClient {
  private socket: ObsSocket | null = null
  private target: { url: string; password: string } | null = null
  private readonly pending = new Map<string, Pending>()
  private nextId = 1
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null
  private lastError: string | null = null

  constructor(
    private readonly handlers: ObsClientHandlers,
    private readonly createSocket: (url: string) => ObsSocket = (url) => new WebSocket(url)
  ) {}

  connect(host: string, port: number, password: string): void {
    this.close()
    const url = obsUrl(host, port)
    if (url === null) {
      this.handlers.onState('error', `"${host}" is not a valid host`)
      return
    }
    this.target = { url, password }
    this.open()
  }

  close(): void {
    this.target = null
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer)
    this.reconnectTimer = null
    const socket = this.socket
    this.socket = null
    socket?.close()
    this.rejectPending('OBS connection closed')
    this.handlers.onState('off', null)
  }

  request(requestType: string, requestData?: Record<string, unknown>): Promise<Record<string, unknown>> {
    const socket = this.socket
    if (!socket) return Promise.reject(new Error('OBS is not connected'))
    const requestId = String(this.nextId++)
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(requestId)
        reject(new Error(`OBS did not answer ${requestType}`))
      }, REQUEST_TIMEOUT_MS)
      this.pending.set(requestId, { resolve, reject, timer })
      socket.send(JSON.stringify({ op: OP_REQUEST, d: { requestType, requestId, requestData } }))
    })
  }

  private open(): void {
    const target = this.target
    if (!target) return
    this.handlers.onState('connecting', this.lastError)
    let socket: ObsSocket
    try {
      socket = this.createSocket(target.url)
    } catch (error) {
      this.target = null
      this.handlers.onState('error', (error as Error).message)
      return
    }
    this.socket = socket
    socket.on('message', (data) => {
      if (this.socket === socket) this.handleMessage(socket, String(data))
    })
    socket.on('error', (error) => {
      this.lastError = (error as NodeJS.ErrnoException).code === 'ECONNREFUSED' ? 'OBS is not reachable' : error.message
    })
    socket.on('close', (code) => {
      if (this.socket !== socket) return
      this.socket = null
      if (code === CLOSE_AUTH_FAILED) this.lastError = 'Wrong or missing password'
      this.rejectPending('OBS connection closed')
      if (!this.target) return
      this.handlers.onState('error', this.lastError ?? `Connection closed (${code})`)
      this.reconnectTimer = setTimeout(() => {
        this.reconnectTimer = null
        this.open()
      }, RECONNECT_MS)
    })
  }

  private handleMessage(socket: ObsSocket, text: string): void {
    let message: unknown
    try {
      message = JSON.parse(text)
    } catch {
      return
    }
    if (!isRecord(message)) return
    const d = isRecord(message.d) ? message.d : {}
    switch (message.op) {
      case OP_HELLO: {
        const auth = d.authentication as { challenge: string; salt: string } | undefined
        const authentication = auth && this.target ? obsAuth(this.target.password, auth.salt, auth.challenge) : undefined
        socket.send(JSON.stringify({ op: OP_IDENTIFY, d: { rpcVersion: 1, authentication, eventSubscriptions: EVENT_SUBSCRIPTIONS } }))
        return
      }
      case OP_IDENTIFIED:
        this.lastError = null
        this.handlers.onState('connected', null)
        this.handlers.onIdentified()
        return
      case OP_EVENT:
        this.handlers.onEvent(String(d.eventType), (d.eventData as Record<string, unknown>) ?? {})
        return
      case OP_REQUEST_RESPONSE: {
        const pending = this.pending.get(String(d.requestId))
        if (!pending) return
        this.pending.delete(String(d.requestId))
        clearTimeout(pending.timer)
        const status = d.requestStatus as { result: boolean; code: number; comment?: string }
        if (status?.result) pending.resolve((d.responseData as Record<string, unknown>) ?? {})
        else pending.reject(new Error(status?.comment ?? `OBS error ${status?.code}`))
      }
    }
  }

  private rejectPending(reason: string): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer)
      pending.reject(new Error(reason))
    }
    this.pending.clear()
  }
}
