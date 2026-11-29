import type { DirectorEvent, DirectorEventCar } from './director'
import { FLAG_BITS } from './types'

// Time formats shared by the director window and the broadcast graphics.

// 83.456 -> "1:23.456". Empty for no time.
export function formatLapTime(sec: number): string {
  if (!(sec > 0)) return ''
  const minutes = Math.floor(sec / 60)
  const rest = (sec - minutes * 60).toFixed(3).padStart(6, '0')
  return minutes > 0 ? `${minutes}:${rest}` : rest
}

// "+1.234", or "+1 LAP" / "+2 LAPS" when lapped. Empty for no value.
// `ahead`: the gap to a car in front, seen from the car behind, e.g. "-1.234".
export function formatGap(sec: number | null, lapsDown: number, ahead = false): string {
  const sign = ahead ? '-' : '+'
  if (lapsDown > 0) return `${sign}${lapsDown} ${lapsDown === 1 ? 'LAP' : 'LAPS'}`
  if (sec === null || !Number.isFinite(sec)) return ''
  if (ahead) return `${sec >= 0 ? '-' : '+'}${Math.abs(sec).toFixed(3)}`
  return `${sec < 0 ? '-' : '+'}${Math.abs(sec).toFixed(3)}`
}

export type FlagKind = 'checkered' | 'red' | 'caution' | 'yellow' | 'white' | 'green'

// Highest priority first, like a race control panel.
export function flagKind(flags: number): FlagKind | null {
  const has = (bit: number) => (flags & bit) !== 0
  if (has(FLAG_BITS.checkered)) return 'checkered'
  if (has(FLAG_BITS.red)) return 'red'
  if (has(FLAG_BITS.caution) || has(FLAG_BITS.cautionWaving)) return 'caution'
  if (has(FLAG_BITS.yellow) || has(FLAG_BITS.yellowWaving)) return 'yellow'
  if (has(FLAG_BITS.white)) return 'white'
  if (has(FLAG_BITS.green)) return 'green'
  return null
}

// 754 -> "12:34", 4354 -> "1:12:34".
export function formatClock(sec: number): string {
  const total = Math.max(0, Math.floor(sec))
  const h = Math.floor(total / 3600)
  const mm = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
  const ss = String(total % 60).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}

// Events without passedCars (leader) only have otherCar.
export function passedCarsOf(event: Pick<DirectorEvent, 'otherCar' | 'passedCars'>): DirectorEventCar[] {
  return event.passedCars ?? (event.otherCar ? [event.otherCar] : [])
}

export function passedCodes(event: Pick<DirectorEvent, 'otherCar' | 'passedCars'>): string[] {
  return passedCarsOf(event).map((car) => car.code)
}
