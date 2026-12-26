import {
  availableTowerModes,
  DIRECTOR_SETTING_OPTIONS,
  DIRECTOR_SETTING_RANGES,
  HISTORY_MAX_CARS,
  isAllowedDirectorText,
  MAX_RIVALS,
  PIT_WINDOW_EXTRA_RANGE,
  type BattlePair,
  type BroadcastGraphicId
} from '../../shared/director'
import { defaultSetting, type ApiField, type ApiFields, type ApiStateFieldId, type SettingsGroup } from '../../shared/directorApi'
import type { DirectorApiHost, SettingsPatches } from './directorApi'
import { ApiError, checkNames, invalid, parseBoolean, parseNumber } from '../api'
import { closestBattle, parseCar, showCar } from './directorApiCars'

type SettingField = Extract<ApiField, { group: SettingsGroup }>
type Parsed = Map<ApiStateFieldId, unknown>

interface StateHandler<T> {
  read(host: DirectorApiHost, graphic?: BroadcastGraphicId): T
  // Throws ApiError for a wrong value. parsed has the state fields before this one.
  parse(host: DirectorApiHost, value: unknown, name: string, current: T, parsed: Parsed): T
  write(host: DirectorApiHost, value: T, graphic?: BroadcastGraphicId): void
  // Form used in the API, without it the value itself.
  show?(host: DirectorApiHost, value: T): unknown
}

function next<T>(list: readonly T[], current: T): T {
  return list[(list.indexOf(current) + 1) % list.length]
}

function parseCars(host: DirectorApiHost, value: unknown, name: string, max: number): number[] {
  if (!Array.isArray(value) || value.length > max) throw invalid(name, `a list of up to ${max} cars, e.g. ["7", "12"]`)
  const cars = value.map((entry) => parseCar(host, entry, name))
  if (new Set(cars).size !== cars.length) throw invalid(name, 'a list of different cars')
  return cars
}

function booleanState(
  read: (host: DirectorApiHost, graphic?: BroadcastGraphicId) => boolean,
  write: StateHandler<boolean>['write']
): StateHandler<boolean> {
  return { read, write, parse: (_host, value, name, current) => parseBoolean(value, name, current) }
}

function carState(
  read: (host: DirectorApiHost) => number | null,
  write: StateHandler<number | null>['write']
): StateHandler<number | null> {
  return {
    read,
    write,
    parse: (host, value, name) => (value === null ? null : parseCar(host, value, name)),
    show: (host, carIdx) => (carIdx === null ? null : showCar(host, carIdx))
  }
}

const battlePair: StateHandler<BattlePair | null> = {
  read: (host) => host.state().battle,
  write: (host, pair) => host.setBattle(pair),
  parse: (host, value, name) => {
    if (value === null) return null
    if (value === 'closest') {
      const { aheadCarIdx, behindCarIdx } = closestBattle(host)
      return { aCarIdx: aheadCarIdx, bCarIdx: behindCarIdx }
    }
    const cars = parseCars(host, value, name, 2)
    if (cars.length !== 2) throw invalid(name, 'two cars, "closest" or null')
    return { aCarIdx: cars[0], bCarIdx: cars[1] }
  },
  show: (host, pair) => pair && [showCar(host, pair.aCarIdx), showCar(host, pair.bCarIdx)]
}

const historyCars: StateHandler<number[] | null> = {
  read: (host) => host.state().historyCarIdxs,
  write: (host, cars) => host.setHistoryCars(cars),
  parse: (host, value, name) => {
    if (value === null) return null
    const cars = parseCars(host, value, name, HISTORY_MAX_CARS)
    if (cars.length === 0) throw invalid(name, 'a list with at least one car, or null for automatic')
    return cars
  },
  show: (host, cars) => cars && cars.map((carIdx) => showCar(host, carIdx))
}

const rivals: StateHandler<number[]> = {
  read: (host) => host.state().rivalCarIdxs,
  write: (host, cars) => host.setRivals(cars),
  parse: (host, value, name, _current, parsed) => {
    const cars = parseCars(host, value, name, MAX_RIVALS)
    const favorite = parsed.has('favorite') ? parsed.get('favorite') : host.state().favoriteCarIdx
    if (cars.some((carIdx) => carIdx === favorite)) throw invalid(name, 'cars other than the favorite')
    return cars
  },
  show: (host, cars) => cars.map((carIdx) => showCar(host, carIdx))
}

const towerClass: StateHandler<number | null> = {
  read: (host) => host.state().towerClassId,
  write: (host, classId) => host.setTowerClass(classId),
  parse: (host, value, name, current) => {
    if (value === null) return null
    const classIds = host.frame()?.classes.map((entry) => entry.classId) ?? []
    if (classIds.length === 0) throw new ApiError(404, 'no classes yet')
    if (value === 'next') return next(classIds, current !== null && classIds.includes(current) ? current : classIds[0])
    if (typeof value !== 'number' || !classIds.includes(value)) {
      throw invalid(name, `one of ${classIds.join(', ')}, "next" or null`)
    }
    return value
  }
}

const simUiHidden: StateHandler<boolean | null> = {
  read: (host) => host.frame()?.simUiHidden ?? null,
  write: (host, hidden) => host.setSimUiHidden(hidden === true),
  parse: (_host, value, name, current) => {
    if (current === null) throw new ApiError(409, `"${name}" is not available in this sim`)
    return parseBoolean(value, name, current)
  }
}

