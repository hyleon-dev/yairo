import type { ObsStatus } from '../../shared/obs'
import {
  availableTowerModes,
  TOWER_MODES,
  isBroadcastGraphicId,
  type BattlePair,
  type BroadcastGraphicId,
  type DirectorEvent,
  type DirectorFrame,
  type DirectorSettings,
  type DirectorState,
  type TowerMode
} from '../../shared/director'
import { closestPair, findBattles, type ClosestPair } from '../../shared/battleFinder'
import { isCameraTarget } from '../../shared/cameraTargets'
import type { CameraTarget } from '../../shared/types'

// HTTP API for Stream Deck tools like Bitfocus Companion (see dev-docs/plan-tv-director.md, 6.4).

export const DIRECTOR_API_PREFIX = '/api/director'

export interface DirectorApiHost {
  state(): DirectorState
  frame(): DirectorFrame | null
  settings(): DirectorSettings
  events(): DirectorEvent[]
  setGraphicOnAir(id: BroadcastGraphicId, onAir: boolean): void
  focusCamera(carIdx: number): void
  // False if the target is not available in this sim.
  focusCameraTarget(target: CameraTarget): boolean
  setSimUiHidden(hidden: boolean): void
  setBattle(pair: BattlePair | null): void
  setFocusCar(carIdx: number | null): void
  setLowerThirdCar(carIdx: number | null): void
  setFavoriteCar(carIdx: number | null): void
  // null = the favorite car.
  setPitWindowCar(carIdx: number | null): void
  // null = the camera car.
  setLiveLapCar(carIdx: number | null): void
  // null = the favorite car.
  setStintsCar(carIdx: number | null): void
  setHistoryCars(carIdxs: number[] | null): void
  toggleRival(carIdx: number): void
  clearRivals(): void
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
  setTowerMode(mode: TowerMode): void
  setTowerClass(classId: number | null): void
  obs(): Pick<ObsStatus, 'state' | 'currentScene' | 'scenes'>
  // Error text if OBS cannot switch, null = switching.
  setObsScene(scene: string): string | null
}

export interface ApiResponse {
  status: number
  body: unknown
}

class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

const STATE_EVENT_COUNT = 10

