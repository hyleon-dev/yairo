import {
  alignKeys,
  BROADCAST_GRAPHICS,
  DEFAULT_DIRECTOR_SETTINGS,
  DIRECTOR_SETTING_OPTIONS,
  DIRECTOR_SETTING_RANGES,
  IMAGE_GRAPHICS,
  imageKeys,
  MAX_RIVALS,
  HISTORY_MAX_CARS,
  PIT_WINDOW_EXTRA_RANGE,
  type BroadcastGraphicId,
  type DirectorSettings,
  type ImageGraphicId
} from './director'
import { CAMERA_TARGETS } from './types'

// Body fields of the director HTTP API. Used by the API itself and the list in the director window.

export type ApiStateFieldId =
  | 'onAir'
  | 'battlePair'
  | 'battleTrend'
  | 'gapsTrend'
  | 'focusCar'
  | 'lowerThirdCar'
  | 'pitWindowCar'
  | 'pitWindowExtraSec'
  | 'liveLapCar'
  | 'stintsCar'
  | 'historyCars'
  | 'towerClass'
  | 'favorite'
  | 'rivals'
  | 'cameraHold'
  | 'overlaysHidden'
  | 'simUiHidden'

export type SettingsGroup = keyof DirectorSettings

// A setting is saved in the director preset, a state field lives as long as the director runs.
export type ApiField = { group: SettingsGroup; key: string } | { state: ApiStateFieldId }
export type ApiFields = Record<string, ApiField>

// Keys in the preset often repeat their group, e.g. tower.towerSof. In the API it is "sof".
function shortName(group: SettingsGroup, key: string): string {
  const rest = key.startsWith(group) ? key.slice(group.length) : ''
  return /^[A-Z]/.test(rest) ? rest[0].toLowerCase() + rest.slice(1) : key
}

function settings<G extends SettingsGroup>(group: G, ...keys: (keyof DirectorSettings[G] & string)[]): ApiFields {
  return Object.fromEntries(keys.map((key) => [shortName(group, key), { group, key }]))
}

const BATTLE_PAIR: ApiFields = { cars: { state: 'battlePair' } }
const HISTORY_CARS: ApiFields = { cars: { state: 'historyCars' } }

// Fields a graphic has besides onAir, position and images. Shared values are listed at each graphic that uses them.
const OWN_FIELDS: Partial<Record<BroadcastGraphicId, ApiFields>> = {
  battle: { ...BATTLE_PAIR, trend: { state: 'battleTrend' }, ...settings('battle', 'trendLaps') },
  compare: BATTLE_PAIR,
  laps: { ...BATTLE_PAIR, ...settings('lapTimes', 'lapCount') },
  gaps: {
    car: { state: 'focusCar' },
    trend: { state: 'gapsTrend' },
    ...settings('gaps', 'followFavorite'),
    ...settings('battle', 'trendLaps')
  },
  lowerThird: {
    car: { state: 'lowerThirdCar' },
    ...settings('lowerThird', 'followCamera', 'showSec', 'showDriverChange', 'driverChangeSec')
  },
  tower: {
    classId: { state: 'towerClass' },
    ...settings(
      'tower',
      'mode',
      'classView',
      'maxRows',
      'otherClassCars',
      'classRotation',
      'classRotationSec',
      'towerSof',
      'towerElapsed',
      'towerLapsToGo',
      'towerLapsToGoFrom',
      'lapFlyout',
      'lapFlyoutSec',
      'towerTeamNames',
      'towerReplayBadge',
      'towerHeader'
    )
  },
  sessionBar: {
    raceClock: { group: 'clock', key: 'clockRace' },
    ...settings('clock', 'clockTimeOfDay', 'clockSunTimes', 'clockHoursFrom'),
    ...settings('tower', 'towerLapsToGo', 'towerLapsToGoFrom', 'towerReplayBadge')
  },
  trackmap: { ...settings('trackMap', 'directionArrows'), pitGhost: { group: 'pitWindow', key: 'ghostOnMap' } },
  pitWindow: { car: { state: 'pitWindowCar' }, extraSec: { state: 'pitWindowExtraSec' } },
  liveLap: { car: { state: 'liveLapCar' }, ...settings('liveLap', 'liveLapReference', 'liveLapHoldSec') },
  onboard: settings('onboard', 'speedUnit'),
  videoFeed: { showName: { group: 'videoFeed', key: 'videoFeedName' }, ...settings('videoFeed', 'videoFeedKeepConnected') },
  stints: { car: { state: 'stintsCar' }, ...settings('stints', 'minDriveMin', 'maxDriveMin') },
  positionChart: { ...HISTORY_CARS, ...settings('history', 'historyAxis') },
  stintPace: HISTORY_CARS,
  rivals: settings('rivals', 'effectiveGap')
}

