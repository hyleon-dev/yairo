import type { ObsStatus } from '../../shared/obs'
import {
  BROADCAST_GRAPHICS,
  isBroadcastGraphicId,
  type BattlePair,
  type BroadcastGraphicId,
  type DirectorEvent,
  type DirectorFrame,
  type DirectorSettings,
  type DirectorState
} from '../../shared/director'
import {
  CAMERA_API_TARGETS,
  GRAPHIC_API_FIELDS,
  SETTINGS_API_FIELDS,
  SETTINGS_API_GROUPS,
  STATE_API_FIELDS,
  type SettingsGroup
} from '../../shared/directorApi'
import { isCameraTarget } from '../../shared/cameraTargets'
import type { CameraTarget, PresetState } from '../../shared/types'
import {
  ApiError,
  checkNames,
  findPresetId,
  handleApi,
  invalid,
  parseBody,
  parseObject,
  presetList,
  type ApiResponse
} from '../api'
import { closestBattle, parseCar, parseIndex, showCar } from './directorApiCars'
import { applyChanges, planChanges, readFields, type FieldChange } from './directorApiFields'

// HTTP API for Stream Deck tools like Bitfocus Companion.
// PATCH changes state and settings (fields in shared/directorApi.ts), POST runs actions.

export const DIRECTOR_API_PREFIX = '/api/director'

export type SettingsPatches = Partial<Record<SettingsGroup, Record<string, unknown>>>

export interface DirectorApiHost {
  state(): DirectorState
  frame(): DirectorFrame | null
  settings(): DirectorSettings
  events(): DirectorEvent[]
  setGraphicsOnAir(onAir: Partial<Record<BroadcastGraphicId, boolean>>): void
  focusCamera(carIdx: number): void
  // False if the target is not available in this sim.
  focusCameraTarget(target: CameraTarget): boolean
  setSimUiHidden(hidden: boolean): void
  setBattle(pair: BattlePair | null): void
  setBattleTrendVisible(visible: boolean): void
  setGapsTrendVisible(visible: boolean): void
  setFocusCar(carIdx: number | null): void
  setLowerThirdCar(carIdx: number | null): void
  setFavoriteCar(carIdx: number | null): void
  // null = the favorite car.
  setPitWindowCar(carIdx: number | null): void
  setPitWindowExtra(sec: number): void
  // null = the camera car.
  setLiveLapCar(carIdx: number | null): void
  // null = the favorite car.
  setStintsCar(carIdx: number | null): void
  setHistoryCars(carIdxs: number[] | null): void
  setRivals(carIdxs: number[]): void
  setCameraHold(hold: boolean): void
  showEvent(id: number): void
  // Error text if nothing plays, null = started.
  replayEvent(id: number): string | null
  replayLatest(): string | null
  playHighlights(): string | null
  replayLive(): void
  // Error text if no mark was set.
  mark(): string | null
  setOverlaysHidden(hidden: boolean): void
  saveSettings(patches: SettingsPatches): void
  setTowerClass(classId: number | null): void
  obs(): Pick<ObsStatus, 'state' | 'currentScene' | 'scenes'>
  // Error text if OBS cannot switch, null = switching.
  setObsScene(scene: string): string | null
  presets(): PresetState
  activatePreset(id: string): void
}

function readState(host: DirectorApiHost): unknown {
  const { active, onAir, banner, replay, highlightIds } = host.state()
  const frame = host.frame()
  const cameraCarIdx = frame?.camera?.carIdx ?? null
  return {
    active,
    onAir,
    ...readFields(host, STATE_API_FIELDS),
    cameraCar: cameraCarIdx === null ? null : showCar(host, cameraCarIdx),
    obs: host.obs(),
    banner,
    replay,
    highlightIds,
    pitWindow: frame?.pitWindow ?? null,
    liveLap: frame?.liveLap ?? null
  }
}

function readCars(host: DirectorApiHost): unknown {
  const frame = host.frame()
  return {
    classes: frame?.classes.map(({ classId, className }) => ({ classId, className })) ?? [],
    cars:
      frame?.cars.map((car) => ({
        carIdx: car.carIdx,
        carNumber: car.carNumber,
        code: car.code,
        name: car.name,
        classId: car.classId,
        classPosition: car.classPosition,
        status: car.status
      })) ?? []
  }
}

// Newest first, for replay/event/<id>.
function readEvents(host: DirectorApiHost): unknown {
  return host.events().map((event) => ({
    id: event.id,
    type: event.type,
    sessionTimeSec: event.sessionTimeSec,
    car: event.car && showCar(host, event.car.carIdx),
    code: event.car?.code ?? null
  }))
}

function replayAction(host: DirectorApiHost, action: string | undefined, id: string | undefined): string | null {
  switch (action) {
    case 'event':
      return host.replayEvent(parseIndex(id, 'event id'))
    case 'latest':
      return host.replayLatest()
    case 'highlights':
      return host.playHighlights()
    case 'mark':
      return host.mark()
    case 'live':
      host.replayLive()
      return null
    default:
      throw new ApiError(404, 'use replay/event/<id>, latest, highlights, mark or live')
  }
}

// Body: { "car": "7" } or { "target": "favorite" }.
function cameraAction(host: DirectorApiHost, body: Record<string, unknown>): void {
  checkNames(body, ['car', 'target'])
  const { car, target } = body
  if ((car === undefined) === (target === undefined)) throw new ApiError(400, 'use "car" or "target"')
  if (car !== undefined) return host.focusCamera(parseCar(host, car, 'car'))
  if (target === 'closestBattle') return host.focusCamera(closestBattle(host).behindCarIdx)
  if (target === 'favorite') {
    const { favoriteCarIdx } = host.state()
    if (favoriteCarIdx === null) throw new ApiError(404, 'no favorite car')
    return host.focusCamera(parseCar(host, { carIdx: favoriteCarIdx }, 'favorite'))
  }
  if (!isCameraTarget(target)) throw invalid('target', `one of ${CAMERA_API_TARGETS.join(', ')}`)
  if (!host.focusCameraTarget(target)) throw new ApiError(404, `camera ${target} is not available`)
}

