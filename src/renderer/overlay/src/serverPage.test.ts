import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { connectToServer } from './serverPage'

class FakeSocket extends EventTarget {
  static all: FakeSocket[] = []
  close = vi.fn()
  constructor(readonly url: string) {
    super()
    FakeSocket.all.push(this)
  }
  open(): void {
    this.dispatchEvent(new Event('open'))
  }
  receive(data: string): void {
    this.dispatchEvent(new MessageEvent('message', { data }))
  }
  drop(): void {
    this.dispatchEvent(new Event('close'))
  }
}

const reload = vi.fn()
const onMessage = vi.fn()
const onLost = vi.fn()
const connect = () => connectToServer('ws://127.0.0.1:4380/', onMessage, onLost)

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('WebSocket', FakeSocket)
  vi.stubGlobal('window', { location: { reload } })
  FakeSocket.all = []
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

describe('connectToServer', () => {
  it('passes messages on and does not load the page again on the first connection', () => {
    connect()
    FakeSocket.all[0].open()
    FakeSocket.all[0].receive('data')
    expect(onMessage).toHaveBeenCalledWith('data')
    expect(reload).not.toHaveBeenCalled()
  })

  it('tries until the server is back, then loads the page again', () => {
    connect()
    FakeSocket.all[0].open()
    for (let i = 0; i < 3; i++) {
      FakeSocket.all[i].drop()
      vi.runAllTimers()
    }
    expect(onLost).toHaveBeenCalled()
    expect(FakeSocket.all).toHaveLength(4)
    expect(reload).not.toHaveBeenCalled()

    FakeSocket.all[3].open()
    FakeSocket.all[3].receive('data')
    expect(reload).toHaveBeenCalledTimes(1)
    expect(onMessage).not.toHaveBeenCalled()
  })

  it('stops for good when it is closed', () => {
    const stop = connect()
    FakeSocket.all[0].open()
    stop()
    expect(FakeSocket.all[0].close).toHaveBeenCalled()
    FakeSocket.all[0].receive('data')
    FakeSocket.all[0].drop()
    vi.runAllTimers()
    expect(FakeSocket.all).toHaveLength(1)
    expect(onMessage).not.toHaveBeenCalled()
    expect(onLost).not.toHaveBeenCalled()
  })
})
