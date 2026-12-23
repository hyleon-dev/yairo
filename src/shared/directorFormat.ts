import type { DirectorCar, DirectorCarStints, DirectorEnergy, DirectorEvent, DirectorEventCar, DirectorFrame, DirectorStint } from './director'
import { FLAG_BITS, SIM_FEATURES, SIMULATOR_IDS, type SimulatorId } from './types'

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
  if (lapsDown > 0) return `${sign}${lapsDown} ${lapsDown === 1 ? 'lap' : 'laps'}`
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

// Class positions gained since the green flag, negative = lost. null if the start position is unknown.
export function positionsGained(car: Pick<DirectorCar, 'startClassPosition' | 'classPosition'>): number | null {
  if (car.startClassPosition === null || car.classPosition <= 0) return null
  return car.startClassPosition - car.classPosition
}

// "▲ 3", "▼ 2", "–" for none or unknown.
export function formatPositionsGained(gained: number | null): string {
  if (!gained) return '–'
  return gained > 0 ? `▲ ${gained}` : `▼ ${-gained}`
}

// 2412 -> "2.4k", 850 -> "850". null without iRating (LMU).
export function formatIRating(iRating: number | null): string | null {
  if (iRating === null || !(iRating > 0)) return null
  return iRating >= 1000 ? `${(iRating / 1000).toFixed(1)}k` : String(iRating)
}

// Short enough for the tower value column.
const SHORT_COMPOUNDS: Record<string, string> = { intermediate: 'Inter', medium: 'Med' }

export function shortCompoundName(name: string): string {
  const short = SHORT_COMPOUNDS[name.toLowerCase()] ?? name.slice(0, 6).toLowerCase()
  return short.charAt(0).toUpperCase() + short.slice(1)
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

export function simHasReplay(sim: string): boolean {
  return SIMULATOR_IDS.includes(sim as SimulatorId) && SIM_FEATURES[sim as SimulatorId].replay
}

// The user drives: the sim then only allows the driving cameras, and no replay control.
export function replayAvailable(frame: DirectorFrame | null): frame is DirectorFrame {
  return frame !== null && !frame.isDriving && simHasReplay(frame.sim)
}

// Only events of the current session, the sim's replay can't jump to another one.
export function canReplay(event: DirectorEvent, frame: DirectorFrame | null): boolean {
  if (!replayAvailable(frame)) return false
  return (event.sessionNum ?? frame.session.sessionNum) === frame.session.sessionNum && event.sessionTimeSec <= frame.session.timeSec
}

// Track third 1..3 as rough location. The sims give no sector or corner names.
export function trackThird(lapDistPct: number): number {
  return Math.min(3, Math.max(1, Math.floor(lapDistPct * 3) + 1))
}

export function involvedCarsOf(event: Pick<DirectorEvent, 'involvedCars' | 'car'>): DirectorEventCar[] {
  return event.involvedCars ?? (event.car ? [event.car] : [])
}

// A prediction, so one decimal is enough.
export function formatPitGap(sec: number): string {
  return `${sec.toFixed(1)} s`
}

// "-0.214", "+1.032". Empty without value.
export function formatDelta(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return ''
  return `${sec < 0 ? '-' : '+'}${Math.abs(sec).toFixed(3)}`
}

// Running lap time, also below one second ("0.412").
export function formatRunningTime(sec: number): string {
  return sec > 0 ? formatLapTime(sec) : '0.000'
}

// Driver colors of the stint history, in the order the drivers first drove the car.
export const STINT_DRIVER_COLORS = ['#3b82f6', '#f59e0b', '#10b981', '#ec4899', '#8b5cf6', '#06b6d4', '#ef4444', '#84cc16']

export function stintDriverIndex(data: DirectorCarStints, stint: Pick<DirectorStint, 'driverId' | 'driverName'>): number {
  return data.drivers.findIndex((driver) =>
    driver.driverId !== null ? driver.driverId === stint.driverId : driver.driverName === stint.driverName
  )
}

// Drive time per driver with the running stint up to nowSec.
export function driveTimes(data: DirectorCarStints, nowSec: number): number[] {
  const times = data.drivers.map((driver) => driver.driveSec)
  const running = data.stints[data.stints.length - 1]
  if (running && running.endTimeSec === null) {
    const index = stintDriverIndex(data, running)
    if (index >= 0) times[index] += Math.max(0, nowSec - running.startTimeSec)
  }
  return times
}

// Where a driver stands against the drive time rules. Rules in minutes, 0 = none. null without rules.
export function driveRuleStatus(
  driveSec: number,
  minDriveMin: number,
  maxDriveMin: number
): { kind: 'toMin' | 'left' | 'over'; sec: number } | null {
  const minSec = minDriveMin * 60
  const maxSec = maxDriveMin * 60
  if (maxSec > 0 && driveSec > maxSec) return { kind: 'over', sec: driveSec - maxSec }
  if (minSec > 0 && driveSec < minSec) return { kind: 'toMin', sec: minSec - driveSec }
  if (maxSec > 0) return { kind: 'left', sec: maxSec - driveSec }
  return null
}

// Team names in the tower: iRacing says if it is a team race, in LMU a car with a driver change shows it.
export function showsTeamNames(frame: Pick<DirectorFrame, 'session' | 'cars'>, enabled: boolean): boolean {
  if (!enabled) return false
  if (frame.session.isTeamRace !== null) return frame.session.isTeamRace
  return frame.cars.some((car) => car.driverChanges > 0)
}

// "62%" for virtual energy, else "48 L". null without data.
export function energyText(energy: DirectorEnergy | null): string | null {
  if (energy?.vePct != null) return `${Math.round(energy.vePct)}%`
  if (energy?.fuelL != null) return `${Math.round(energy.fuelL)} L`
  return null
}

// Whole laps left, null before the first clean lap.
export function energyLapsLeft(energy: DirectorEnergy | null): number | null {
  return energy?.lapsLeft != null ? Math.floor(energy.lapsLeft) : null
}