function handleAction(host: DirectorApiHost, [group, a, b, ...rest]: string[], bodyText: string): void {
  if (rest.length > 0) throw new ApiError(404, 'unknown action')
  switch (group) {
    case 'camera':
      if (a !== undefined) throw new ApiError(404, 'use POST camera with a body, e.g. {"car": "7"}')
      return cameraAction(host, parseBody(bodyText))
    case 'event': {
      if (a !== 'latest' || b !== 'show') throw new ApiError(404, 'use event/latest/show')
      const latest = host.events()[0]
      if (!latest) throw new ApiError(404, 'no event yet')
      return host.showEvent(latest.id)
    }
    case 'replay': {
      const error = replayAction(host, a, b)
      if (error !== null) throw new ApiError(409, error)
      return
    }
    case 'obs': {
      // Scene names are URL-encoded, e.g. obs/scene/Race%20Cam.
      if (a !== 'scene' || !b) throw new ApiError(404, 'use obs/scene/<name>')
      const error = host.setObsScene(b)
      if (error) throw new ApiError(409, error)
      return
    }
    case 'preset':
      if (a === undefined || b !== undefined) throw new ApiError(404, 'use preset/<name>')
      return host.activatePreset(findPresetId(host.presets(), a))
    default:
      throw new ApiError(404, 'unknown action')
  }
}

// Something to read with GET, most of it can be changed with PATCH.
interface ApiResource {
  read(): unknown
  plan?(body: Record<string, unknown>): FieldChange[]
  // Also works while the director is closed.
  always?: boolean
}

function graphicResource(host: DirectorApiHost, id: string | undefined): ApiResource {
  if (id === undefined) {
    return {
      read: () => Object.fromEntries(BROADCAST_GRAPHICS.map((info) => [info.id, readFields(host, GRAPHIC_API_FIELDS[info.id], info.id)])),
      plan: (body) =>
        Object.entries(body).flatMap(([key, value]) => {
          if (!isBroadcastGraphicId(key)) throw new ApiError(400, `unknown graphic "${key}"`)
          return planChanges(host, GRAPHIC_API_FIELDS[key], parseObject(value, key), key, `${key}.`)
        })
    }
  }
  if (!isBroadcastGraphicId(id)) throw new ApiError(404, `unknown graphic ${id}`)
  return {
    read: () => readFields(host, GRAPHIC_API_FIELDS[id], id),
    plan: (body) => planChanges(host, GRAPHIC_API_FIELDS[id], body, id)
  }
}

// { "events.bannerSec": 5 } <-> { events: { bannerSec: 5 } }
function groupFields(flat: Record<string, unknown>): Record<string, Record<string, unknown>> {
  const groups: Record<string, Record<string, unknown>> = {}
  for (const [name, value] of Object.entries(flat)) {
    const [group, key] = name.split('.')
    groups[group] = { ...groups[group], [key]: value }
  }
  return groups
}

function flattenGroups(body: Record<string, unknown>): Record<string, unknown> {
  checkNames(body, SETTINGS_API_GROUPS)
  return Object.fromEntries(
    Object.entries(body).flatMap(([group, values]) =>
      Object.entries(parseObject(values, group)).map(([key, value]) => [`${group}.${key}`, value])
    )
  )
}

function findResource(host: DirectorApiHost, [name, id, ...rest]: string[]): ApiResource | null {
  if (name === 'graphic') {
    if (rest.length > 0) throw new ApiError(404, `use PATCH graphic/${id} with a body, e.g. {"onAir": true}`)
    return graphicResource(host, id)
  }
  if (id !== undefined) return null
  switch (name) {
    case 'state':
      return { always: true, read: () => readState(host), plan: (body) => planChanges(host, STATE_API_FIELDS, body) }
    case 'settings':
      return {
        read: () => groupFields(readFields(host, SETTINGS_API_FIELDS)),
        plan: (body) => planChanges(host, SETTINGS_API_FIELDS, flattenGroups(body))
      }
    case 'cars':
      return { read: () => readCars(host) }
    case 'events':
      return { read: () => readEvents(host) }
    case 'preset':
      return { read: () => presetList(host.presets()) }
    default:
      return null
  }
}

function handleRequest(method: string, parts: string[], bodyText: string, host: DirectorApiHost): unknown {
  const resource = findResource(host, parts)
  // POST with a body is for tools without PATCH.
  const allowed = resource ? ['GET', ...(resource.plan ? ['PATCH', 'POST'] : [])] : ['POST']
  if (!allowed.includes(method)) throw new ApiError(405, `use ${resource?.plan ? 'GET or PATCH' : allowed[0]}`)
  // The settings come from the preset, which is loaded with the director.
  if (!(method === 'GET' && resource?.always) && !host.state().active) {
    throw new ApiError(409, 'TV director is not running')
  }
  if (resource && method === 'GET') return resource.read()
  if (!resource?.plan) {
    handleAction(host, parts, bodyText)
    return { ok: true }
  }
  const changed = applyChanges(host, resource.plan(parseBody(bodyText)))
  return { ok: true, changed, current: resource.read() }
}

// null = not an API path.
export function handleDirectorApi(method: string, url: URL, body: string, host: DirectorApiHost): ApiResponse | null {
  return handleApi(url, DIRECTOR_API_PREFIX, (parts) => handleRequest(method, parts, body, host))
}
