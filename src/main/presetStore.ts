import { shell } from 'electron'
import { randomUUID } from 'crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  writeFileSync
} from 'fs'
import { basename, join } from 'path'
import {
  PRESET_NAME_MAX_LENGTH,
  PRESET_SCOPES,
  type NumberRange,
  type PresetImportError,
  type PresetScope
} from '../shared/types'
import { clamp, isRecord } from '../shared/utils'
import { sleepSync } from './sleepSync'

// Generic part of the preset system: files, ids, writing, import check.
// What a preset contains is defined by a PresetKind (see overlayPresets.ts).

export const PRESET_EXTENSION = 'yairo'
const PRESET_FORMAT = 'yairo-preset'
const PRESET_FORMAT_VERSION = 1
const MAX_IMPORT_BYTES = 1024 * 1024
const WRITE_ATTEMPTS = 3
const WRITE_RETRY_DELAY_MS = 50

export type PresetBody = Record<string, unknown>

export interface PresetDoc extends PresetBody {
  format: string
  version: number
  id: string
  name: string
  scope: string
  appVersion: string
}

export interface PresetKind<S extends string> {
  scopes: readonly S[]
  // Fixes invalid values in place and returns how many were fixed.
  sanitize(body: PresetBody, dropUnknown: boolean): number
}

export interface PresetFile<S extends string> {
  filePath: string
  // File name without ".<scope>.yairo".
  fileStem: string
  // For an invalid file this comes from the file name.
  scope: S
  mtimeMs: number
  // null = invalid file. The app never writes into it.
  doc: PresetDoc | null
}

export interface ValidPresetFile<S extends string> extends PresetFile<S> {
  doc: PresetDoc
}

export type ImportCheck =
  | { ok: true; doc: PresetDoc; corrected: number }
  | { ok: false; reason: PresetImportError }

export type SettingRanges = Partial<Record<string, NumberRange>>

export function clampSetting(ranges: SettingRanges, key: string, value: number): number {
  const range = ranges[key]
  return range ? clamp(value, range.min, range.max) : value
}

// For settings stored as { group: { key: value } }, e.g. per overlay.
// Wrong type = back to default. Number out of range = clamped. Returns the number of fixes.
export function sanitizeSettingGroups(
  groups: Record<string, unknown>,
  defaultsByGroup: Partial<Record<string, Record<string, unknown>>>,
  ranges: SettingRanges,
  dropUnknown: boolean
): number {
  let corrected = 0
  for (const [group, value] of Object.entries(groups)) {
    const defaults = defaultsByGroup[group]
    if (!defaults) {
      if (dropUnknown) delete groups[group]
      continue
    }
    if (!isRecord(value)) {
      delete groups[group]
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
        const clamped = clampSetting(ranges, key, setting)
        if (clamped !== setting) {
          value[key] = clamped
          corrected++
        }
      }
    }
  }
  return corrected
}

export function isValidFile<S extends string>(file: PresetFile<S>): file is ValidPresetFile<S> {
  return file.doc !== null
}

// The name is read from the right, so dots in the name are allowed.
function splitFileName(fileName: string): { stem: string; scopeHint: string } | null {
  const suffix = `.${PRESET_EXTENSION}`
  if (!fileName.toLowerCase().endsWith(suffix)) return null
  const base = fileName.slice(0, -suffix.length)
  const dot = base.lastIndexOf('.')
  if (dot <= 0) return { stem: base, scopeHint: '' }
  return { stem: base.slice(0, dot), scopeHint: base.slice(dot + 1).toLowerCase() }
}

const UMLAUTS: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', ß: 'ss' }
const WINDOWS_RESERVED_NAME = /^(con|prn|aux|nul|com\d|lpt\d)$/

export function fileStemFromName(name: string): string {
  let stem = name
    .toLowerCase()
    .replace(/[äöüß]/g, (c) => UMLAUTS[c])
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-{2,}/g, '-')
    .slice(0, PRESET_NAME_MAX_LENGTH)
    .replace(/^[-.]+|[-.]+$/g, '')
  if (!stem) stem = 'preset'
  if (WINDOWS_RESERVED_NAME.test(stem)) stem += '-preset'
  return stem
}

