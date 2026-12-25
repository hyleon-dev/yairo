import type { DirectorSession } from '../../../shared/director'
import { formatClock } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'
import { clamp01 } from '../../../shared/utils'

const m = messages.broadcast

export function isQualifying(type: string): boolean {
  return type.toLowerCase().includes('qualif')
}

export function sessionLabel(type: string): string {
  const lower = type.toLowerCase()
  if (isQualifying(type)) return m.towerSession.qualify
  if (lower.includes('race')) return m.towerSession.race
  if (lower.includes('warm')) return m.towerSession.warmup
  return m.towerSession.practice
}

// "LAP x / y" or the time left. After the chequered flag, SessionTimeRemain no longer counts the race time.
// lapsToGoFrom: "5 TO GO" from this many laps left, null = off.
export function sessionProgress(session: DirectorSession, lapsToGoFrom: number | null = null): string {
  if (session.state === 'checkered' || session.state === 'cooldown') return m.towerFinished
  const toGo = session.lapsToGo
  if (lapsToGoFrom !== null && toGo !== null && toGo > 0 && toGo <= lapsToGoFrom) {
    return toGo === 1 ? m.towerFinalLap : m.towerToGo(toGo)
  }
  if (session.isRace && session.lapsTotal !== null && session.lapsTotal > 0) {
    return m.towerLap(Math.min(Math.max(session.leaderLap, 1), session.lapsTotal), session.lapsTotal)
  }
  if (session.timeRemainSec !== null && session.timeRemainSec > 0) return formatClock(session.timeRemainSec)
  // Timed race at 0:00: the leader still finishes the current lap.
  if (session.isRace && session.leaderLap > 0) return m.towerFinalLap
  return ''
}

export interface RaceClock {
  text: string
  // Time left below "HOUR x / y".
  sub: string | null
  // 0..1, null without a known length.
  progress: number | null
}

function hoursText(sec: number): string {
  return String(Math.round((sec / 3600) * 10) / 10)
}

// Race clock of the session bar (endurance-clock.md): "HOUR 13 / 24" from hoursFrom hours of race length,
// "1:24:51 / 2:00:00" below, "LAP 120 / 300" in lap races. Other sessions: the plain progress text.
export function raceClock(session: DirectorSession, hoursFrom: number, lapsToGoFrom: number | null = null): RaceClock {
  const text = sessionProgress(session, lapsToGoFrom)
  if (!session.isRace) return { text, sub: null, progress: null }
  if (session.state === 'checkered' || session.state === 'cooldown') return { text, sub: null, progress: 1 }
  if (session.lapsTotal !== null && session.lapsTotal > 0) {
    return { text, sub: null, progress: session.leaderLap > 0 ? clamp01((session.leaderLap - 1) / session.lapsTotal) : 0 }
  }
  const total = session.timeTotalSec
  const elapsed = session.raceElapsedSec
  if (total === null || elapsed === null) return { text, sub: null, progress: null }
  const progress = clamp01(elapsed / total)
  // Time is up, the leader finishes the lap: keep "FINAL LAP".
  if (session.timeRemainSec !== null && session.timeRemainSec <= 0) return { text, sub: null, progress }
  if (total >= hoursFrom * 3600) {
    const hour = Math.min(Math.floor(elapsed / 3600) + 1, Math.ceil(total / 3600))
    const remain = session.timeRemainSec ?? total - elapsed
    return { text: m.clockHour(hour, hoursText(total)), sub: formatClock(remain), progress }
  }
  return { text: `${formatClock(elapsed)} / ${formatClock(total)}`, sub: null, progress }
}

// "03:42", 24 hours.
export function timeOfDay(sec: number): string {
  const total = Math.floor(((sec % 86400) + 86400) % 86400)
  return `${String(Math.floor(total / 3600)).padStart(2, '0')}:${String(Math.floor((total % 3600) / 60)).padStart(2, '0')}`
}

// "1:10" for the time until sunrise or sunset.
export function hoursMinutes(sec: number): string {
  const minutes = Math.round(sec / 60)
  return `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}`
}

export function temperature(value: number, unit: string): string {
  return `${Math.round(value)}°${unit || 'C'}`
}
