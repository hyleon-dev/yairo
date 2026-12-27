import { describe, expect, it } from 'vitest'
import { IPC, type OverlayId, type UpdateMode } from '../shared/types'
import { isOverlayId, LiveUpdate, OverlayReceiver } from './overlayUpdates'

// Updates per second an overlay gets while its data changes with every tick.
function updatesPerSec(id: OverlayId, channel: string, mode: UpdateMode, tickHz: number): number {
  const receiver = new OverlayReceiver(id)
  const seconds = 10
  let count = 0
  for (let tick = 0; tick < tickHz * seconds; tick++) {
    const jitterMs = [0, 2, -2, 1, -1][tick % 5]
    if (receiver.accept(new LiveUpdate(channel, tick, mode, 1000 + (tick * 1000) / tickHz + jitterMs))) count++
  }
  return count / seconds
}

describe('OverlayReceiver', () => {
  it('gives an overlay only its own live channel', () => {
    const fuel = new OverlayReceiver('fuel')
    expect(fuel.accept(new LiveUpdate(IPC.STANDINGS_UPDATE, 'a', 'normal', 0))).toBe(false)
    expect(fuel.accept(new LiveUpdate(IPC.TELEMETRY_UPDATE, 'a', 'normal', 0))).toBe(true)
    expect(fuel.shows(IPC.STANDINGS_UPDATE)).toBe(false)
    expect(fuel.shows(IPC.CONFIG_UPDATED)).toBe(true)
  })

  it('sends every change in normal mode', () => {
    expect(updatesPerSec('telemetry', IPC.TELEMETRY_UPDATE, 'normal', 60)).toBe(60)
    expect(updatesPerSec('standings', IPC.STANDINGS_UPDATE, 'normal', 60)).toBe(60)
  })

  it('lowers the rate in performance mode, except for flags', () => {
    expect(updatesPerSec('telemetry', IPC.TELEMETRY_UPDATE, 'performance', 60)).toBe(30)
    expect(updatesPerSec('relative', IPC.RELATIVE_UPDATE, 'performance', 60)).toBe(15)
    expect(updatesPerSec('standings', IPC.STANDINGS_UPDATE, 'performance', 60)).toBe(4)
    expect(updatesPerSec('flags', IPC.FLAGS_UPDATE, 'performance', 60)).toBe(60)
  })

  it('keeps the 30 Hz of LMU', () => {
    expect(updatesPerSec('telemetry', IPC.TELEMETRY_UPDATE, 'performance', 30)).toBe(30)
    expect(updatesPerSec('relative', IPC.RELATIVE_UPDATE, 'performance', 30)).toBe(15)
  })

  it('sends unchanged data once and a held back change later', () => {
    const standings = new OverlayReceiver('standings')
    const send = (payload: string, nowMs: number) =>
      standings.accept(new LiveUpdate(IPC.STANDINGS_UPDATE, payload, 'performance', nowMs))
    expect(send('a', 0)).toBe(true)
    expect(send('a', 1000)).toBe(false)
    expect(send('b', 1016)).toBe(true)
    expect(send('c', 1100)).toBe(false)
    expect(send('c', 1300)).toBe(true)
  })

  it('sends the same data again after a reset', () => {
    const flags = new OverlayReceiver('flags')
    expect(flags.accept(new LiveUpdate(IPC.FLAGS_UPDATE, 'a', 'normal', 0))).toBe(true)
    flags.reset()
    expect(flags.accept(new LiveUpdate(IPC.FLAGS_UPDATE, 'a', 'normal', 1))).toBe(true)
  })

  it('serializes a payload only when an update is due', () => {
    let serialized = 0
    const payload = { toJSON: () => ++serialized }
    const standings = new OverlayReceiver('standings')
    const send = (channel: string, nowMs: number) => standings.accept(new LiveUpdate(channel, payload, 'performance', nowMs))
    expect(send(IPC.TELEMETRY_UPDATE, 0)).toBe(false)
    expect(serialized).toBe(0)
    expect(send(IPC.STANDINGS_UPDATE, 0)).toBe(true)
    expect(send(IPC.STANDINGS_UPDATE, 100)).toBe(false)
    expect(serialized).toBe(1)
  })
})

describe('isOverlayId', () => {
  it('knows the overlays only', () => {
    expect(isOverlayId('delta-bar')).toBe(true)
    expect(isOverlayId('toString')).toBe(false)
    expect(isOverlayId(null)).toBe(false)
  })
})
