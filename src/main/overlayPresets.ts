import { app } from 'electron'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import {
  DEFAULT_OVERLAY_SETTINGS,
  OVERLAY_SETTING_RANGES,
  SIMULATOR_IDS,
  type AnyOverlaySettings,
  type OverlayBounds,
  type OverlayConfig,
  type OverlayId,
  type PresetState,
  type SimulatorId
} from '../shared/types'
import type { ConfigStore } from './configStore'
import { DEFAULT_OVERLAYS, mergeOverlays } from './overlayLayout'
import { PresetManager } from './presetManager'
import { clampSetting, sanitizeSettingGroups, type PresetBody, type PresetKind } from './presetStore'
import { isRecord } from '../shared/utils'

const BODY_KEYS = new Set(['targetLapTimeSec', 'layout', 'overlaySettings'])

type LayoutEntry = Pick<OverlayConfig, 'id' | 'enabled' | 'bounds'>

function layoutEntry({ id, enabled, bounds }: OverlayConfig): LayoutEntry {
  return { id, enabled, bounds }
}

function defaultBody(): PresetBody {
  return {
    targetLapTimeSec: 0,
    layout: DEFAULT_OVERLAYS.map(layoutEntry),
    overlaySettings: structuredClone(DEFAULT_OVERLAY_SETTINGS)
  }
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

export function sanitizeBounds(value: unknown): OverlayBounds | null {
  if (!isRecord(value)) return null
  const { x, y, width, height } = value
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(width) || !isFiniteNumber(height)) return null
  if (width <= 0 || height <= 0) return null
  return { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }
}

function sanitizeLayout(layout: unknown[], dropUnknown: boolean): { layout: unknown[]; corrected: number } {
  let corrected = 0
  const seen = new Set<string>()
  const result: unknown[] = []
  for (const entry of layout) {
    if (!isRecord(entry) || typeof entry.id !== 'string') {
      corrected++
      continue
    }
    const def = DEFAULT_OVERLAYS.find((overlay) => overlay.id === entry.id)
    if (!def) {
      if (!dropUnknown) result.push(entry)
      continue
    }
    if (seen.has(def.id)) {
      corrected++
      continue
    }
    seen.add(def.id)

    const fixed: Record<string, unknown> = dropUnknown ? { id: def.id } : { ...entry }
    if (typeof entry.enabled === 'boolean') {
      fixed.enabled = entry.enabled
    } else {
      if (entry.enabled !== undefined) corrected++
      fixed.enabled = def.enabled
    }
    const bounds = sanitizeBounds(entry.bounds)
    if (!bounds && entry.bounds !== undefined) corrected++
    fixed.bounds = bounds ?? def.bounds
    result.push(fixed)
  }
  return { layout: result, corrected }
}

const DEFAULTS_BY_ID = DEFAULT_OVERLAY_SETTINGS as unknown as Partial<Record<string, Record<string, unknown>>>

function sanitizeOverlayBody(body: PresetBody, dropUnknown: boolean): number {
  let corrected = 0

  const target = body.targetLapTimeSec
  if (target !== undefined && !(isFiniteNumber(target) && target >= 0)) {
    delete body.targetLapTimeSec
    corrected++
  }

  if (Array.isArray(body.layout)) {
    const result = sanitizeLayout(body.layout, dropUnknown)
    body.layout = result.layout
    corrected += result.corrected
  } else if (body.layout !== undefined) {
    delete body.layout
    corrected++
  }

  if (isRecord(body.overlaySettings)) {
    corrected += sanitizeSettingGroups(body.overlaySettings, DEFAULTS_BY_ID, OVERLAY_SETTING_RANGES, dropUnknown)
  } else if (body.overlaySettings !== undefined) {
    delete body.overlaySettings
    corrected++
  }

  if (dropUnknown) {
    for (const key of Object.keys(body)) if (!BODY_KEYS.has(key)) delete body[key]
  }
  return corrected
}

const OVERLAY_PRESET_KIND: PresetKind<SimulatorId> = {
  scopes: SIMULATOR_IDS,
  sanitize: sanitizeOverlayBody
}

// Before presets: overlay-settings/<sim>/<id>.json. Even older: overlay-settings/<id>.json.
function readLegacyOverlaySettings(sim: SimulatorId): Record<string, unknown> {
  const dir = join(app.getPath('userData'), 'overlay-settings')
  const result: Record<string, unknown> = {}
  for (const id of Object.keys(DEFAULT_OVERLAY_SETTINGS) as OverlayId[]) {
    const file = [join(dir, sim, `${id}.json`), join(dir, `${id}.json`)].find((path) => existsSync(path))
    let saved: unknown = undefined
    try {
      if (file) saved = JSON.parse(readFileSync(file, 'utf-8'))
    } catch (err) {
      console.error(`Failed to read old settings for overlay "${id}":`, err)
    }
    result[id] = { ...DEFAULT_OVERLAY_SETTINGS[id], ...(isRecord(saved) ? saved : {}) }
  }
  return result
}

