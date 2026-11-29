import { randomUUID } from 'crypto'
import { existsSync } from 'fs'
import type {
  PresetImportChoice,
  PresetImportResult,
  PresetInfo,
  PresetNotice,
  PresetScope,
  PresetState
} from '../shared/types'
import {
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

export interface PresetManagerOptions<S extends PresetScope> {
  dir: string
  kind: PresetKind<S>
  appVersion: string
  defaultBody(): PresetBody
  getActiveId(scope: S): string | undefined
  setActiveId(scope: S, id: string): void
}

interface ActivePreset {
  filePath: string
  doc: PresetDoc
  // mtime after our last write. A different mtime on disk means the file was edited by hand.
  mtimeMs: number
}

function byName(a: { name: string }, b: { name: string }): number {
  return a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
}

// Keeps one preset of a scope active and manages the preset files of that scope.
// Every change is written to the active preset right away.
export class PresetManager<S extends PresetScope> {
  readonly store: PresetStore<S>
  private active: ActivePreset | null = null
  private notices: PresetNotice[] = []
  private pendingImport: Extract<ImportCheck, { ok: true }> | null = null

  constructor(
    private options: PresetManagerOptions<S>,
    private scope: S
  ) {
    this.store = new PresetStore(
      options.dir,
      options.kind,
      options.appVersion,
      () => new Set(this.active ? [this.active.filePath.toLowerCase()] : [])
    )
  }

  get activeScope(): S {
    return this.scope
  }

  // Loads the remembered preset of the scope. Falls back to another one or a new default.
  setScope(scope: S): void {
    this.scope = scope
    const wantedId = this.options.getActiveId(scope)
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

  doc(): PresetDoc {
    return this.requireActive().doc
  }

  save(patch: PresetBody): void {
    const active = this.requireActive()
    this.ensureActivePath()
    active.doc = { ...active.doc, ...patch, appVersion: this.options.appVersion }
    active.mtimeMs = this.store.write(active.filePath, active.doc) ?? active.mtimeMs
  }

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

  // Picks up changes made in the explorer. Returns true if the active preset changed.
  refresh(): boolean {
    const active = this.requireActive()
    const file = this.validFiles().find((f) => f.doc.id === active.doc.id)
    if (!file) {
      this.setScope(this.scope)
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
    const doc = this.store.newDoc(this.scope, normalizePresetName(name, DEFAULT_PRESET_NAME), this.options.defaultBody())
    this.setActive(this.store.createFile(doc))
  }

  // Only for migrations. Does not change the active preset.
  createDefault(scope: S, body: PresetBody): ValidPresetFile<S> {
    return this.store.createFile(this.store.newDoc(scope, DEFAULT_PRESET_NAME, body))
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

  private finishImport(check: Extract<ImportCheck, { ok: true }>, existing: ValidPresetFile<S> | null): PresetImportResult {
    const { doc, corrected } = check
    const scope = doc.scope as S
    let file: ValidPresetFile<S>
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

  private activateFirstOrDefault(): 'existing' | 'created' {
    const first = this.validFiles().sort((a, b) => byName(a.doc, b.doc))[0]
    if (first) {
      this.setActive(first)
      return 'existing'
    }
    this.setActive(this.createDefault(this.scope, this.options.defaultBody()))
    return 'created'
  }

  private setActive(file: ValidPresetFile<S>): void {
    this.active = { filePath: file.filePath, doc: file.doc, mtimeMs: file.mtimeMs }
    this.options.setActiveId(this.scope, file.doc.id)
  }

  private validFiles(): ValidPresetFile<S>[] {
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

  private requireActive(): ActivePreset {
    if (!this.active) throw new Error('No active preset loaded')
    return this.active
  }

  // The file may have been renamed in the explorer since the last write.
  private ensureActivePath(): void {
    const active = this.requireActive()
    if (existsSync(active.filePath)) return
    const moved = this.validFiles().find((f) => f.doc.id === active.doc.id)
    if (moved) active.filePath = moved.filePath
  }
}