function imageFields(id: BroadcastGraphicId): ApiFields {
  if (!IMAGE_GRAPHICS.includes(id as ImageGraphicId)) return {}
  const keys = imageKeys(id as ImageGraphicId)
  return { carImage: { group: 'images', key: keys.car }, helmetImage: { group: 'images', key: keys.helmet } }
}

export const GRAPHIC_API_FIELDS = Object.fromEntries(
  BROADCAST_GRAPHICS.map(({ id }) => {
    const { x, y } = alignKeys(id)
    const fields: ApiFields = {
      onAir: { state: 'onAir' },
      ...OWN_FIELDS[id],
      alignX: { group: 'align', key: x },
      alignY: { group: 'align', key: y },
      ...imageFields(id)
    }
    return [id, fields]
  })
) as Record<BroadcastGraphicId, ApiFields>

export const STATE_API_FIELDS: ApiFields = {
  // Before the rivals, they are checked against the new favorite.
  favorite: { state: 'favorite' },
  rivals: { state: 'rivals' },
  cameraHold: { state: 'cameraHold' },
  overlaysHidden: { state: 'overlaysHidden' },
  simUiHidden: { state: 'simUiHidden' }
}

// Groups that belong to no single graphic.
export const SETTINGS_API_GROUPS = [
  'graphics',
  'camera',
  'battleFinder',
  'favorite',
  'events',
  'replay',
  'obs'
] as const satisfies readonly SettingsGroup[]

// Special values of "target" in POST /camera.
export const CAMERA_API_TARGETS = ['favorite', 'closestBattle', ...CAMERA_TARGETS] as const

export function defaultSetting(group: SettingsGroup, key: string): unknown {
  return (DEFAULT_DIRECTOR_SETTINGS[group] as Record<string, unknown>)[key]
}

// Fields named "<group>.<name>".
export const SETTINGS_API_FIELDS: ApiFields = Object.fromEntries(
  SETTINGS_API_GROUPS.flatMap((group) =>
    Object.keys(DEFAULT_DIRECTOR_SETTINGS[group]).map((key) => [`${group}.${shortName(group, key)}`, { group, key }])
  )
)

const BOOLEAN_HINT = 'true | false | "toggle"'
const CARS_HINT = `["7", "12"]`

const STATE_HINTS: Record<ApiStateFieldId, string> = {
  onAir: BOOLEAN_HINT,
  battlePair: `${CARS_HINT} | "closest" | null`,
  battleTrend: BOOLEAN_HINT,
  gapsTrend: BOOLEAN_HINT,
  focusCar: '"7" | null',
  lowerThirdCar: '"7" | null',
  pitWindowCar: '"7" | null = favorite',
  pitWindowExtraSec: `${PIT_WINDOW_EXTRA_RANGE.min} to ${PIT_WINDOW_EXTRA_RANGE.max}`,
  liveLapCar: '"7" | null = camera car',
  stintsCar: '"7" | null = favorite',
  historyCars: `${CARS_HINT}, up to ${HISTORY_MAX_CARS} | null = automatic`,
  towerClass: 'classId | "next" | null = strongest class',
  favorite: '"7" | null',
  rivals: `${CARS_HINT}, up to ${MAX_RIVALS} | [] = none`,
  cameraHold: BOOLEAN_HINT,
  overlaysHidden: BOOLEAN_HINT,
  simUiHidden: `${BOOLEAN_HINT} (iRacing)`
}

// Allowed values of a field as text.
export function apiFieldHint(field: ApiField): string {
  if ('state' in field) return STATE_HINTS[field.state]
  const value = defaultSetting(field.group, field.key)
  if (typeof value === 'boolean') return BOOLEAN_HINT
  const range = DIRECTOR_SETTING_RANGES[field.key]
  if (typeof value === 'number') return range ? `${range.min} to ${range.max}` : 'number'
  const options = DIRECTOR_SETTING_OPTIONS[field.key]
  if (options) return [...options, 'next'].map((option) => `"${option}"`).join(' | ')
  return field.key === 'accentColor' ? '"#rrggbb"' : 'text'
}