const STATE_HANDLERS: { [K in ApiStateFieldId]: StateHandler<unknown> } = {
  onAir: booleanState(
    (host, graphic) => host.state().onAir[graphic!],
    (host, onAir, graphic) => host.setGraphicsOnAir({ [graphic!]: onAir })
  ),
  battlePair,
  battleTrend: booleanState((host) => host.state().battleTrendVisible, (host, on) => host.setBattleTrendVisible(on)),
  gapsTrend: booleanState((host) => host.state().gapsTrendVisible, (host, on) => host.setGapsTrendVisible(on)),
  focusCar: carState((host) => host.state().focusCarIdx, (host, car) => host.setFocusCar(car)),
  lowerThirdCar: carState((host) => host.state().lowerThirdCarIdx, (host, car) => host.setLowerThirdCar(car)),
  pitWindowCar: carState((host) => host.state().pitWindowCarIdx, (host, car) => host.setPitWindowCar(car)),
  pitWindowExtraSec: {
    read: (host) => host.state().pitWindowExtraSec,
    write: (host, sec) => host.setPitWindowExtra(sec as number),
    parse: (_host, value, name) => parseNumber(value, name, PIT_WINDOW_EXTRA_RANGE, true)
  },
  liveLapCar: carState((host) => host.state().liveLapCarIdx, (host, car) => host.setLiveLapCar(car)),
  stintsCar: carState((host) => host.state().stintsCarIdx, (host, car) => host.setStintsCar(car)),
  historyCars,
  towerClass,
  favorite: carState((host) => host.state().favoriteCarIdx, (host, car) => host.setFavoriteCar(car)),
  rivals,
  cameraHold: booleanState((host) => host.state().cameraHold, (host, hold) => host.setCameraHold(hold)),
  overlaysHidden: booleanState((host) => host.state().overlaysHidden, (host, hidden) => host.setOverlaysHidden(hidden)),
  simUiHidden
}

function readSetting(host: DirectorApiHost, { group, key }: SettingField): unknown {
  return (host.settings()[group] as Record<string, unknown>)[key]
}

function parseSetting(host: DirectorApiHost, field: SettingField, value: unknown, name: string): unknown {
  const { group, key } = field
  const fallback = defaultSetting(group, key)
  const current = readSetting(host, field)
  if (typeof fallback === 'boolean') return parseBoolean(value, name, current === true)
  if (typeof fallback === 'number') {
    const range = DIRECTOR_SETTING_RANGES[key]
    return parseNumber(value, name, range, range !== undefined && Number.isInteger(range.min))
  }
  if (typeof value !== 'string') throw invalid(name, 'text')
  const options = DIRECTOR_SETTING_OPTIONS[key]
  if (options && value === 'next') {
    return next<unknown>(group === 'tower' && key === 'mode' ? availableTowerModes(host.frame()) : options, current)
  }
  if (!isAllowedDirectorText(key, value)) {
    throw invalid(name, options ? `"next" or one of ${options.join(', ')}` : 'a color like "#2ec4b6"')
  }
  return value
}

export function readFields(host: DirectorApiHost, fields: ApiFields, graphic?: BroadcastGraphicId): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(fields).map(([name, field]) => {
      if ('group' in field) return [name, readSetting(host, field)]
      const { read, show } = STATE_HANDLERS[field.state]
      const value = read(host, graphic)
      return [name, show ? show(host, value) : value]
    })
  )
}

export interface FieldChange {
  name: string
  field: ApiField
  value: unknown
  graphic?: BroadcastGraphicId
}

// Checks the whole body and changes nothing yet. Fields that already have the value are left out.
export function planChanges(
  host: DirectorApiHost,
  fields: ApiFields,
  body: Record<string, unknown>,
  graphic?: BroadcastGraphicId,
  prefix = ''
): FieldChange[] {
  checkNames(body, Object.keys(fields), prefix)
  const changes: FieldChange[] = []
  const parsed: Parsed = new Map()
  for (const [key, field] of Object.entries(fields)) {
    if (!(key in body)) continue
    const name = prefix + key
    let current: unknown
    let value: unknown
    if ('group' in field) {
      current = readSetting(host, field)
      value = parseSetting(host, field, body[key], name)
    } else {
      const handler = STATE_HANDLERS[field.state]
      current = handler.read(host, graphic)
      value = handler.parse(host, body[key], name, current, parsed)
      parsed.set(field.state, value)
    }
    if (JSON.stringify(value) !== JSON.stringify(current)) changes.push({ name, field, value, graphic })
  }
  return changes
}

// Some values belong to several graphics, one request must not set them to different values.
function checkConflicts(changes: FieldChange[]): void {
  const seen = new Map<string, FieldChange>()
  for (const change of changes) {
    const { field, graphic } = change
    const target = 'group' in field ? `${field.group}.${field.key}` : field.state === 'onAir' ? `onAir ${graphic}` : field.state
    const other = seen.get(target)
    if (other && JSON.stringify(other.value) !== JSON.stringify(change.value)) {
      throw new ApiError(400, `"${other.name}" and "${change.name}" are the same value, set it once`)
    }
    seen.set(target, change)
  }
}

// Returns the names of the changed fields.
export function applyChanges(host: DirectorApiHost, changes: FieldChange[]): string[] {
  checkConflicts(changes)
  const patches: SettingsPatches = {}
  const onAir: Partial<Record<BroadcastGraphicId, boolean>> = {}
  for (const { field, value, graphic } of changes) {
    if ('group' in field) patches[field.group] = { ...patches[field.group], [field.key]: value }
    else if (field.state === 'onAir') onAir[graphic!] = value as boolean
  }
  if (Object.keys(patches).length > 0) host.saveSettings(patches)
  for (const { field, value } of changes) {
    if ('state' in field && field.state !== 'onAir') STATE_HANDLERS[field.state].write(host, value)
  }
  // Last and all at once, so the graphics come on together and with their new values.
  if (Object.keys(onAir).length > 0) host.setGraphicsOnAir(onAir)
  return changes.map((change) => change.name)
}