function publicState(host: DirectorApiHost) {
  const state = host.state()
  const frame = host.frame()
  return {
    active: state.active,
    onAir: state.onAir,
    overlaysHidden: state.overlaysHidden,
    battle: state.battle,
    focusCarIdx: state.focusCarIdx,
    lowerThirdCarIdx: state.lowerThirdCarIdx,
    favoriteCarIdx: state.favoriteCarIdx,
    pitWindowCarIdx: state.pitWindowCarIdx,
    pitWindow: frame?.pitWindow ?? null,
    liveLapCarIdx: state.liveLapCarIdx,
    liveLap: frame?.liveLap ?? null,
    stintsCarIdx: state.stintsCarIdx,
    historyCarIdxs: frame?.historyCarIdxs ?? [],
    historyAuto: state.historyCarIdxs === null,
    rivalCarIdxs: state.rivalCarIdxs,
    cameraHold: state.cameraHold,
    tower: { mode: host.settings().tower.mode, classId: state.towerClassId },
    obs: host.obs(),
    banner: state.banner,
    replay: state.replay,
    highlightIds: state.highlightIds,
    // Newest first, for replay/event/<id>.
    events: host.events().slice(0, STATE_EVENT_COUNT).map((event) => ({
      id: event.id,
      type: event.type,
      sessionTimeSec: event.sessionTimeSec,
      code: event.car?.code ?? null
    })),
    cameraCarIdx: frame?.camera?.carIdx ?? null,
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

function parseIndex(value: string | null | undefined, what: string): number {
  if (value === null || value === undefined || !/^\d+$/.test(value)) throw new ApiError(400, `invalid ${what}`)
  return Number(value)
}

function carByIdx(host: DirectorApiHost, value: string | null | undefined): number {
  const carIdx = parseIndex(value, 'carIdx')
  if (!host.frame()?.cars.some((car) => car.carIdx === carIdx)) throw new ApiError(404, `no car with carIdx ${carIdx}`)
  return carIdx
}

// Car number as shown on the car, e.g. "7" or "007".
function carByNumber(host: DirectorApiHost, value: string | null | undefined): number {
  const car = host.frame()?.cars.find((entry) => entry.carNumber === value)
  if (!car) throw new ApiError(404, `no car with number ${value ?? ''}`)
  return car.carIdx
}

function closestBattle(host: DirectorApiHost): ClosestPair {
  const pair = closestPair(findBattles(host.frame(), host.settings().battleFinder), host.state().towerClassId)
  if (!pair) throw new ApiError(404, 'no close battle')
  return pair
}

function next<T>(list: readonly T[], current: T): T {
  return list[(list.indexOf(current) + 1) % list.length]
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

function handleAction(host: DirectorApiHost, parts: string[], query: URLSearchParams): void {
  const state = host.state()
  const [group, a, b] = parts
  switch (group) {
    case 'graphic': {
      if (!isBroadcastGraphicId(a)) throw new ApiError(404, `unknown graphic ${a ?? ''}`)
      const onAir = b === 'on' ? true : b === 'off' ? false : b === 'toggle' ? !state.onAir[a] : null
      if (onAir === null) throw new ApiError(404, 'use on, off or toggle')
      host.setGraphicOnAir(a, onAir)
      return
    }
    case 'camera':
      if (a === 'battle' && b === 'closest') {
        host.focusCamera(closestBattle(host).behindCarIdx)
        return
      }
      if (isCameraTarget(a)) {
        if (!host.focusCameraTarget(a)) throw new ApiError(404, `camera ${a} is not available`)
        return
      }
      if (a === 'hold') {
        const hold = b === 'on' ? true : b === 'off' ? false : b === 'toggle' ? !state.cameraHold : null
        if (hold === null) throw new ApiError(404, 'use camera/hold/on, off or toggle')
        host.setCameraHold(hold)
        return
      }
      if (a === 'favorite') {
        if (state.favoriteCarIdx === null) throw new ApiError(404, 'no favorite car')
        host.focusCamera(carByIdx(host, String(state.favoriteCarIdx)))
        return
      }
      host.focusCamera(a === 'number' ? carByNumber(host, b) : carByIdx(host, a))
      return
    case 'battle': {
      if (a === 'clear') return host.setBattle(null)
      if (a === 'closest') {
        const pair = closestBattle(host)
        host.setBattle({ aCarIdx: pair.aheadCarIdx, bCarIdx: pair.behindCarIdx })
        return
      }
      const byNumber = query.has('aNumber') || query.has('bNumber')
      const pick = (key: 'a' | 'b') =>
        byNumber ? carByNumber(host, query.get(`${key}Number`)) : carByIdx(host, query.get(key))
      const pair = { aCarIdx: pick('a'), bCarIdx: pick('b') }
      if (pair.aCarIdx === pair.bCarIdx) throw new ApiError(400, 'a and b must be different cars')
      host.setBattle(pair)
      return
    }
    case 'focus':
      if (a === 'clear') return host.setFocusCar(null)
      host.setFocusCar(a === 'number' ? carByNumber(host, b) : carByIdx(host, a))
      return
    case 'favorite':
      if (a === 'clear') return host.setFavoriteCar(null)
      host.setFavoriteCar(a === 'number' ? carByNumber(host, b) : carByIdx(host, a))
      return
    case 'rival':
      if (a === 'clear') return host.clearRivals()
      host.toggleRival(a === 'number' ? carByNumber(host, b) : carByIdx(host, a))
      return
    case 'pitwindow':
      if (a === 'clear') return host.setPitWindowCar(null)
      host.setPitWindowCar(a === 'number' ? carByNumber(host, b) : carByIdx(host, a))
      return
    case 'livelap':
      if (a === 'clear') return host.setLiveLapCar(null)
      host.setLiveLapCar(a === 'number' ? carByNumber(host, b) : carByIdx(host, a))
      return
    case 'stints':
      if (a === 'clear') return host.setStintsCar(null)
      host.setStintsCar(a === 'number' ? carByNumber(host, b) : carByIdx(host, a))
      return
    case 'history': {
      if (a === 'auto') return host.setHistoryCars(null)
      const values = (a === 'number' ? b : a)?.split(',') ?? []
      host.setHistoryCars(values.map((value) => (a === 'number' ? carByNumber(host, value) : carByIdx(host, value))))
      return
    }
    case 'lowerthird':
      if (a === 'clear') return host.setLowerThirdCar(null)
      host.setLowerThirdCar(a === 'number' ? carByNumber(host, b) : carByIdx(host, a))
      return
    case 'event': {
      if (a !== 'latest' || b !== 'show') throw new ApiError(404, 'use event/latest/show')
      const latest = host.events()[0]
      if (!latest) throw new ApiError(404, 'no event yet')
      host.showEvent(latest.id)
      return
    }
    case 'replay': {
      const error = replayAction(host, a, b)
      if (error !== null) throw new ApiError(409, error)
      return
    }
    case 'sim': {
      const current = host.frame()?.simUiHidden ?? null
      if (a !== 'ui' || current === null) throw new ApiError(404, 'use sim/ui/... in a sim that can hide its UI')
      const hidden = b === 'hide' ? true : b === 'show' ? false : b === 'toggle' ? !current : null
      if (hidden === null) throw new ApiError(404, 'use show, hide or toggle')
      host.setSimUiHidden(hidden)
      return
    }
    case 'overlays': {
      const hidden = a === 'hide' ? true : a === 'show' ? false : a === 'toggle' ? !state.overlaysHidden : null
      if (hidden === null) throw new ApiError(404, 'use show, hide or toggle')
      host.setOverlaysHidden(hidden)
      return
    }
    case 'tower':
      if (a === 'mode') {
        const mode = b === 'next' ? next(availableTowerModes(host.frame()), host.settings().tower.mode) : b
        if (!TOWER_MODES.includes(mode as TowerMode)) throw new ApiError(404, `use next or one of ${TOWER_MODES.join(', ')}`)
        host.setTowerMode(mode as TowerMode)
        return
      }
      if (a === 'class') {
        const classIds = host.frame()?.classes.map((entry) => entry.classId) ?? []
        if (classIds.length === 0) throw new ApiError(404, 'no classes yet')
        if (b === 'next') {
          const current = classIds.includes(state.towerClassId ?? -1) ? state.towerClassId! : classIds[0]
          host.setTowerClass(next(classIds, current))
          return
        }
        const classId = parseIndex(b, 'classId')
        if (!classIds.includes(classId)) throw new ApiError(404, `no class ${classId}`)
        host.setTowerClass(classId)
        return
      }
      throw new ApiError(404, 'use tower/mode/... or tower/class/...')
    case 'obs': {
      // Scene names are URL-encoded, e.g. obs/scene/Race%20Cam.
      if (a !== 'scene' || !b) throw new ApiError(404, 'use obs/scene/<name>')
      const error = host.setObsScene(b)
      if (error) throw new ApiError(409, error)
      return
    }
    default:
      throw new ApiError(404, 'unknown action')
  }
}

// null = not an API path.
export function handleDirectorApi(method: string, url: URL, host: DirectorApiHost): ApiResponse | null {
  if (url.pathname !== DIRECTOR_API_PREFIX && !url.pathname.startsWith(`${DIRECTOR_API_PREFIX}/`)) return null
  const parts = url.pathname.slice(DIRECTOR_API_PREFIX.length).split('/').filter(Boolean).map(decodeURIComponent)

  try {
    if (parts.length === 1 && parts[0] === 'state') {
      if (method !== 'GET') throw new ApiError(405, 'use GET')
      return { status: 200, body: publicState(host) }
    }
    if (method !== 'POST') throw new ApiError(405, 'use POST')
    if (!host.state().active) throw new ApiError(409, 'TV director is not running')
    handleAction(host, parts, url.searchParams)
    return { status: 200, body: { ok: true, state: publicState(host) } }
  } catch (error) {
    if (error instanceof ApiError) return { status: error.status, body: { ok: false, error: error.message } }
    throw error
  }
}
