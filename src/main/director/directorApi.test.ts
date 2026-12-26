import { describe, expect, it, vi } from 'vitest'
import {
  BROADCAST_GRAPHICS,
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
    setGraphicsOnAir: vi.fn(),
    focusCamera: vi.fn(),
    focusCameraTarget: vi.fn(() => true),
    setSimUiHidden: vi.fn(),
    setBattle: vi.fn(),
    setBattleTrendVisible: vi.fn(),
    setGapsTrendVisible: vi.fn(),
    setFocusCar: vi.fn(),
    setLowerThirdCar: vi.fn(),
    setFavoriteCar: vi.fn(),
    setPitWindowCar: vi.fn(),
    setPitWindowExtra: vi.fn(),
    setLiveLapCar: vi.fn(),
    setStintsCar: vi.fn(),
    setHistoryCars: vi.fn(),
    setRivals: vi.fn(),
    setCameraHold: vi.fn(),
    showEvent: vi.fn(),
    replayEvent: vi.fn(() => null),
    replayLatest: vi.fn(() => 'no event to replay'),
    playHighlights: vi.fn(() => null),
    replayLive: vi.fn(),
    mark: vi.fn(() => null),
    setOverlaysHidden: vi.fn(),
    saveSettings: vi.fn(),
    setTowerClass: vi.fn(),
    obs: () => ({ state: 'connected' as const, currentScene: 'Race', scenes: ['Race', 'Race Cam/2'] }),
    presets: () => ({
      scope: 'tv-director' as const,
      activeId: 'a',
      notices: [],
      presets: [
        { id: 'a', name: 'Sprint', fileStem: 'sprint', valid: true },
        { id: 'b', name: 'Endurance', fileStem: 'endurance', valid: true },
        { id: 'c', name: 'Twice', fileStem: 'twice', valid: true },
        { id: 'd', name: 'twice', fileStem: 'twice-2', valid: true },
        { id: 'invalid:x', name: 'x', fileStem: 'x', valid: false }
      ]
    }),
    activatePreset: vi.fn(),
    setObsScene: vi.fn((scene: string) => (scene === 'Race Cam/2' ? null : `OBS has no scene "${scene}"`))
  }
}

function call(api: DirectorApiHost, path: string, method = 'POST') {
  return handleDirectorApi(method, new URL(`http://127.0.0.1${path}`), '', api)
}

function patch(api: DirectorApiHost, path: string, body: unknown, method = 'PATCH') {
  const text = typeof body === 'string' ? body : JSON.stringify(body)
  return handleDirectorApi(method, new URL(`http://127.0.0.1/api/director/${path}`), text, api)
}

