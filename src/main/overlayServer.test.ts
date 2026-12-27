import { describe, expect, it, vi } from 'vitest'
import { isForeignOrigin, isOwnHost, sendOrDrop } from './overlayServer'

describe('request checks of the overlay server', () => {
  it('accepts only its own host names', () => {
    expect(isOwnHost({ headers: { host: '127.0.0.1:4380' } })).toBe(true)
    expect(isOwnHost({ headers: { host: 'LOCALHOST:4380' } })).toBe(true)
    expect(isOwnHost({ headers: { host: 'attacker.example:4380' } })).toBe(false)
    expect(isOwnHost({ headers: { host: '127.0.0.1:4380.attacker.example' } })).toBe(false)
    expect(isOwnHost({ headers: {} })).toBe(false)
  })

  it('accepts its own pages and tools without an origin', () => {
    expect(isForeignOrigin({ headers: {} })).toBe(false)
    expect(isForeignOrigin({ headers: { origin: 'http://localhost:4380' } })).toBe(false)
    expect(isForeignOrigin({ headers: { origin: 'https://attacker.example' } })).toBe(true)
    expect(isForeignOrigin({ headers: { origin: 'null' } })).toBe(true)
  })
})

describe('sendOrDrop', () => {
  const client = (bufferedAmount: number) => ({ bufferedAmount, send: vi.fn(), terminate: vi.fn() })

  it('sends to a page that reads, also when it is a bit behind', () => {
    const slow = client(1024 * 1024)
    sendOrDrop(slow, 'x')
    expect(slow.send).toHaveBeenCalledWith('x')
    expect(slow.terminate).not.toHaveBeenCalled()
  })

  it('ends the connection of a page that hangs', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {})
    const hanging = client(9 * 1024 * 1024)
    sendOrDrop(hanging, 'x')
    expect(hanging.send).not.toHaveBeenCalled()
    expect(hanging.terminate).toHaveBeenCalled()
  })
})
