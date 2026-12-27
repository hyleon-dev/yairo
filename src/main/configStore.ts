import { app, safeStorage } from 'electron'
import { copyFileSync, existsSync, readFileSync } from 'fs'
import { join } from 'path'
import {
  DEFAULT_ACCENT_COLOR,
  DEFAULT_COLOR_CORRECTION_MODE,
  DEFAULT_SIMULATOR,
  SIMULATOR_IDS,
  UPDATE_MODES,
  type AppConfig,
  type ColorCorrectionMode,
  type OverlayBounds,
  type OverlayConfig,
  type SimulatorId,
  type UpdateMode
} from '../shared/types'
import { writeFileAtomicSync } from './atomicFile'
import { DEFAULT_OVERLAYS, mergeOverlays } from './overlayLayout'
import { DEFAULT_OBS_CONNECTION, sanitizeObsConnection, type ObsConnectionConfig } from '../shared/obs'

// Password encrypted with safeStorage (Windows: DPAPI, bound to the user), base64. Plain text only
// where the system offers no encryption.
interface StoredObs extends ObsConnectionConfig {
  password: string | null
  passwordEncrypted: boolean
}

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
  obs: StoredObs
}

function perSim<T>(value: (sim: SimulatorId) => T): Record<SimulatorId, T> {
  return Object.fromEntries(SIMULATOR_IDS.map((sim) => [sim, value(sim)])) as Record<SimulatorId, T>
}

const DEFAULT_STORED: StoredConfig = {
  editMode: false,
  controlWindowBounds: null,
  accentColor: DEFAULT_ACCENT_COLOR,
  colorCorrectionMode: DEFAULT_COLOR_CORRECTION_MODE,
  updateMode: 'normal',
  simulator: DEFAULT_SIMULATOR,
  overlaysBySim: perSim(() => DEFAULT_OVERLAYS),
  targetLapTimeSecBySim: perSim(() => 0),
  activePresetBySim: {},
  seenNewsIds: [],
  directorWindowBounds: null,
  activeDirectorPresetId: null,
  obs: { ...DEFAULT_OBS_CONNECTION, password: null, passwordEncrypted: false }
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
      obs: _obs,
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

  getUpdateMode(): UpdateMode {
    return this.stored.updateMode
  }

  setUpdateMode(updateMode: UpdateMode): void {
    this.update({ updateMode })
  }

  setSimulator(simulator: SimulatorId): void {
    this.update({ simulator })
  }

  getObs(): { config: ObsConnectionConfig; password: string } {
    const { password, passwordEncrypted, ...config } = this.stored.obs
    if (!password) return { config, password: '' }
    try {
      return { config, password: passwordEncrypted ? safeStorage.decryptString(Buffer.from(password, 'base64')) : password }
    } catch (err) {
      console.error('Could not decrypt the OBS password:', err)
      return { config, password: '' }
    }
  }

  // password: null keeps the saved one, '' removes it.
  setObs(config: ObsConnectionConfig, password: string | null): void {
    let stored = { password: this.stored.obs.password, passwordEncrypted: this.stored.obs.passwordEncrypted }
    if (password === '') stored = { password: null, passwordEncrypted: false }
    else if (password !== null) {
      const encrypted = safeStorage.isEncryptionAvailable()
      stored = { password: encrypted ? safeStorage.encryptString(password).toString('base64') : password, passwordEncrypted: encrypted }
    }
    this.update({ obs: { ...sanitizeObsConnection(config), ...stored } })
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
          updateMode:
            saved.updateMode && UPDATE_MODES.includes(saved.updateMode) ? saved.updateMode : DEFAULT_STORED.updateMode,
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
            typeof saved.activeDirectorPresetId === 'string' ? saved.activeDirectorPresetId : null,
          obs: {
            ...sanitizeObsConnection(saved.obs),
            password: typeof saved.obs?.password === 'string' ? saved.obs.password : null,
            passwordEncrypted: saved.obs?.passwordEncrypted === true
          }
        }
      }
    } catch (err) {
      console.error('Could not load config.json, using defaults:', err)
      this.keepBrokenFile()
    }
    return DEFAULT_STORED
  }

  // The next save overwrites the file with the defaults.
  private keepBrokenFile(): void {
    try {
      copyFileSync(this.filePath, `${this.filePath}.broken`)
    } catch (err) {
      console.error('Could not keep the broken config.json:', err)
    }
  }

  private persist(): void {
    try {
      writeFileAtomicSync(this.filePath, JSON.stringify(this.stored, null, 2), true)
    } catch (err) {
      console.error('Could not save config.json:', err)
    }
  }
}
