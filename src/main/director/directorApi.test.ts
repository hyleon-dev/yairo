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
    session: { isRace: false, state: null },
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
    focusCameraTarget: vi.fn(() => true),
    setSimUiHidden: vi.fn(),
    setBattle: vi.fn(),
    setFocusCar: vi.fn(),
    setLowerThirdCar: vi.fn(),
    setFavoriteCar: vi.fn(),
    setPitWindowCar: vi.fn(),
    setLiveLapCar: vi.fn(),
    setStintsCar: vi.fn(),
    setHistoryCars: vi.fn(),
    toggleRival: vi.fn(),
    clearRivals: vi.fn(),
    setCameraHold: vi.fn(),
    showEvent: vi.fn(),
    replayEvent: vi.fn(() => null),
    replayLatest: vi.fn(() => 'no event to replay'),
    playHighlights: vi.fn(() => null),
    replayLive: vi.fn(),
    mark: vi.fn(() => null),
    setOverlaysHidden: vi.fn(),
    setTowerMode: vi.fn(),
    setTowerClass: vi.fn(),
    obs: () => ({ state: 'connected' as const, currentScene: 'Race', scenes: ['Race', 'Race Cam/2'] }),
    setObsScene: vi.fn((scene: string) => (scene === 'Race Cam/2' ? null : `OBS has no scene "${scene}"`))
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

  it('sets and clears the pit window car', () => {
    const api = host()
    call(api, '/api/director/pitwindow/number/7')
    expect(api.setPitWindowCar).toHaveBeenCalledWith(0)
    call(api, '/api/director/pitwindow/clear')
    expect(api.setPitWindowCar).toHaveBeenLastCalledWith(null)
  })

  it('sets and clears the live lap car', () => {
    const api = host()
    call(api, '/api/director/livelap/number/7')
    expect(api.setLiveLapCar).toHaveBeenCalledWith(0)
    call(api, '/api/director/livelap/clear')
    expect(api.setLiveLapCar).toHaveBeenLastCalledWith(null)
  })

  it('sets and clears the stints car', () => {
    const api = host()
    call(api, '/api/director/stints/number/7')
    expect(api.setStintsCar).toHaveBeenCalledWith(0)
    call(api, '/api/director/stints/clear')
    expect(api.setStintsCar).toHaveBeenLastCalledWith(null)
  })

  it('toggles and clears rivals and holds the camera', () => {
    const api = host()
    call(api, '/api/director/rival/number/7')
    expect(api.toggleRival).toHaveBeenCalledWith(0)
    call(api, '/api/director/rival/clear')
    expect(api.clearRivals).toHaveBeenCalled()
    call(api, '/api/director/camera/hold/on')
    expect(api.setCameraHold).toHaveBeenCalledWith(true)
    call(api, '/api/director/camera/hold/toggle')
    expect(api.setCameraHold).toHaveBeenLastCalledWith(true)
  })

  it('sets the history cars by index or number, and back to automatic', () => {
    const api = host()
    call(api, '/api/director/history/number/7')
    expect(api.setHistoryCars).toHaveBeenCalledWith([0])
    call(api, '/api/director/history/0')
    expect(api.setHistoryCars).toHaveBeenLastCalledWith([0])
    call(api, '/api/director/history/auto')
    expect(api.setHistoryCars).toHaveBeenLastCalledWith(null)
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

  it('switches the OBS scene by its URL-encoded name', () => {
    const api = host()
    expect(call(api, '/api/director/obs/scene/Race%20Cam%2F2')?.status).toBe(200)
    expect(api.setObsScene).toHaveBeenCalledWith('Race Cam/2')
    expect(call(api, '/api/director/obs/scene/Nope')).toMatchObject({ status: 409, body: { error: 'OBS has no scene "Nope"' } })
  })

  it('skips the push-to-pass tower mode without data', () => {
    const settings = () => ({ ...DEFAULT_DIRECTOR_SETTINGS, tower: { ...DEFAULT_DIRECTOR_SETTINGS.tower, mode: 'tires' as const } })
    const api = { ...host(), settings }
    call(api, '/api/director/tower/mode/next')
    expect(api.setTowerMode).toHaveBeenCalledWith('interval')
    const p2pFrame = { ...frame(), cars: [{ ...frame().cars[0], p2p: { remainingSec: 200, active: false } }] } as DirectorFrame
    const withP2p = { ...host(), settings, frame: () => p2pFrame }
    call(withP2p, '/api/director/tower/mode/next')
    expect(withP2p.setTowerMode).toHaveBeenCalledWith('p2p')
  })

  it('reports a missing event', () => {
    expect(call(host(), '/api/director/event/latest/show')?.status).toBe(404)
  })

  it('sets the closest battle as pair and points the camera at the attacker', () => {
    const raceFrame = {
      ...frame(),
      session: { isRace: true, state: 'racing' },
      cars: [
        { carIdx: 0, classId: 1, classPosition: 1, intervalSec: null, lapsDownToAhead: 0, status: 'running' },
        { carIdx: 3, classId: 1, classPosition: 2, intervalSec: 0.4, lapsDownToAhead: 0, status: 'running' }
      ]
    } as unknown as DirectorFrame
    const api = { ...host(), frame: () => raceFrame }
    expect(call(api, '/api/director/battle/closest')?.status).toBe(200)
    expect(api.setBattle).toHaveBeenCalledWith({ aCarIdx: 0, bCarIdx: 3 })
    expect(call(api, '/api/director/camera/battle/closest')?.status).toBe(200)
    expect(api.focusCamera).toHaveBeenCalledWith(3)
  })

  it('answers 404 without a close battle', () => {
    expect(call(host(), '/api/director/battle/closest')?.status).toBe(404)
  })

  it('switches special cameras and answers 404 if the sim has none', () => {
    const api = host()
    expect(call(api, '/api/director/camera/incident')?.status).toBe(200)
    expect(api.focusCameraTarget).toHaveBeenCalledWith('incident')
    const noTarget = { ...host(), focusCameraTarget: vi.fn(() => false) }
    expect(call(noTarget, '/api/director/camera/exciting')?.status).toBe(404)
  })

  it('toggles the sim UI from the real state', () => {
    const api = { ...host(), frame: () => ({ ...frame(), simUiHidden: true }) }
    expect(call(api, '/api/director/sim/ui/toggle')?.status).toBe(200)
    expect(api.setSimUiHidden).toHaveBeenCalledWith(false)
    expect(call({ ...host(), frame: () => ({ ...frame(), simUiHidden: null }) }, '/api/director/sim/ui/hide')?.status).toBe(404)
  })

  it('starts a replay by event id and reports why nothing plays', () => {
    const api = host()
    expect(call(api, '/api/director/replay/event/12')?.status).toBe(200)
    expect(api.replayEvent).toHaveBeenCalledWith(12)
    expect(call(api, '/api/director/replay/event/x')?.status).toBe(400)
    expect(call(api, '/api/director/replay/latest')).toMatchObject({ status: 409, body: { error: 'no event to replay' } })
    expect(call(api, '/api/director/replay/rewind')?.status).toBe(404)
  })

  it('goes live, marks and plays highlights', () => {
    const api = host()
    for (const action of ['live', 'mark', 'highlights']) expect(call(api, `/api/director/replay/${action}`)?.status).toBe(200)
    expect(api.replayLive).toHaveBeenCalled()
    expect(api.mark).toHaveBeenCalled()
    expect(api.playHighlights).toHaveBeenCalled()
  })
})
