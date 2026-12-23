import type { DirectorSession, DirectorSettings, DirectorSync } from '../../../../shared/director'
import { sunState } from '../../../../shared/sun'
import { SyncBadge } from '../SyncBadge'
import { flagKind } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { hoursMinutes, raceClock, sessionLabel, temperature, timeOfDay } from '../sessionFormat'
import { stagger } from '../anim'

const m = messages.broadcast

interface SessionBarProps {
  session: DirectorSession
  lapsToGoFrom: number | null
  sync: DirectorSync
  replayBadge: boolean
  clock: DirectorSettings['clock']
}

function SunIcon({ night }: { night: boolean }) {
  return (
    <svg className="bc-sbar-sun" viewBox="0 0 24 24" aria-hidden="true">
      {night ? (
        <path d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z" fill="currentColor" />
      ) : (
        <g fill="currentColor" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <circle cx="12" cy="12" r="4.5" stroke="none" />
          {[0, 45, 90, 135, 180, 225, 270, 315].map((angle) => (
            <line key={angle} x1="12" y1="2.5" x2="12" y2="4.5" transform={`rotate(${angle} 12 12)`} />
          ))}
        </g>
      )}
    </svg>
  )
}

export function SessionBarGraphic({ session, lapsToGoFrom, sync, replayBadge, clock }: SessionBarProps) {
  const race = raceClock(session, clock.clockHoursFrom, lapsToGoFrom)
  const sun = session.timeOfDaySec !== null ? sunState(session.timeOfDaySec, session.sun) : null
  const sunText =
    clock.clockSunTimes && sun?.next && sun.inSec !== null
      ? (sun.next === 'sunrise' ? m.clockSunrise : m.clockSunset)(hoursMinutes(sun.inSec))
      : null
  const flag = flagKind(session.flags)
  const weather = session.weather
  const facts: [string, string][] = [
    [m.introAir, temperature(session.airTemp, session.tempUnit)],
    [m.introTrack, temperature(session.trackTemp, session.tempUnit)]
  ]
  if (weather?.skies) facts.push([m.introSkies, m.skies[weather.skies]])
  if (weather && weather.rain > 0) facts.push([m.introRain, `${Math.round(weather.rain * 100)}%`])

  return (
    <div className="bc-sbar">
      <div className="bc-sbar-row bc-stagger">
        <span className="bc-sbar-type" style={stagger(0)}>
          {sessionLabel(session.type)}
          <SyncBadge sync={sync} showReplay={replayBadge} />
        </span>
        <span className="bc-sbar-track" style={stagger(1)}>
          <span className="bc-sbar-track-name">
            {session.trackName}
            {session.trackConfig && <small>{session.trackConfig}</small>}
          </span>
        </span>
        {clock.clockRace && race.text && (
          <span className="bc-sbar-progress" style={stagger(2)}>
            {race.text}
            {race.sub && <small>{race.sub}</small>}
            {race.progress !== null && (
              <span className="bc-sbar-bar">
                <span style={{ transform: `scaleX(${race.progress})` }} />
              </span>
            )}
          </span>
        )}
        {facts.map(([label, value], index) => (
          <span key={label} className="bc-sbar-fact" style={stagger(index + 3)}>
            <small>{label}</small>
            {value}
          </span>
        ))}
        {clock.clockTimeOfDay && session.timeOfDaySec !== null && sun && (
          <span className={`bc-sbar-time ${sun.night ? 'night' : ''}`} style={stagger(facts.length + 3)}>
            <SunIcon night={sun.night} />
            <span className="bc-sbar-time-text">
              {timeOfDay(session.timeOfDaySec)}
              {sunText && <small>{sunText}</small>}
            </span>
          </span>
        )}
      </div>
      {/* Keyed so a flag change wipes in again. Green only shows as a thin bar. */}
      {flag && (
        <div key={flag} className={`bc-tower-flag bc-tower-flag-${flag}`}>
          {flag !== 'green' && m.towerFlags[flag]}
        </div>
      )}
    </div>
  )
}
