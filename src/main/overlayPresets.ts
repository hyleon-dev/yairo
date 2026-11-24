import { app } from 'electron'
import { randomUUID } from 'crypto'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import {
  DEFAULT_OVERLAY_SETTINGS,
  OVERLAY_SETTING_RANGES,
  SIMULATOR_IDS,
  type AnyOverlaySettings,
  type NumberRange,
  type OverlayBounds,
  type OverlayConfig,
  type OverlayId,
  type PresetImportChoice,
  type PresetImportResult,
  type PresetInfo,
  type PresetNotice,
  type PresetState,
  type SimulatorId
} from '../shared/types'
import type { ConfigStore } from './configStore'
import { DEFAULT_OVERLAYS, mergeOverlays } from './overlayLayout'
import {
  isRecord,
  isValidFile,
  normalizePresetName,
  PresetStore,
  type ImportCheck,
  type PresetBody,
  type PresetDoc,
  type PresetKind,
  type ValidPresetFile
} from './presetStore'

const DEFAULT_PRESET_NAME = 'Default'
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

function clampSetting(key: string, value: number): number {
  const range = (OVERLAY_SETTING_RANGES as Partial<Record<string, NumberRange>>)[key]
  return range ? Math.min(range.max, Math.max(range.min, value)) : value
}

function sanitizeBounds(value: unknown): OverlayBounds | null {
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

// Wrong type = back to default. Number out of range = clamped.
function sanitizeOverlaySettings(settings: Record<string, unknown>, dropUnknown: boolean): number {
  let corrected = 0
  for (const [overlayId, value] of Object.entries(settings)) {
    const defaults = DEFAULTS_BY_ID[overlayId]
    if (!defaults) {
      if (dropUnknown) delete settings[overlayId]
      continue
    }
    if (!isRecord(value)) {
      delete settings[overlayId]
      corrected++
      continue
    }
    for (const [key, setting] of Object.entries(value)) {
      if (!Object.prototype.hasOwnProperty.call(defaults, key)) {
        if (dropUnknown) delete value[key]
        continue
      }
      if (typeof setting !== typeof defaults[key] || (typeof setting === 'number' && !Number.isFinite(setting))) {
        delete value[key]
        corrected++
        continue
      }
      if (typeof setting === 'number') {
        const clamped = clampSetting(key, setting)
        if (clamped !== setting) {
          value[key] = clamped
          corrected++
        }
      }
    }
  }
  return corrected
}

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
    corrected += sanitizeOverlaySettings(body.overlaySettings, dropUnknown)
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

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
}

interface ActivePreset {
  filePath: string
  doc: PresetDoc
  // mtime after our last write. A different mtime on disk means the file was edited by hand.
  mtimeMs: number
}

// Overlay presets: one file per preset and simulator in <userData>/presets/.
// Every change is written to the active preset right away.
export class OverlayPresets {
  private store: PresetStore<SimulatorId>
  private scope: SimulatorId
  private active: ActivePreset | null = null
  private notices: PresetNotice[] = []
  private pendingImport: Extract<ImportCheck, { ok: true }> | null = null

  constructor(private config: ConfigStore) {
    this.store = new PresetStore(
      join(app.getPath('userData'), 'presets'),
      OVERLAY_PRESET_KIND,
      app.getVersion(),
      () => new Set(this.active ? [this.active.filePath.toLowerCase()] : [])
    )
    if (!this.store.exists()) this.migrate()
    this.scope = config.getGlobal().simulator
    this.loadActive()
  }

  // --- active preset values ---

  overlays(): OverlayConfig[] {
    const layout = this.doc().layout
    return mergeOverlays(Array.isArray(layout) ? (layout.filter(isRecord) as Partial<OverlayConfig>[]) : [])
  }

  targetLapTimeSec(): number {
    const value = this.doc().targetLapTimeSec
    return isFiniteNumber(value) ? value : 0
  }

  settings(id: OverlayId): AnyOverlaySettings {
    const all = this.doc().overlaySettings
    const saved = isRecord(all) && isRecord(all[id]) ? all[id] : {}
    return { ...DEFAULT_OVERLAY_SETTINGS[id], ...saved } as AnyOverlaySettings
  }

  setOverlay(id: OverlayId, patch: Partial<LayoutEntry>): void {
    this.patchLayout({ [id]: patch })
  }

