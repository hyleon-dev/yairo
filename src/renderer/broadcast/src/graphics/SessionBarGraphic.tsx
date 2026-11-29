import type { DirectorSession } from '../../../../shared/director'
import { flagKind } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { sessionLabel, sessionProgress, temperature } from '../sessionFormat'
import { stagger } from '../anim'

const m = messages.broadcast

export function SessionBarGraphic({ session }: { session: DirectorSession }) {
  const progress = sessionProgress(session)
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
        </span>
        <span className="bc-sbar-track" style={stagger(1)}>
          {session.trackName}
          {session.trackConfig && <small>{session.trackConfig}</small>}
        </span>
        {progress && (
          <span className="bc-sbar-progress" style={stagger(2)}>
            {progress}
          </span>
        )}
        {facts.map(([label, value], index) => (
          <span key={label} className="bc-sbar-fact" style={stagger(index + 3)}>
            <small>{label}</small>
            {value}
          </span>
        ))}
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
