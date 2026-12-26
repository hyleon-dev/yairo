import { describe, expect, it, vi } from 'vitest'
import { DEFAULT_OVERLAY_SETTINGS } from '../shared/types'
import { DEFAULT_OVERLAYS } from './overlayLayout'
import { handleOverlaysApi, type OverlaysApiHost } from './overlaysApi'

function host(patch: Partial<OverlaysApiHost> = {}): OverlaysApiHost {
  return {
    simulator: () => 'iracing',
    overlays: () => DEFAULT_OVERLAYS,
    settings: (id) => DEFAULT_OVERLAY_SETTINGS[id],
    save: vi.fn(),
    editMode: () => false,
    presets: () => ({
      scope: 'iracing',
      activeId: 'a',
      notices: [],
      presets: [{ id: 'a', name: 'Race', fileStem: 'race', valid: true }, { id: 'b', name: 'Stream', fileStem: 'stream', valid: true }]
    }),
    activatePreset: vi.fn(),
    ...patch
  }
}

function call(api: OverlaysApiHost, method: string, path: string, body: unknown = '') {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return handleOverlaysApi(method, new URL(`http://127.0.0.1/api/overlays${path}`), text, api)
}

describe('handleOverlaysApi', () => {
  it('ignores other paths', () => {
    expect(handleOverlaysApi('GET', new URL('http://127.0.0.1/api/director/state'), '', host())).toBeNull()
  })

  it('changes only the fields in the body', () => {
    const api = host()
    const result = call(api, 'PATCH', '/fuel', { enabled: 'toggle', scale: 1.25 })
    expect(result?.body).toMatchObject({ ok: true, changed: ['enabled', 'scale'] })
    expect(api.save).toHaveBeenCalledWith([{ id: 'fuel', enabled: true, settings: { scale: 1.25 } }])
  })

  it('changes nothing for an empty body, current values or a wrong value', () => {
    const api = host()
    for (const body of ['', {}, { scale: 1 }]) expect(call(api, 'PATCH', '/fuel', body)?.status).toBe(200)
    for (const body of [{ scale: 5 }, { scale: '1' }, { size: 1 }, { enabled: 1, scale: 1.5 }]) {
      expect(call(api, 'PATCH', '/fuel', body)?.status).toBe(400)
    }
    expect(call(api, 'PATCH', '/standings', { topCount: 2.5 })?.status).toBe(400)
    expect(call(api, 'PATCH', '', { fuel: { enabled: true }, relative: { driversAhead: 99 } })?.status).toBe(400)
    expect(api.save).not.toHaveBeenCalled()
  })

  it('changes several overlays at once', () => {
    const api = host()
    const result = call(api, 'PATCH', '', { fuel: { enabled: true }, relative: { driversAhead: 5 }, flags: {} })
    expect(result?.body).toMatchObject({ changed: ['fuel.enabled', 'relative.driversAhead'] })
    expect(api.save).toHaveBeenCalledExactlyOnceWith([
      { id: 'fuel', enabled: true, settings: {} },
      { id: 'relative', settings: { driversAhead: 5 } }
    ])
  })

  it('returns values that PATCH accepts again', () => {
    const all = call(host(), 'GET', '')?.body
    expect(call(host(), 'PATCH', '', all)).toMatchObject({ status: 200, body: { changed: [] } })
  })

  it('knows only the overlays of the active simulator', () => {
    expect(call(host(), 'GET', '/damage')?.status).toBe(404)
    expect(call(host({ simulator: () => 'lmu' }), 'GET', '/damage')?.status).toBe(200)
    expect(call(host(), 'GET', '/radar')?.status).toBe(404)
  })

  it('switches the preset, but not in edit mode', () => {
    const api = host()
    expect(call(api, 'GET', '/preset')?.body).toMatchObject({ active: 'Race' })
    expect(call(api, 'POST', '/preset/Stream')?.status).toBe(200)
    expect(api.activatePreset).toHaveBeenCalledWith('b')
    expect(call(api, 'POST', '/preset/Nope')?.status).toBe(404)
    expect(call(host({ editMode: () => true }), 'POST', '/preset/Stream')?.status).toBe(409)
  })
})