  setOverlayBounds(boundsById: Partial<Record<OverlayId, OverlayBounds>>): void {
    const patches: Partial<Record<OverlayId, Partial<LayoutEntry>>> = {}
    for (const [id, bounds] of Object.entries(boundsById)) patches[id as OverlayId] = { bounds }
    this.patchLayout(patches)
  }

  setSettings(id: OverlayId, patch: Partial<AnyOverlaySettings>): AnyOverlaySettings {
    const clamped = Object.fromEntries(
      Object.entries(patch).map(([key, value]) => [key, isFiniteNumber(value) ? clampSetting(key, value) : value])
    )
    const updated = { ...this.settings(id), ...clamped } as AnyOverlaySettings
    const all = this.doc().overlaySettings
    this.save({ overlaySettings: { ...(isRecord(all) ? all : {}), [id]: updated } })
    return updated
  }

  setTargetLapTimeSec(value: number): void {
    this.save({ targetLapTimeSec: isFiniteNumber(value) ? Math.max(0, value) : 0 })
  }

  // --- preset management ---

  state(): PresetState {
    const presets: PresetInfo[] = this.store
      .scan()
      .filter((file) => file.scope === this.scope)
      .map((file) =>
        file.doc
          ? { id: file.doc.id, name: file.doc.name, fileStem: file.fileStem, valid: true }
          : { id: `invalid:${file.fileStem}`, name: file.fileStem, fileStem: file.fileStem, valid: false }
      )
      .sort(byName)
    return { scope: this.scope, presets, activeId: this.doc().id, notices: this.notices }
  }

  folder(): string {
    return this.store.dir
  }

  dismissNotices(): void {
    this.notices = []
  }

  setScope(scope: SimulatorId): void {
    this.scope = scope
    this.loadActive()
  }

  // Picks up changes made in the explorer. Returns true if the active preset changed.
  refresh(): boolean {
    const active = this.requireActive()
    const file = this.validFiles().find((f) => f.doc.id === active.doc.id)
    if (!file) {
      this.loadActive()
      return true
    }
    active.filePath = file.filePath
    if (file.mtimeMs === active.mtimeMs) return false
    this.setActive(file)
    return true
  }

  activate(id: string): boolean {
    const file = this.validFiles().find((f) => f.doc.id === id)
    if (!file) return false
    this.setActive(file)
    return true
  }

  create(name: string): void {
    const doc = this.store.newDoc(this.scope, normalizePresetName(name, DEFAULT_PRESET_NAME), defaultBody())
    this.setActive(this.store.createFile(doc))
  }

  duplicate(id: string, name: string): boolean {
    const source = this.findDoc(id)
    if (!source) return false
    const { format: _f, version: _v, id: _id, name: _n, scope: _s, appVersion: _a, ...body } = structuredClone(source)
    const doc = this.store.newDoc(this.scope, normalizePresetName(name, source.name), body)
    this.setActive(this.store.createFile(doc))
    return true
  }

  rename(id: string, name: string): boolean {
    const active = this.requireActive()
    if (id === active.doc.id) {
      this.ensureActivePath()
      active.doc = { ...active.doc, name: normalizePresetName(name, active.doc.name) }
      const result = this.store.rename(active.filePath, active.doc)
      active.filePath = result.filePath
      active.mtimeMs = result.mtimeMs ?? active.mtimeMs
      return true
    }
    const file = this.validFiles().find((f) => f.doc.id === id)
    if (!file) return false
    this.store.rename(file.filePath, { ...file.doc, name: normalizePresetName(name, file.doc.name) })
    return true
  }

  // Returns true if the active preset changed.
  async remove(id: string): Promise<boolean> {
    const file = this.validFiles().find((f) => f.doc.id === id)
    if (!file) return false
    await this.store.remove(file.filePath)
    if (id !== this.requireActive().doc.id) return false
    this.activateFirstOrDefault()
    return true
  }

  exportTo(id: string, targetPath: string): boolean {
    const file = this.validFiles().find((f) => f.doc.id === id)
    return file ? this.store.exportTo(file.filePath, targetPath) : false
  }

  filePath(id: string): string | null {
    if (id === this.requireActive().doc.id) this.ensureActivePath()
    return this.validFiles().find((f) => f.doc.id === id)?.filePath ?? null
  }

  import(sourcePath: string): PresetImportResult {
    const check = this.store.checkImport(sourcePath)
    if (!check.ok) return { status: 'error', reason: check.reason }
    const existing = this.store
      .scan()
      .filter(isValidFile)
      .find((f) => f.doc.id === check.doc.id)
    if (!existing) return this.finishImport(check, null)
    this.pendingImport = check
    return { status: 'conflict', name: check.doc.name, existingName: existing.doc.name }
  }