export function normalizePresetName(name: unknown, fallback: string): string {
  const trimmed = typeof name === 'string' ? name.trim().slice(0, PRESET_NAME_MAX_LENGTH).trim() : ''
  return trimmed || fallback
}

function parseJson(text: string): unknown {
  return JSON.parse(text.replace(/^﻿/, ''))
}

export class PresetStore<S extends string> {
  constructor(
    readonly dir: string,
    private kind: PresetKind<S>,
    private appVersion: string,
    // Lower-case paths of the active presets. They keep their id on a duplicate id.
    private activeFilePaths: () => ReadonlySet<string>
  ) {}

  exists(): boolean {
    return existsSync(this.dir)
  }

  newDoc(scope: S, name: string, body: PresetBody): PresetDoc {
    return {
      format: PRESET_FORMAT,
      version: PRESET_FORMAT_VERSION,
      id: randomUUID(),
      name,
      scope,
      appVersion: this.appVersion,
      ...body
    }
  }

  // Reads every preset file. Files without id or with a duplicate id get a new id.
  scan(): PresetFile<S>[] {
    let names: string[]
    try {
      names = readdirSync(this.dir)
    } catch {
      return []
    }

    const files: PresetFile<S>[] = []
    for (const name of names) {
      const parts = splitFileName(name)
      if (!parts) continue
      const filePath = join(this.dir, name)
      let mtimeMs: number
      try {
        const stat = statSync(filePath)
        if (!stat.isFile()) continue
        mtimeMs = stat.mtimeMs
      } catch {
        continue
      }
      const doc = this.readDoc(filePath, parts.stem)
      const scope = (doc?.scope ?? parts.scopeHint) as S
      if (!this.kind.scopes.includes(scope)) continue
      files.push({ filePath, fileStem: parts.stem, scope, mtimeMs, doc })
    }

    this.fixIds(files)
    return files
  }

  // Lenient read for files in the preset folder: a newer format version is accepted.
  private readDoc(filePath: string, fileStem: string): PresetDoc | null {
    try {
      const raw = parseJson(readFileSync(filePath, 'utf-8'))
      if (!isRecord(raw) || raw.format !== PRESET_FORMAT || typeof raw.version !== 'number') return null
      if (!this.kind.scopes.includes(raw.scope as S)) return null
      this.kind.sanitize(raw, false)
      return {
        ...raw,
        format: PRESET_FORMAT,
        version: raw.version,
        id: typeof raw.id === 'string' ? raw.id : '',
        name: normalizePresetName(raw.name, fileStem),
        scope: raw.scope as S,
        appVersion: typeof raw.appVersion === 'string' ? raw.appVersion : ''
      }
    } catch {
      return null
    }
  }

  private fixIds(files: PresetFile<S>[]): void {
    const activePaths = this.activeFilePaths()
    const byId = new Map<string, ValidPresetFile<S>[]>()
    for (const file of files.filter(isValidFile)) {
      if (!file.doc.id) {
        this.assignNewId(file)
        continue
      }
      const group = byId.get(file.doc.id) ?? []
      group.push(file)
      byId.set(file.doc.id, group)
    }

    for (const group of byId.values()) {
      if (group.length < 2) continue
      // Keeps the active file, else the oldest one. Typical case: file copied in the explorer.
      group.sort((a, b) => a.mtimeMs - b.mtimeMs)
      const keep = group.find((file) => activePaths.has(file.filePath.toLowerCase())) ?? group[0]
      for (const file of group) if (file !== keep) this.assignNewId(file)
    }
  }

  private assignNewId(file: ValidPresetFile<S>): void {
    file.doc = { ...file.doc, id: randomUUID() }
    file.mtimeMs = this.write(file.filePath, file.doc) ?? file.mtimeMs
  }

  // Writes to a temp file first, so a crash never leaves a half-written preset.
  // Returns the new mtime, or null if the write failed.
  write(filePath: string, doc: PresetDoc): number | null {
    const tempPath = `${filePath}.tmp`
    try {
      mkdirSync(this.dir, { recursive: true })
      writeFileSync(tempPath, JSON.stringify(doc, null, 2), 'utf-8')
      // Windows can block the rename for a moment (virus scanner, explorer preview).
      for (let attempt = 1; ; attempt++) {
        try {
          renameSync(tempPath, filePath)
          break
        } catch (err) {
          if (attempt >= WRITE_ATTEMPTS) throw err
          sleepSync(WRITE_RETRY_DELAY_MS)
        }
      }
      return statSync(filePath).mtimeMs
    } catch (err) {
      console.error(`Failed to save preset "${filePath}":`, err)
      try {
        if (existsSync(tempPath)) unlinkSync(tempPath)
      } catch {
        // Temp file is ignored by scan(), nothing else to do.
      }
      return null
    }
  }

