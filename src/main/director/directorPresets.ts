import { app } from 'electron'
import { join } from 'path'
import { DIRECTOR_PRESET_SCOPE } from '../../shared/types'
import {
  DEFAULT_DIRECTOR_SETTINGS,
  DIRECTOR_SETTING_RANGES,
  isAllowedDirectorText,
  sanitizePitLossConfig,
  sanitizeTeamDriversConfig,
  sanitizeSunCorrectionConfig,
  type SunCorrectionConfig,
  type TeamDriversConfig,
  type DirectorClassConfig,
  type DirectorSettings,
  type PitLossConfig
} from '../../shared/director'
import { sanitizeClassConfig } from '../../shared/directorClasses'
import type { ConfigStore } from '../configStore'
import { PresetManager } from '../presetManager'
import { clampSetting, sanitizeSettingGroups, type PresetBody, type PresetKind } from '../presetStore'
import { isRecord } from '../../shared/utils'
import { sanitizeVideoFeeds, type VideoFeed } from '../../shared/videoFeeds'

type DirectorScope = typeof DIRECTOR_PRESET_SCOPE

const DEFAULTS_BY_GROUP = DEFAULT_DIRECTOR_SETTINGS as unknown as Partial<Record<string, Record<string, unknown>>>

function isValidValue(key: string, value: unknown): boolean {
  return typeof value !== 'string' || isAllowedDirectorText(key, value)
}

// Unknown text values (e.g. a tower mode of a newer version) fall back to the default.
function dropInvalidTexts(groups: Record<string, unknown>): number {
  let corrected = 0
  for (const group of Object.values(groups)) {
    if (!isRecord(group)) continue
    for (const [key, value] of Object.entries(group)) {
      if (isValidValue(key, value)) continue
      delete group[key]
      corrected++
    }
  }
  return corrected
}

const BODY_KEYS = ['settings', 'classes', 'pitLoss', 'teamDrivers', 'sunCorrection', 'videoFeeds']

function sanitizeDirectorBody(body: PresetBody, dropUnknown: boolean): number {
  let corrected = 0
  if (isRecord(body.settings)) {
    corrected += sanitizeSettingGroups(body.settings, DEFAULTS_BY_GROUP, DIRECTOR_SETTING_RANGES, dropUnknown)
    corrected += dropInvalidTexts(body.settings)
  } else if (body.settings !== undefined) {
    delete body.settings
    corrected++
  }
  if (body.classes !== undefined) body.classes = sanitizeClassConfig(body.classes)
  if (body.pitLoss !== undefined) body.pitLoss = sanitizePitLossConfig(body.pitLoss)
  if (body.teamDrivers !== undefined) body.teamDrivers = sanitizeTeamDriversConfig(body.teamDrivers)
  if (body.sunCorrection !== undefined) body.sunCorrection = sanitizeSunCorrectionConfig(body.sunCorrection)
  if (body.videoFeeds !== undefined) body.videoFeeds = sanitizeVideoFeeds(body.videoFeeds)
  if (dropUnknown) {
    for (const key of Object.keys(body)) if (!BODY_KEYS.includes(key)) delete body[key]
  }
  return corrected
}

const DIRECTOR_PRESET_KIND: PresetKind<DirectorScope> = {
  scopes: [DIRECTOR_PRESET_SCOPE],
  sanitize: sanitizeDirectorBody
}

// TV director presets: "<name>.tv-director.yairo" in the same folder as the overlay presets.
// One set for all simulators.
export class DirectorPresets {
  readonly manager: PresetManager<DirectorScope>

  constructor(config: ConfigStore) {
    this.manager = new PresetManager(
      {
        dir: join(app.getPath('userData'), 'presets'),
        kind: DIRECTOR_PRESET_KIND,
        appVersion: app.getVersion(),
        defaultBody: () => ({ settings: structuredClone(DEFAULT_DIRECTOR_SETTINGS) }),
        getActiveId: () => config.getActiveDirectorPresetId(),
        setActiveId: (_scope, id) => config.setActiveDirectorPresetId(id)
      },
      DIRECTOR_PRESET_SCOPE
    )
    this.manager.setScope(DIRECTOR_PRESET_SCOPE)
  }

  settings(): DirectorSettings {
    const saved = this.manager.doc().settings
    const groups = isRecord(saved) ? saved : {}
    const merged: Record<string, unknown> = {}
    for (const [group, defaults] of Object.entries(DEFAULTS_BY_GROUP)) {
      merged[group] = { ...defaults, ...(isRecord(groups[group]) ? groups[group] : {}) }
    }
    return merged as unknown as DirectorSettings
  }

  setSettings<G extends keyof DirectorSettings>(group: G, patch: Partial<DirectorSettings[G]>): DirectorSettings {
    const current = this.settings()
    const defaults = DEFAULTS_BY_GROUP[group] ?? {}
    const clamped = Object.fromEntries(
      Object.entries(patch)
        .filter(([key, value]) => typeof value === typeof defaults[key] && isValidValue(key, value))
        .map(([key, value]) => [
        key,
        typeof value === 'number' && Number.isFinite(value) ? clampSetting(DIRECTOR_SETTING_RANGES, key, value) : value
      ])
    )
    const updated = { ...current, [group]: { ...current[group], ...clamped } }
    this.manager.save({ settings: updated })
    return updated
  }

  classes(): DirectorClassConfig {
    return sanitizeClassConfig(this.manager.doc().classes)
  }

  setClasses(config: DirectorClassConfig): DirectorClassConfig {
    const clean = sanitizeClassConfig(config)
    this.manager.save({ classes: clean })
    return clean
  }

  pitLoss(): PitLossConfig {
    return sanitizePitLossConfig(this.manager.doc().pitLoss)
  }

  // null removes the value.
  setPitLoss(trackId: number, simName: string, sec: number | null): PitLossConfig {
    const config = this.pitLoss()
    const track = { ...config[String(trackId)] }
    if (sec === null || !Number.isFinite(sec)) delete track[simName]
    else track[simName] = sec
    const clean = sanitizePitLossConfig({ ...config, [String(trackId)]: track })
    this.manager.save({ pitLoss: clean })
    return clean
  }

  sunCorrection(): SunCorrectionConfig {
    return sanitizeSunCorrectionConfig(this.manager.doc().sunCorrection)
  }

  // 0 removes the track.
  setSunCorrection(trackId: number, hours: number): SunCorrectionConfig {
    const clean = sanitizeSunCorrectionConfig({ ...this.sunCorrection(), [String(trackId)]: hours })
    this.manager.save({ sunCorrection: clean })
    return clean
  }

  videoFeeds(): VideoFeed[] {
    return sanitizeVideoFeeds(this.manager.doc().videoFeeds)
  }

  setVideoFeeds(feeds: unknown): VideoFeed[] {
    const clean = sanitizeVideoFeeds(feeds)
    this.manager.save({ videoFeeds: clean })
    return clean
  }

  teamDrivers(): TeamDriversConfig {
    return sanitizeTeamDriversConfig(this.manager.doc().teamDrivers)
  }

  // Empty list removes the car.
  setTeamDrivers(carNumber: string, names: string[]): TeamDriversConfig {
    const config: Record<string, unknown> = { ...this.teamDrivers() }
    delete config[carNumber]
    if (names.length > 0) config[carNumber] = names
    const clean = sanitizeTeamDriversConfig(config)
    this.manager.save({ teamDrivers: clean })
    return clean
  }
}
