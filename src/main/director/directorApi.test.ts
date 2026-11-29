import { describe, expect, it, vi } from 'vitest'
import {
  DEFAULT_DIRECTOR_SETTINGS,
  inactiveDirectorState,
  type DirectorFrame,
  type DirectorState
} from '../../shared/director'
import { handleDirectorApi, type DirectorApiHost } from './directorApi'

function frame(): DirectorFrame {
  const car = (carIdx: number, carNumber: string, classId: number) =>
    ({ carIdx, carNumber, code: `C${carIdx}`, name: '', classId, classPosition: 1, status: 'running' }) as DirectorFrame['cars'][number]
  return {
    classes: [
      { classId: 1, className: 'GT3', colorHex: '', carCount: 2, strengthOfField: null },
      { classId: 2, className: 'TCR', colorHex: '', carCount: 1, strengthOfField: null }
    ],
    cars: [car(0, '7', 1), car(3, '12', 1), car(5, '99', 2)],
    camera: { carIdx: 3, groupId: 1, groups: [] }
  } as unknown as DirectorFrame
}

function host(state: Partial<DirectorState> = {}): DirectorApiHost {
  return {
    state: () => ({ ...inactiveDirectorState(), active: true, ...state }),
    frame,
    settings: () => DEFAULT_DIRECTOR_SETTINGS,
    events: () => [],
    setGraphicOnAir: vi.fn(),
    focusCamera: vi.fn(),
    setBattle: vi.fn(),
    setFocusCar: vi.fn(),
    setLowerThirdCar: vi.fn(),
    setFavoriteCar: vi.fn(),
    showEvent: vi.fn(),
    setOverlaysHidden: vi.fn(),
    setTowerMode: vi.fn(),
    setTowerClass: vi.fn()
  }
}

function call(api: DirectorApiHost, path: string, method = 'POST') {
  return handleDirectorApi(method, new URL(`http://127.0.0.1${path}`), api)
}

describe('handleDirectorApi', () => {
  it('ignores other paths', () => {
    expect(call(host(), '/overlays/standings', 'GET')).toBeNull()
  })

  it('returns the state with GET, also while inactive', () => {
    const result = call(host({ active: false }), '/api/director/state', 'GET')
    expect(result?.status).toBe(200)
    expect(result?.body).toMatchObject({ active: false, cameraCarIdx: 3 })
  })

  it('refuses actions while the director is not running', () => {
    expect(call(host({ active: false }), '/api/director/graphic/tower/on')?.status).toBe(409)
  })

  it('refuses actions with GET', () => {
    expect(call(host(), '/api/director/graphic/tower/on', 'GET')?.status).toBe(405)
  })

  it('toggles a graphic', () => {
    const api = host()
    expect(call(api, '/api/director/graphic/battle/toggle')?.status).toBe(200)
    expect(api.setGraphicOnAir).toHaveBeenCalledWith('battle', true)
  })

  it('points the camera by car number', () => {
    const api = host()
    call(api, '/api/director/camera/number/12')
    expect(api.focusCamera).toHaveBeenCalledWith(3)
    expect(call(api, '/api/director/camera/number/13')?.status).toBe(404)
  })

  it('sets the favorite and points the camera at it', () => {
    const api = host({ favoriteCarIdx: 5 })
    call(api, '/api/director/favorite/number/7')
    expect(api.setFavoriteCar).toHaveBeenCalledWith(0)
    call(api, '/api/director/camera/favorite')
    expect(api.focusCamera).toHaveBeenCalledWith(5)
    expect(call(host(), '/api/director/camera/favorite')?.status).toBe(404)
  })

  it('sets a battle pair by carIdx or by number', () => {
    const api = host()
    call(api, '/api/director/battle?a=0&b=3')
    expect(api.setBattle).toHaveBeenCalledWith({ aCarIdx: 0, bCarIdx: 3 })
    call(api, '/api/director/battle?aNumber=99&bNumber=7')
    expect(api.setBattle).toHaveBeenCalledWith({ aCarIdx: 5, bCarIdx: 0 })
    expect(call(api, '/api/director/battle?a=3&b=3')?.status).toBe(400)
  })

  it('cycles tower mode and class', () => {
    const api = host({ towerClassId: 2 })
    call(api, '/api/director/tower/mode/next')
    expect(api.setTowerMode).toHaveBeenCalledWith('gap')
    call(api, '/api/director/tower/class/next')
    expect(api.setTowerClass).toHaveBeenCalledWith(1)
    expect(call(api, '/api/director/tower/mode/fastest')?.status).toBe(404)
  })

  it('reports a missing event', () => {
    expect(call(host(), '/api/director/event/latest/show')?.status).toBe(404)
  })
})