  // Creates a new file with a lower-case name made from the display name.
  createFile(doc: PresetDoc): ValidPresetFile<S> {
    const filePath = this.uniquePath(doc.scope as S, doc.name)
    const mtimeMs = this.write(filePath, doc) ?? Date.now()
    return {
      filePath,
      fileStem: splitFileName(basename(filePath))!.stem,
      scope: doc.scope as S,
      mtimeMs,
      doc
    }
  }

  // Saves the new name and renames the file to match it. Returns the new path.
  rename(filePath: string, doc: PresetDoc): { filePath: string; mtimeMs: number | null } {
    const mtimeMs = this.write(filePath, doc)
    const newPath = this.uniquePath(doc.scope as S, doc.name, filePath)
    if (newPath === filePath) return { filePath, mtimeMs }
    try {
      renameSync(filePath, newPath)
      return { filePath: newPath, mtimeMs: statSync(newPath).mtimeMs }
    } catch (err) {
      console.error(`Failed to rename preset "${filePath}":`, err)
      return { filePath, mtimeMs }
    }
  }

  // Moves the file to the recycle bin, so a wrong click can be undone.
  async remove(filePath: string): Promise<void> {
    try {
      await shell.trashItem(filePath)
    } catch {
      try {
        unlinkSync(filePath)
      } catch (err) {
        console.error(`Failed to delete preset "${filePath}":`, err)
      }
    }
  }

  exportTo(filePath: string, targetPath: string): boolean {
    try {
      copyFileSync(filePath, targetPath)
      return true
    } catch (err) {
      console.error(`Failed to export preset "${filePath}":`, err)
      return false
    }
  }

  // Strict check for files from outside. Unknown fields are dropped.
  checkImport(sourcePath: string): ImportCheck {
    let text: string
    try {
      if (statSync(sourcePath).size > MAX_IMPORT_BYTES) return { ok: false, reason: 'too-large' }
      text = readFileSync(sourcePath, 'utf-8')
    } catch {
      return { ok: false, reason: 'read' }
    }

    let raw: unknown
    try {
      raw = parseJson(text)
    } catch {
      return { ok: false, reason: 'not-json' }
    }

    if (!isRecord(raw) || raw.format !== PRESET_FORMAT || typeof raw.version !== 'number') {
      return { ok: false, reason: 'wrong-format' }
    }
    if (raw.version > PRESET_FORMAT_VERSION) return { ok: false, reason: 'too-new' }
    if (!this.kind.scopes.includes(raw.scope as S)) {
      return { ok: false, reason: PRESET_SCOPES.includes(raw.scope as PresetScope) ? 'wrong-kind' : 'unknown-scope' }
    }

    const { format: _format, version: _version, id, name, scope, appVersion: _appVersion, ...body } = raw
    const corrected = this.kind.sanitize(body, true)
    const fallbackName = splitFileName(basename(sourcePath))?.stem ?? basename(sourcePath)
    const doc = this.newDoc(scope as S, normalizePresetName(name, fallbackName), body)
    if (typeof id === 'string' && id) doc.id = id
    return { ok: true, doc, corrected }
  }

  // Free path for "<stem>.<scope>.yairo". Adds -2, -3, ... if the name is taken.
  private uniquePath(scope: S, name: string, ownPath?: string): string {
    const stem = fileStemFromName(name)
    let taken: Set<string>
    try {
      taken = new Set(readdirSync(this.dir).map((file) => file.toLowerCase()))
    } catch {
      taken = new Set()
    }
    if (ownPath) taken.delete(basename(ownPath).toLowerCase())

    for (let n = 1; ; n++) {
      const fileName = `${n === 1 ? stem : `${stem}-${n}`}.${scope}.${PRESET_EXTENSION}`
      if (!taken.has(fileName.toLowerCase())) return join(this.dir, fileName)
    }
  }
}
