import { EventEmitter } from 'events'
import { describe, expect, it, vi } from 'vitest'
import { ObsClient, obsAuth, type ObsSocket } from './obsClient'

class FakeSocket extends EventEmitter implements ObsSocket {
  sent: { op: number; d: Record<string, unknown> }[] = []
  send(data: string): void {
    this.sent.push(JSON.parse(data))
  }
  close(): void {}
  receive(op: number, d: Record<string, unknown>): void {
    this.emit('message', JSON.stringify({ op, d }))
  }
}

function setup() {
  const socket = new FakeSocket()
  const handlers = { onState: vi.fn(), onIdentified: vi.fn(), onEvent: vi.fn() }
  const client = new ObsClient(handlers, () => socket)
  client.connect('127.0.0.1', 4455, 'supersecretpassword')
  return { socket, handlers, client }
}

describe('obsAuth', () => {
  it('matches the example of the obs-websocket protocol docs', () => {
    expect(
      obsAuth('supersecretpassword', 'lM1GncleQOaCu9lT1yeUZhFYnqhsLLP1G5lAGo3ixaI=', '+IxH4CnCiqpX1rM9scsNynZzbOe4KhDeYcTNS3PDaeY=')
    ).toBe('1Ct943GAT+6YQUUX47Ia/ncufilbe6+oD6lY+5kaCu4=')
  })
})

describe('ObsClient', () => {
  it('identifies with the password and maps answers to their requests', async () => {
    const { socket, handlers, client } = setup()
    socket.receive(0, { rpcVersion: 1, authentication: { salt: 'salt', challenge: 'challenge' } })
    expect(socket.sent[0]).toMatchObject({ op: 1, d: { rpcVersion: 1, authentication: obsAuth('supersecretpassword', 'salt', 'challenge') } })
    socket.receive(2, { negotiatedRpcVersion: 1 })
    expect(handlers.onIdentified).toHaveBeenCalled()
    expect(handlers.onState).toHaveBeenLastCalledWith('connected', null)

    const first = client.request('GetSceneList')
    const second = client.request('SetCurrentProgramScene', { sceneName: 'Nope' })
    const [a, b] = socket.sent.slice(1).map((message) => message.d.requestId)
    socket.receive(7, { requestId: b, requestStatus: { result: false, code: 600, comment: 'No source was found' } })
    socket.receive(7, { requestId: a, requestStatus: { result: true, code: 100 }, responseData: { scenes: [] } })
    await expect(first).resolves.toEqual({ scenes: [] })
    await expect(second).rejects.toThrow('No source was found')
  })

  it('passes events on and reports a wrong password', () => {
    const { socket, handlers } = setup()
    socket.receive(5, { eventType: 'CurrentProgramSceneChanged', eventData: { sceneName: 'Race' } })
    expect(handlers.onEvent).toHaveBeenCalledWith('CurrentProgramSceneChanged', { sceneName: 'Race' })
    vi.useFakeTimers()
    socket.emit('close', 4009)
    expect(handlers.onState).toHaveBeenLastCalledWith('error', 'Wrong or missing password')
    vi.useRealTimers()
  })

  it('reports an address that cannot work instead of throwing', () => {
    const handlers = { onState: vi.fn(), onIdentified: vi.fn(), onEvent: vi.fn() }
    new ObsClient(handlers).connect('my pc', 4455, '')
    expect(handlers.onState).toHaveBeenLastCalledWith('error', '"my pc" is not a valid host')
    const failing = new ObsClient(handlers, () => {
      throw new Error('bad url')
    })
    failing.connect('pc', 4455, '')
    expect(handlers.onState).toHaveBeenLastCalledWith('error', 'bad url')
  })

  it('ignores messages that are no objects', () => {
    const { socket, handlers } = setup()
    for (const text of ['null', '5', '[]', '{"op":5,"d":null}', '{']) socket.emit('message', text)
    expect(handlers.onIdentified).not.toHaveBeenCalled()
  })
})
