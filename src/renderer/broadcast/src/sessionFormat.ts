import type { DirectorSession } from '../../../shared/director'
import { formatClock } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'

const m = messages.broadcast

export function sessionLabel(type: string): string {
  const lower = type.toLowerCase()
  if (lower.includes('qualif')) return m.towerSession.qualify
  if (lower.includes('race')) return m.towerSession.race
  if (lower.includes('warm')) return m.towerSession.warmup
  return m.towerSession.practice
}

// "LAP x / y" or the time left. After the chequered flag, SessionTimeRemain no longer counts the race time.
export function sessionProgress(session: DirectorSession): string {
  if (session.state === 'checkered' || session.state === 'cooldown') return m.towerFinished
  if (session.isRace && session.lapsTotal !== null && session.lapsTotal > 0) {
    return m.towerLap(Math.min(Math.max(session.leaderLap, 1), session.lapsTotal), session.lapsTotal)
  }
  if (session.timeRemainSec !== null && session.timeRemainSec > 0) return formatClock(session.timeRemainSec)
  // Timed race at 0:00: the leader still finishes the current lap.
  if (session.isRace && session.leaderLap > 0) return m.towerFinalLap
  return ''
}

export function temperature(value: number, unit: string): string {
  return `${Math.round(value)}°${unit || 'C'}`
}