describe('handleDirectorApi', () => {
  it('ignores other paths', () => {
    expect(call(host(), '/overlays/standings', 'GET')).toBeNull()
  })

  it('returns the state with GET, also while inactive', () => {
    const result = call(host({ active: false }), '/api/director/state', 'GET')
    expect(result?.status).toBe(200)
    expect(result?.body).toMatchObject({ active: false, cameraCar: '12' })
  })

  it('switches the OBS scene by its URL-encoded name', () => {
    const api = host()
    expect(call(api, '/api/director/obs/scene/Race%20Cam%2F2')?.status).toBe(200)
    expect(api.setObsScene).toHaveBeenCalledWith('Race Cam/2')
    expect(call(api, '/api/director/obs/scene/Nope')).toMatchObject({ status: 409, body: { error: 'OBS has no scene "Nope"' } })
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
    expect(patch(api, 'graphic/battle', { cars: 'closest' })?.status).toBe(200)
    expect(api.setBattle).toHaveBeenCalledWith({ aCarIdx: 0, bCarIdx: 3 })
    expect(patch(api, 'camera', { target: 'closestBattle' }, 'POST')?.status).toBe(200)
    expect(api.focusCamera).toHaveBeenCalledWith(3)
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

describe('PATCH', () => {
  it('changes only the fields in the body', () => {
    const api = host()
    const result = patch(api, 'graphic/tower', { mode: 'gap', maxRows: 15 })
    expect(result).toMatchObject({ status: 200, body: { ok: true, changed: ['mode', 'maxRows'] } })
    expect(api.saveSettings).toHaveBeenCalledWith({ tower: { mode: 'gap', maxRows: 15 } })
    expect(api.setGraphicsOnAir).not.toHaveBeenCalled()
  })

  it('changes nothing for an empty body or the current values', () => {
    const api = host()
    for (const body of ['', '{}', { onAir: false, mode: 'interval' }]) {
      expect(patch(api, 'graphic/tower', body)).toMatchObject({ status: 200, body: { changed: [] } })
    }
    expect(api.saveSettings).not.toHaveBeenCalled()
    expect(api.setGraphicsOnAir).not.toHaveBeenCalled()
  })

  it('changes nothing if one field is wrong', () => {
    const api = host()
    const wrong: object[] = [
      { onAir: true, maxRows: 99 },
      { onAir: true, maxRows: 10.5 },
      { onAir: true, mode: 'fastest' },
      { onAir: true, sof: 1 },
      { onAir: true, rows: 5 },
      { onAir: true, constructor: 1 }
    ]
    for (const body of wrong) expect(patch(api, 'graphic/tower', body)?.status).toBe(400)
    expect(api.setGraphicsOnAir).not.toHaveBeenCalled()
    expect(api.saveSettings).not.toHaveBeenCalled()
  })

  it('refuses a body that is not a JSON object', () => {
    for (const body of ['{', '[]', 'null', '"on"']) expect(patch(host(), 'graphic/tower', body)?.status).toBe(400)
  })

  it('works as POST for tools without PATCH', () => {
    const api = host()
    expect(patch(api, 'graphic/battle', { onAir: true }, 'POST')?.status).toBe(200)
    expect(api.setGraphicsOnAir).toHaveBeenCalledWith({ battle: true })
  })

  it('needs a running director, also to read a graphic', () => {
    const api = host({ active: false })
    expect(patch(api, 'graphic/tower', { onAir: true })?.status).toBe(409)
    expect(call(api, '/api/director/graphic/tower', 'GET')?.status).toBe(409)
    expect(call(host(), '/api/director/graphic/tower', 'DELETE')?.status).toBe(405)
  })

  it('answers the removed paths with 404', () => {
    for (const path of ['graphic/tower/on', 'tower/mode/next', 'battle/clear', 'overlays/toggle', 'favorite/3', 'camera/3', 'camera/number/7']) {
      expect(call(host(), `/api/director/${path}`)?.status).toBe(404)
    }
  })

  it('toggles and cycles', () => {
    const api = host({ towerClassId: 2 })
    patch(api, 'graphic/tower', { onAir: 'toggle', mode: 'next', classId: 'next' })
    expect(api.setGraphicsOnAir).toHaveBeenCalledWith({ tower: true })
    expect(api.saveSettings).toHaveBeenCalledWith({ tower: { mode: 'gap' } })
    expect(api.setTowerClass).toHaveBeenCalledWith(1)
  })

  it('skips the push-to-pass tower mode without data', () => {
    const settings = () => ({ ...DEFAULT_DIRECTOR_SETTINGS, tower: { ...DEFAULT_DIRECTOR_SETTINGS.tower, mode: 'tires' as const } })
    const api = { ...host(), settings }
    patch(api, 'graphic/tower', { mode: 'next' })
    expect(api.saveSettings).toHaveBeenCalledWith({ tower: { mode: 'interval' } })
    const p2pFrame = { ...frame(), cars: [{ ...frame().cars[0], p2p: { remainingSec: 200, active: false } }] } as DirectorFrame
    const withP2p = { ...host(), settings, frame: () => p2pFrame }
    patch(withP2p, 'graphic/tower', { mode: 'next' })
    expect(withP2p.saveSettings).toHaveBeenCalledWith({ tower: { mode: 'p2p' } })
  })

  it('takes a car by number or carIdx, null for automatic', () => {
    const api = host({ liveLapCarIdx: 5 })
    patch(api, 'graphic/liveLap', { car: '7' })
    expect(api.setLiveLapCar).toHaveBeenLastCalledWith(0)
    patch(api, 'graphic/liveLap', { car: { carIdx: 3 } })
    expect(api.setLiveLapCar).toHaveBeenLastCalledWith(3)
    patch(api, 'graphic/liveLap', { car: null })
    expect(api.setLiveLapCar).toHaveBeenLastCalledWith(null)
    expect(patch(api, 'graphic/liveLap', { car: 7 })?.status).toBe(400)
    expect(patch(api, 'graphic/liveLap', { car: '13' })?.status).toBe(404)
  })

  it('sets the battle pair and the history cars', () => {
    const api = host()
    patch(api, 'graphic/compare', { cars: ['99', '7'] })
    expect(api.setBattle).toHaveBeenCalledWith({ aCarIdx: 5, bCarIdx: 0 })
    expect(patch(api, 'graphic/battle', { cars: ['7', '7'] })?.status).toBe(400)
    expect(patch(api, 'graphic/battle', { cars: ['7'] })?.status).toBe(400)
    expect(patch(api, 'graphic/battle', { cars: 'closest' })?.status).toBe(404)
    patch(api, 'graphic/positionChart', { cars: ['7', '12'] })
    expect(api.setHistoryCars).toHaveBeenCalledWith([0, 3])
  })

  it('puts a graphic on air after its new values', () => {
    const api = host()
    patch(api, 'graphic/lowerThird', { onAir: true, car: '12', carImage: false })
    const order = (fn: unknown) => vi.mocked(fn as () => void).mock.invocationCallOrder[0]
    expect(api.saveSettings).toHaveBeenCalledWith({ images: { lowerThirdCar: false } })
    expect(order(api.setGraphicsOnAir)).toBeGreaterThan(order(api.setLowerThirdCar))
    expect(order(api.setGraphicsOnAir)).toBeGreaterThan(order(api.saveSettings))
  })

  it('changes the state and checks rivals against the new favorite', () => {
    const api = host({ favoriteCarIdx: 5 })
    const result = patch(api, 'state', { rivals: ['99', '12'], favorite: '7', cameraHold: 'toggle' })
    expect(result?.body).toMatchObject({ changed: ['favorite', 'rivals', 'cameraHold'] })
    expect(api.setFavoriteCar).toHaveBeenCalledWith(0)
    expect(api.setRivals).toHaveBeenCalledWith([5, 3])
    expect(api.setCameraHold).toHaveBeenCalledWith(true)
    expect(patch(api, 'state', { rivals: ['99'] })?.status).toBe(400)
  })

  it('switches the sim UI only in a sim that can hide it', () => {
    const api = { ...host(), frame: () => ({ ...frame(), simUiHidden: true }) }
    expect(patch(api, 'state', { simUiHidden: 'toggle' })?.status).toBe(200)
    expect(api.setSimUiHidden).toHaveBeenCalledWith(false)
    expect(patch({ ...host(), frame: () => ({ ...frame(), simUiHidden: null }) }, 'state', { simUiHidden: true })?.status).toBe(409)
  })

  it('changes settings of several groups', () => {
    const api = host()
    const result = patch(api, 'settings', { events: { bannerSec: 8, pit: 'auto' }, graphics: { accentColor: '#ff0000' } })
    expect(result?.body).toMatchObject({ changed: ['graphics.accentColor', 'events.pit', 'events.bannerSec'] })
    expect(api.saveSettings).toHaveBeenCalledWith({ graphics: { accentColor: '#ff0000' }, events: { pit: 'auto', bannerSec: 8 } })
    expect(patch(api, 'settings', { tower: { mode: 'gap' } })?.status).toBe(400)
    expect(patch(api, 'settings', { events: 5 })?.status).toBe(400)
    expect(patch(api, 'settings', { graphics: { accentColor: 'red' } })?.status).toBe(400)
  })
})

describe('camera', () => {
  const camera = (api: DirectorApiHost, body: unknown) => patch(api, 'camera', body, 'POST')

  it('goes to a car', () => {
    const api = host()
    expect(camera(api, { car: '12' })?.status).toBe(200)
    expect(api.focusCamera).toHaveBeenLastCalledWith(3)
    camera(api, { car: { carIdx: 5 } })
    expect(api.focusCamera).toHaveBeenLastCalledWith(5)
    expect(camera(api, { car: '13' })?.status).toBe(404)
  })

  it('goes to the favorite', () => {
    const api = host({ favoriteCarIdx: 5 })
    camera(api, { target: 'favorite' })
    expect(api.focusCamera).toHaveBeenCalledWith(5)
    expect(camera(host(), { target: 'favorite' })?.status).toBe(404)
  })

  it('switches special cameras and answers 404 if the sim has none', () => {
    const api = host()
    expect(camera(api, { target: 'incident' })?.status).toBe(200)
    expect(api.focusCameraTarget).toHaveBeenCalledWith('incident')
    expect(camera({ ...host(), focusCameraTarget: vi.fn(() => false) }, { target: 'exciting' })?.status).toBe(404)
  })

  it('needs exactly one of car and target', () => {
    for (const body of ['', {}, { car: '7', target: 'leader' }, { target: 'pits' }, { number: '7' }]) {
      expect(camera(host(), body)?.status).toBe(400)
    }
  })
})

describe('several graphics at once', () => {
  it('switches all of them with one call', () => {
    const api = host({ onAir: { ...inactiveDirectorState().onAir, battle: true } })
    const result = patch(api, 'graphic', { tower: { onAir: true, sof: true }, battle: { onAir: false } })
    expect(result?.body).toMatchObject({ changed: ['tower.onAir', 'tower.sof', 'battle.onAir'] })
    expect(api.setGraphicsOnAir).toHaveBeenCalledExactlyOnceWith({ tower: true, battle: false })
    expect(api.saveSettings).toHaveBeenCalledExactlyOnceWith({ tower: { towerSof: true } })
  })

  it('changes nothing if one graphic is wrong', () => {
    const api = host()
    expect(patch(api, 'graphic', { tower: { onAir: true }, battle: { trendLaps: 99 } })).toMatchObject({
      status: 400,
      body: { error: '"battle.trendLaps" must be 1 to 10' }
    })
    expect(patch(api, 'graphic', { tower: { onAir: true }, radar: { onAir: true } })?.status).toBe(400)
    expect(patch(api, 'graphic', { tower: true })?.status).toBe(400)
    expect(api.setGraphicsOnAir).not.toHaveBeenCalled()
  })

  it('refuses different values for a shared setting', () => {
    const api = host()
    expect(patch(api, 'graphic', { battle: { trendLaps: 5 }, gaps: { trendLaps: 6 } })?.status).toBe(400)
    expect(patch(api, 'graphic', { battle: { trendLaps: 5 }, gaps: { trendLaps: 5 } })?.status).toBe(200)
    expect(api.saveSettings).toHaveBeenCalledExactlyOnceWith({ battle: { trendLaps: 5 } })
  })
})

describe('presets', () => {
  it('lists the valid presets', () => {
    expect(call(host(), '/api/director/preset', 'GET')?.body).toMatchObject({ active: 'Sprint', presets: [{}, {}, {}, {}] })
  })

  it('switches by name or id', () => {
    const api = host()
    expect(call(api, '/api/director/preset/endurance')?.status).toBe(200)
    expect(api.activatePreset).toHaveBeenLastCalledWith('b')
    expect(call(api, '/api/director/preset/twice')?.status).toBe(409)
    call(api, '/api/director/preset/d')
    expect(api.activatePreset).toHaveBeenLastCalledWith('d')
    expect(call(api, '/api/director/preset/x')?.status).toBe(404)
  })
})

describe('GET', () => {
  it('lists cars, classes and events', () => {
    expect(call(host(), '/api/director/cars', 'GET')?.body).toMatchObject({ cars: [{ carNumber: '7' }, {}, {}], classes: [{}, {}] })
    expect(call(host(), '/api/director/events', 'GET')?.body).toEqual([])
    expect(call(host(), '/api/director/cars', 'PATCH')?.status).toBe(405)
  })

  it('returns values that PATCH accepts again', () => {
    const state = {
      battle: { aCarIdx: 0, bCarIdx: 3 },
      favoriteCarIdx: 5,
      rivalCarIdxs: [3],
      liveLapCarIdx: 3,
      historyCarIdxs: [0, 5],
      towerClassId: 2
    }
    for (const { id } of BROADCAST_GRAPHICS) {
      const values = call(host(state), `/api/director/graphic/${id}`, 'GET')?.body
      expect(patch(host(state), `graphic/${id}`, values)).toMatchObject({ status: 200, body: { changed: [], current: values } })
    }
    const all = call(host(state), '/api/director/graphic', 'GET')?.body
    expect(patch(host(state), 'graphic', all)).toMatchObject({ status: 200, body: { changed: [] } })
    const settings = call(host(), '/api/director/settings', 'GET')?.body
    expect(patch(host(), 'settings', settings)).toMatchObject({ status: 200, body: { changed: [] } })
  })

  it('names a car by carIdx if its number is not unique', () => {
    const twice = { ...frame(), cars: frame().cars.map((car) => ({ ...car, carNumber: '7' })) }
    const api = { ...host({ liveLapCarIdx: 3 }), frame: () => twice }
    expect(call(api, '/api/director/graphic/liveLap', 'GET')?.body).toMatchObject({ car: { carIdx: 3 } })
  })
})
