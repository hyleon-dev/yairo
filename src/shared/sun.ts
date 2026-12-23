// Sunrise and sunset with the NOAA approximation (accurate to about a minute away from the poles).

const RAD = Math.PI / 180
// Sun center 0.833° below the horizon: refraction plus the radius of the sun.
const ZENITH = 90.833

export type SunTimes =
  | { kind: 'normal'; sunriseUtcMin: number; sunsetUtcMin: number }
  | { kind: 'polarDay' }
  | { kind: 'polarNight' }

// dateIso: day of the event, "YYYY-MM-DD..." (the time part is ignored).
export function sunTimesUtc(dateIso: string, latDeg: number, lonDeg: number): SunTimes | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(dateIso)
  if (!match || !Number.isFinite(latDeg) || !Number.isFinite(lonDeg)) return null
  const year = Number(match[1])
  const dayOfYear = Math.round((Date.UTC(year, Number(match[2]) - 1, Number(match[3])) - Date.UTC(year, 0, 1)) / 86400000) + 1
  const daysInYear = Date.UTC(year + 1, 0, 1) - Date.UTC(year, 0, 1) === 366 * 86400000 ? 366 : 365
  const gamma = ((2 * Math.PI) / daysInYear) * (dayOfYear - 1)
  const eqTimeMin =
    229.18 *
    (0.000075 +
      0.001868 * Math.cos(gamma) -
      0.032077 * Math.sin(gamma) -
      0.014615 * Math.cos(2 * gamma) -
      0.040849 * Math.sin(2 * gamma))
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma)
  const lat = latDeg * RAD
  const cosHa = Math.cos(ZENITH * RAD) / (Math.cos(lat) * Math.cos(decl)) - Math.tan(lat) * Math.tan(decl)
  if (cosHa < -1) return { kind: 'polarDay' }
  if (cosHa > 1) return { kind: 'polarNight' }
  const haDeg = Math.acos(cosHa) / RAD
  const noonUtcMin = 720 - 4 * lonDeg - eqTimeMin
  return { kind: 'normal', sunriseUtcMin: noonUtcMin - 4 * haDeg, sunsetUtcMin: noonUtcMin + 4 * haDeg }
}

// Time zone estimated from the longitude, whole hours. Off by up to about an hour, e.g. in Spain.
export function estimatedUtcOffsetHours(lonDeg: number): number {
  return Math.round(lonDeg / 15)
}

const DAY_SEC = 86400

function wrapDay(sec: number): number {
  return ((sec % DAY_SEC) + DAY_SEC) % DAY_SEC
}

// Sunrise and sunset in local seconds of the day, with the estimated time zone plus a correction.
// null values: the sun does not rise or set that day.
export function localSunTimes(
  dateIso: string,
  latDeg: number,
  lonDeg: number,
  correctionHours: number
): { sunriseSec: number | null; sunsetSec: number | null; polar: 'day' | 'night' | null } | null {
  const times = sunTimesUtc(dateIso, latDeg, lonDeg)
  if (!times) return null
  if (times.kind !== 'normal') return { sunriseSec: null, sunsetSec: null, polar: times.kind === 'polarDay' ? 'day' : 'night' }
  const offsetSec = (estimatedUtcOffsetHours(lonDeg) + correctionHours) * 3600
  return {
    sunriseSec: wrapDay(times.sunriseUtcMin * 60 + offsetSec),
    sunsetSec: wrapDay(times.sunsetUtcMin * 60 + offsetSec),
    polar: null
  }
}

export interface SunState {
  night: boolean
  next: 'sunrise' | 'sunset' | null
  // Game time until the next sunrise or sunset.
  inSec: number | null
}

// Day or night at a time of day. Without sun times: fixed bounds 07:00 and 20:00.
export function sunState(
  timeOfDaySec: number,
  sun: { sunriseSec: number | null; sunsetSec: number | null; polar: 'day' | 'night' | null } | null
): SunState {
  const t = wrapDay(timeOfDaySec)
  if (sun?.polar) return { night: sun.polar === 'night', next: null, inSec: null }
  const rise = sun?.sunriseSec ?? 7 * 3600
  const set = sun?.sunsetSec ?? 20 * 3600
  const night = rise < set ? t < rise || t >= set : t >= set && t < rise
  if (!sun) return { night, next: null, inSec: null }
  const next = night ? 'sunrise' : 'sunset'
  return { night, next, inSec: wrapDay((night ? rise : set) - t) }
}