  resolveImport(choice: PresetImportChoice): PresetImportResult {
    const check = this.pendingImport
    this.pendingImport = null
    if (!check || choice === 'cancel') return { status: 'canceled' }
    if (choice === 'copy') {
      check.doc.id = randomUUID()
      return this.finishImport(check, null)
    }
    const existing = this.store
      .scan()
      .filter(isValidFile)
      .find((f) => f.doc.id === check.doc.id)
    return this.finishImport(check, existing ?? null)
  }

  // --- internals ---

  private finishImport(
    check: Extract<ImportCheck, { ok: true }>,
    existing: ValidPresetFile<SimulatorId> | null
  ): PresetImportResult {
    const { doc, corrected } = check
    const scope = doc.scope as SimulatorId
    let file: ValidPresetFile<SimulatorId>
    if (existing && existing.scope === scope) {
      const mtimeMs = this.store.write(existing.filePath, doc) ?? existing.mtimeMs
      file = { ...existing, doc, mtimeMs }
    } else {
      if (existing) void this.store.remove(existing.filePath)
      file = this.store.createFile(doc)
    }

    const activated = scope === this.scope
    if (activated) this.setActive(file)
    return { status: 'imported', name: doc.name, scope, corrected, activated }
  }

  private migrate(): void {
    for (const sim of SIMULATOR_IDS) {
      const legacy = this.config.getLegacySimConfig(sim)
      const body: PresetBody = {
        targetLapTimeSec: legacy.targetLapTimeSec,
        layout: legacy.overlays.map(layoutEntry),
        overlaySettings: readLegacyOverlaySettings(sim)
      }
      sanitizeOverlayBody(body, false)
      const file = this.store.createFile(this.store.newDoc(sim, DEFAULT_PRESET_NAME, body))
      this.config.setActivePresetId(sim, file.doc.id)
    }
  }

  // Uses the remembered preset of the scope. Falls back to another one or a new default.
  private loadActive(): void {
    const wantedId = this.config.getActivePresetId(this.scope)
    const file = this.validFiles().find((f) => f.doc.id === wantedId)
    if (file) {
      this.setActive(file)
      return
    }
    const result = this.activateFirstOrDefault()
    if (!wantedId) return
    const notice: PresetNotice =
      result === 'created' ? { kind: 'default-created' } : { kind: 'fallback', activeName: this.doc().name }
    this.notices = [...this.notices, notice]
  }

  private activateFirstOrDefault(): 'existing' | 'created' {
    const first = this.validFiles().sort((a, b) => byName(a.doc, b.doc))[0]
    if (first) {
      this.setActive(first)
      return 'existing'
    }
    this.setActive(this.store.createFile(this.store.newDoc(this.scope, DEFAULT_PRESET_NAME, defaultBody())))
    return 'created'
  }

  private setActive(file: ValidPresetFile<SimulatorId>): void {
    this.active = { filePath: file.filePath, doc: file.doc, mtimeMs: file.mtimeMs }
    this.config.setActivePresetId(this.scope, file.doc.id)
  }

  private validFiles(): ValidPresetFile<SimulatorId>[] {
    return this.store
      .scan()
      .filter(isValidFile)
      .filter((file) => file.scope === this.scope)
  }

  private findDoc(id: string): PresetDoc | null {
    const active = this.requireActive()
    if (id === active.doc.id) return active.doc
    return this.validFiles().find((f) => f.doc.id === id)?.doc ?? null
  }

  private doc(): PresetDoc {
    return this.requireActive().doc
  }

  private requireActive(): ActivePreset {
    if (!this.active) throw new Error('No active preset loaded')
    return this.active
  }

  private patchLayout(patches: Partial<Record<OverlayId, Partial<LayoutEntry>>>): void {
    const current = this.doc().layout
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
    this.save({ layout })
  }

  // The file may have been renamed in the explorer since the last write.
  private ensureActivePath(): void {
    const active = this.requireActive()
    if (existsSync(active.filePath)) return
    const moved = this.validFiles().find((f) => f.doc.id === active.doc.id)
    if (moved) active.filePath = moved.filePath
  }

  private save(patch: PresetBody): void {
    const active = this.requireActive()
    this.ensureActivePath()
    active.doc = { ...active.doc, ...patch, appVersion: app.getVersion() }
    active.mtimeMs = this.store.write(active.filePath, active.doc) ?? active.mtimeMs
  }
}
