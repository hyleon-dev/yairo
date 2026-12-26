import {
  DEFAULT_OVERLAY_SETTINGS,
  isOverlaySupported,
  OVERLAY_SETTING_RANGES,
  type AnyOverlaySettings,
  type NumberRange,
  type OverlayConfig,
  type OverlayId,
  type PresetState,
  type SimulatorId
} from '../shared/types'
import {
  ApiError,
  checkNames,
  findPresetId,
  handleApi,
  parseBody,
  parseBoolean,
  parseNumber,
  parseObject,
  presetList,
  type ApiResponse
} from './api'

// HTTP API for the normal overlays: on/off, settings and presets of the active simulator.

export const OVERLAYS_API_PREFIX = '/api/overlays'

export interface OverlayChange {
  id: OverlayId
  enabled?: boolean
  settings: Record<string, unknown>
}

export interface OverlaysApiHost {
  simulator(): SimulatorId
  overlays(): OverlayConfig[]
  settings(id: OverlayId): AnyOverlaySettings
  save(changes: OverlayChange[]): void
  editMode(): boolean
  presets(): PresetState
  activatePreset(id: string): void
}

const RANGES: Partial<Record<string, NumberRange>> = OVERLAY_SETTING_RANGES
const DECIMAL_KEYS = ['scale', 'opacity']

// The delta bar has no panel background.
function settingKeys(id: OverlayId): string[] {
  return Object.keys(DEFAULT_OVERLAY_SETTINGS[id]).filter((key) => id !== 'delta-bar' || key !== 'opacity')
}

function supported(host: OverlaysApiHost): OverlayConfig[] {
  return host.overlays().filter((overlay) => isOverlaySupported(host.simulator(), overlay.id))
}

function findOverlay(host: OverlaysApiHost, id: string): OverlayConfig {
  const overlays = supported(host)
  const overlay = overlays.find((entry) => entry.id === id)
  if (!overlay) throw new ApiError(404, `no overlay "${id}", use ${overlays.map((entry) => entry.id).join(', ')}`)
  return overlay
}

function readOverlay(host: OverlaysApiHost, { id, enabled }: OverlayConfig): Record<string, unknown> {
  const settings = host.settings(id) as unknown as Record<string, unknown>
  return { enabled, ...Object.fromEntries(settingKeys(id).map((key) => [key, settings[key]])) }
}

function readAll(host: OverlaysApiHost): Record<string, unknown> {
  return Object.fromEntries(supported(host).map((overlay) => [overlay.id, readOverlay(host, overlay)]))
}

// Only fields that really change.
function planOverlay(host: OverlaysApiHost, overlay: OverlayConfig, body: Record<string, unknown>, prefix = ''): OverlayChange {
  const { id } = overlay
  const current = readOverlay(host, overlay)
  checkNames(body, Object.keys(current), prefix)
  const change: OverlayChange = { id, settings: {} }
  for (const [key, value] of Object.entries(body)) {
    const name = prefix + key
    const before = current[key]
    const next =
      typeof before === 'boolean'
        ? parseBoolean(value, name, before)
        : parseNumber(value, name, RANGES[key], !DECIMAL_KEYS.includes(key))
    if (next === before) continue
    if (key === 'enabled') change.enabled = next as boolean
    else change.settings[key] = next
  }
  return change
}

function changedNames({ enabled, settings }: OverlayChange): string[] {
  return [...(enabled === undefined ? [] : ['enabled']), ...Object.keys(settings)]
}

// Checks everything first, so a wrong value changes nothing.
function save(host: OverlaysApiHost, changes: OverlayChange[]): void {
  const real = changes.filter((change) => changedNames(change).length > 0)
  if (real.length > 0) host.save(real)
}

function handlePreset(method: string, name: string | undefined, host: OverlaysApiHost): unknown {
  if (name === undefined) {
    if (method !== 'GET') throw new ApiError(405, 'use GET, or POST preset/<name>')
    return presetList(host.presets())
  }
  if (method !== 'POST') throw new ApiError(405, 'use POST')
  const id = findPresetId(host.presets(), name)
  if (host.editMode()) throw new ApiError(409, 'overlays are in edit mode')
  host.activatePreset(id)
  return { ok: true, current: presetList(host.presets()) }
}

function handleRequest(method: string, [id, name, ...rest]: string[], bodyText: string, host: OverlaysApiHost): unknown {
  if (rest.length > 0 || (name !== undefined && id !== 'preset')) throw new ApiError(404, 'unknown path')
  if (id === 'preset') return handlePreset(method, name, host)

  const overlay = id === undefined ? null : findOverlay(host, id)
  if (method === 'GET') return overlay ? readOverlay(host, overlay) : readAll(host)
  // POST with a body is for tools without PATCH.
  if (method !== 'PATCH' && method !== 'POST') throw new ApiError(405, 'use GET or PATCH')

  const body = parseBody(bodyText)
  if (overlay) {
    const change = planOverlay(host, overlay, body)
    save(host, [change])
    return { ok: true, changed: changedNames(change), current: readOverlay(host, findOverlay(host, overlay.id)) }
  }
  const changes = Object.entries(body).map(([key, value]) =>
    planOverlay(host, findOverlay(host, key), parseObject(value, key), `${key}.`)
  )
  save(host, changes)
  const changed = changes.flatMap((change) => changedNames(change).map((key) => `${change.id}.${key}`))
  return { ok: true, changed, current: readAll(host) }
}

// null = not an API path.
export function handleOverlaysApi(method: string, url: URL, body: string, host: OverlaysApiHost): ApiResponse | null {
  return handleApi(url, OVERLAYS_API_PREFIX, (parts) => handleRequest(method, parts, body, host))
}
