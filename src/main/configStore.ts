import { app } from 'electron'
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs'
import { join, dirname } from 'path'
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_COLOR_CORRECTION_MODE,
  DEFAULT_SIMULATOR,
  SIMULATOR_IDS,
  type AppConfig,
  type ColorCorrectionMode,
  type OverlayBounds,
  type OverlayConfig,
  type SimulatorId
} from '../shared/types'
import { DEFAULT_OVERLAYS, mergeOverlays } from './overlayLayout'

export type GlobalConfig = Omit<AppConfig, 'overlays' | 'targetLapTimeSec'>

// Per-simulator values from before presets existed. Only read for the migration.
export interface LegacySimConfig {
  overlays: OverlayConfig[]
  targetLapTimeSec: number
}

// What config.json holds. overlaysBySim and targetLapTimeSecBySim are frozen since presets
// exist. They are still written, so an older app version keeps its layout after a downgrade.
interface StoredConfig extends GlobalConfig {
  overlaysBySim: Record<SimulatorId, OverlayConfig[]>
  targetLapTimeSecBySim: Record<SimulatorId, number>
  activePresetBySim: Partial<Record<SimulatorId, string>>
  seenNewsIds: string[]
  directorWindowBounds: OverlayBounds | null
  activeDirectorPresetId: string | null
}

function perSim<T>(value: (sim: SimulatorId) => T): Record<SimulatorId, T> {
  return Object.fromEntries(SIMULATOR_IDS.map((sim) => [sim, value(sim)])) as Record<SimulatorId, T>
}

const DEFAULT_STORED: StoredConfig = {
  editMode: false,
  controlWindowBounds: null,
  accentColor: DEFAULT_ACCENT_COLOR,
  colorCorrectionMode: DEFAULT_COLOR_CORRECTION_MODE,
  simulator: DEFAULT_SIMULATOR,
  overlaysBySim: perSim(() => DEFAULT_OVERLAYS),
  targetLapTimeSecBySim: perSim(() => 0),
  activePresetBySim: {},
  seenNewsIds: [],
  directorWindowBounds: null,
  activeDirectorPresetId: null
}

export class ConfigStore {
  private filePath: string
  private stored: StoredConfig

  constructor() {
    this.filePath = join(app.getPath('userData'), 'config.json')
    this.stored = this.load()
    // Writes an older file in the current format right away.
    if (existsSync(this.filePath)) this.persist()
  }

  getGlobal(): GlobalConfig {
    const {
      overlaysBySim: _overlaysBySim,
      targetLapTimeSecBySim: _targetLapTimeSecBySim,
      activePresetBySim: _activePresetBySim,
      seenNewsIds: _seenNewsIds,
      directorWindowBounds: _directorWindowBounds,
      activeDirectorPresetId: _activeDirectorPresetId,
      ...global
    } = this.stored
    return global
  }

  getLegacySimConfig(sim: SimulatorId): LegacySimConfig {
    return { overlays: this.stored.overlaysBySim[sim], targetLapTimeSec: this.stored.targetLapTimeSecBySim[sim] }
  }

  getActivePresetId(sim: SimulatorId): string | undefined {
    return this.stored.activePresetBySim[sim]
  }

  setActivePresetId(sim: SimulatorId, id: string): void {
    if (this.stored.activePresetBySim[sim] === id) return
    this.update({ activePresetBySim: { ...this.stored.activePresetBySim, [sim]: id } })
  }

  getDirectorWindowBounds(): OverlayBounds | null {
    return this.stored.directorWindowBounds
  }

  setDirectorWindowBounds(directorWindowBounds: OverlayBounds): void {
    this.update({ directorWindowBounds })
  }

  getActiveDirectorPresetId(): string | undefined {
    return this.stored.activeDirectorPresetId ?? undefined
  }

  setActiveDirectorPresetId(id: string): void {
    if (this.stored.activeDirectorPresetId === id) return
    this.update({ activeDirectorPresetId: id })
  }

  setEditMode(editMode: boolean): void {
    this.update({ editMode })
  }

  setControlWindowBounds(bounds: OverlayConfig['bounds']): void {
    this.update({ controlWindowBounds: bounds })
  }

  setAccentColor(accentColor: string): void {
    this.update({ accentColor })
  }

  setColorCorrectionMode(colorCorrectionMode: ColorCorrectionMode): void {
    this.update({ colorCorrectionMode })
  }

  setSimulator(simulator: SimulatorId): void {
    this.update({ simulator })
  }

  getSeenNewsIds(): readonly string[] {
    return this.stored.seenNewsIds
  }

  markNewsSeen(ids: string[]): void {
    const seen = new Set([...this.stored.seenNewsIds, ...ids])
    this.update({ seenNewsIds: [...seen] })
  }

  private update(patch: Partial<StoredConfig>): void {
    this.stored = { ...this.stored, ...patch }
    this.persist()
  }

  private load(): StoredConfig {
    try {
      if (existsSync(this.filePath)) {
        const raw = readFileSync(this.filePath, 'utf-8')
        // Files older than the per-simulator format have a single overlays/targetLapTimeSec.
        const saved = JSON.parse(raw) as Partial<StoredConfig> &
          Partial<Pick<AppConfig, 'overlays' | 'targetLapTimeSec'>>
        return {
          editMode: saved.editMode ?? DEFAULT_STORED.editMode,
          controlWindowBounds: saved.controlWindowBounds ?? DEFAULT_STORED.controlWindowBounds,
          accentColor: saved.accentColor ?? DEFAULT_STORED.accentColor,
          colorCorrectionMode: saved.colorCorrectionMode ?? DEFAULT_STORED.colorCorrectionMode,
          simulator:
            saved.simulator && SIMULATOR_IDS.includes(saved.simulator) ? saved.simulator : DEFAULT_STORED.simulator,
          overlaysBySim: perSim((sim) => mergeOverlays(saved.overlaysBySim?.[sim] ?? saved.overlays)),
          targetLapTimeSecBySim: perSim(
            (sim) => saved.targetLapTimeSecBySim?.[sim] ?? saved.targetLapTimeSec ?? 0
          ),
          activePresetBySim:
            saved.activePresetBySim && typeof saved.activePresetBySim === 'object' ? saved.activePresetBySim : {},
          seenNewsIds: Array.isArray(saved.seenNewsIds) ? saved.seenNewsIds : DEFAULT_STORED.seenNewsIds,
          directorWindowBounds: saved.directorWindowBounds ?? null,
          activeDirectorPresetId:
            typeof saved.activeDirectorPresetId === 'string' ? saved.activeDirectorPresetId : null
        }
      }
    } catch (err) {
      console.error('Could not load config.json, using defaults:', err)
    }
    return DEFAULT_STORED
  }

  private persist(): void {
    try {
      mkdirSync(dirname(this.filePath), { recursive: true })
      writeFileSync(this.filePath, JSON.stringify(this.stored, null, 2), 'utf-8')
    } catch (err) {
      console.error('Could not save config.json:', err)
    }
  }
}