// Overlay presets: one file per preset and simulator in <userData>/presets/.
export class OverlayPresets {
  private presets: PresetManager<SimulatorId>

  constructor(private config: ConfigStore) {
    this.presets = new PresetManager(
      {
        dir: join(app.getPath('userData'), 'presets'),
        kind: OVERLAY_PRESET_KIND,
        appVersion: app.getVersion(),
        defaultBody,
        getActiveId: (sim) => config.getActivePresetId(sim),
        setActiveId: (sim, id) => config.setActivePresetId(sim, id)
      },
      config.getGlobal().simulator
    )
    if (!this.presets.store.exists()) this.migrate()
    this.presets.setScope(config.getGlobal().simulator)
  }

  get manager(): PresetManager<SimulatorId> {
    return this.presets
  }

  // --- active preset values ---

  overlays(): OverlayConfig[] {
    const layout = this.presets.doc().layout
    return mergeOverlays(Array.isArray(layout) ? (layout.filter(isRecord) as Partial<OverlayConfig>[]) : [])
  }

  targetLapTimeSec(): number {
    const value = this.presets.doc().targetLapTimeSec
    return isFiniteNumber(value) ? value : 0
  }

  settings(id: OverlayId): AnyOverlaySettings {
    const all = this.presets.doc().overlaySettings
    const saved = isRecord(all) && isRecord(all[id]) ? all[id] : {}
    return { ...DEFAULT_OVERLAY_SETTINGS[id], ...saved } as AnyOverlaySettings
  }

  setOverlay(id: OverlayId, patch: Partial<LayoutEntry>): void {
    const { enabled } = patch
    const bounds = sanitizeBounds(patch.bounds)
    this.patchLayout({ [id]: { ...(typeof enabled === 'boolean' && { enabled }), ...(bounds && { bounds }) } })
  }

  setOverlayBounds(boundsById: Partial<Record<OverlayId, OverlayBounds>>): void {
    const patches: Partial<Record<OverlayId, Partial<LayoutEntry>>> = {}
    for (const [id, bounds] of Object.entries(boundsById)) patches[id as OverlayId] = { bounds }
    this.patchLayout(patches)
  }

  setSettings(id: OverlayId, patch: Partial<AnyOverlaySettings>): AnyOverlaySettings {
    const defaults = DEFAULTS_BY_ID[id] ?? {}
    const clamped = Object.fromEntries(
      Object.entries(patch)
        .filter(([key, value]) => typeof value === typeof defaults[key] && (typeof value !== 'number' || isFiniteNumber(value)))
        .map(([key, value]) => [key, typeof value === 'number' ? clampSetting(OVERLAY_SETTING_RANGES, key, value) : value])
    )
    const updated = { ...this.settings(id), ...clamped } as AnyOverlaySettings
    const all = this.presets.doc().overlaySettings
    this.presets.save({ overlaySettings: { ...(isRecord(all) ? all : {}), [id]: updated } })
    return updated
  }

  setTargetLapTimeSec(value: number): void {
    this.presets.save({ targetLapTimeSec: isFiniteNumber(value) ? Math.max(0, value) : 0 })
  }

  state(): PresetState {
    return this.presets.state()
  }

  setScope(scope: SimulatorId): void {
    this.presets.setScope(scope)
  }

  // --- internals ---

  private migrate(): void {
    for (const sim of SIMULATOR_IDS) {
      const legacy = this.config.getLegacySimConfig(sim)
      const body: PresetBody = {
        targetLapTimeSec: legacy.targetLapTimeSec,
        layout: legacy.overlays.map(layoutEntry),
        overlaySettings: readLegacyOverlaySettings(sim)
      }
      sanitizeOverlayBody(body, false)
      const file = this.presets.createDefault(sim, body)
      this.config.setActivePresetId(sim, file.doc.id)
    }
  }

  private patchLayout(patches: Partial<Record<OverlayId, Partial<LayoutEntry>>>): void {
    const current = this.presets.doc().layout
    const layout = Array.isArray(current) ? [...current] : []
    for (const [id, patch] of Object.entries(patches)) {
      const index = layout.findIndex((entry) => isRecord(entry) && entry.id === id)
      if (index >= 0) {
        layout[index] = { ...(layout[index] as LayoutEntry), ...patch }
        continue
      }
      const def = DEFAULT_OVERLAYS.find((overlay) => overlay.id === id)
      if (def) layout.push({ ...layoutEntry(def), ...patch })
    }
    this.presets.save({ layout })
  }
}
