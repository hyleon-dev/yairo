import type { DirectorFrame } from '../../../../shared/director'
import { messages } from '../../../../shared/messages'
import { sessionLabel, temperature } from '../sessionFormat'
import { stagger } from '../anim'
import { formatClock } from '../../../../shared/directorFormat'

const m = messages.broadcast

export function IntroGraphic({ frame }: { frame: DirectorFrame }) {
  const { session, classes } = frame
  const weather = session.weather
  const durationSec = session.timeTotalSec ?? session.timeRemainSec
  const facts: [string, string][] = []
  if (session.trackLengthKm) facts.push([m.introLength, `${session.trackLengthKm.toFixed(2)} km`])
  if (session.turns) facts.push([m.introTurns, String(session.turns)])
  if (session.isRace && session.lapsTotal) facts.push([m.introLaps, String(session.lapsTotal)])
  else if (durationSec !== null && durationSec > 0) facts.push([m.introDuration, formatClock(durationSec)])
  facts.push([m.introAir, temperature(session.airTemp, session.tempUnit)])
  facts.push([m.introTrack, temperature(session.trackTemp, session.tempUnit)])
  if (weather?.skies) facts.push([m.introSkies, m.skies[weather.skies]])
  if (weather && weather.rain > 0) facts.push([m.introRain, `${Math.round(weather.rain * 100)}%`])
  if (weather && weather.trackWetness > 1) facts.push([m.introSurface, m.wetness[weather.trackWetness] ?? ''])
  if (weather) facts.push([m.introWind, `${Math.round(weather.windKph)} km/h`])

  return (
    <div className="bc-intro">
      <div className="bc-battle-title">{sessionLabel(session.type)}</div>
      <div className="bc-intro-head bc-stagger">
        <span className="bc-intro-track" style={stagger(0)}>
          {session.trackName}
        </span>
        {(session.trackConfig || session.trackLocation) && (
          <span className="bc-intro-sub" style={stagger(1)}>
            {[session.trackConfig, session.trackLocation].filter(Boolean).join(' · ')}
          </span>
        )}
      </div>
      <div className="bc-intro-facts bc-stagger">
        {facts.map(([label, value], index) => (
          <div key={label} className="bc-intro-fact" style={stagger(index + 2)}>
            <span className="bc-intro-label">{label}</span>
            <span className="bc-intro-value">{value}</span>
          </div>
        ))}
      </div>
      <div className="bc-intro-classes bc-stagger">
        {classes.map((info, index) => (
          <div key={info.classId} className="bc-intro-class" style={stagger(index + facts.length + 2)}>
            <span className="bc-battle-color" style={{ background: info.colorHex }} />
            <span className="bc-intro-class-name">{info.className}</span>
            <span className="bc-intro-class-cars">{m.introCars(info.carCount)}</span>
            {info.strengthOfField !== null && (
              <span className="bc-intro-class-sof">
                {m.introSof} {Math.round(info.strengthOfField)}
              </span>
            )}
          </div>
        ))}
      </div>
    </div>
  )
}
