import type {
  DirectorBattle,
  DirectorCar,
  DirectorDriverGaps,
  DirectorPitWindow,
  DirectorTeamCar
} from '../../../../shared/director'
import { energyLapsLeft, energyText, formatClock, formatGap, formatLapTime } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { stagger } from '../anim'

const m = messages.broadcast
const MAX_DRIVERS = 6

interface Stat {
  label: string
  value: string
  sub?: string
  className?: string
}

// + = gap grows, - = gap shrinks, like the driver gaps graphic.
function trendText(battle: DirectorBattle | null | undefined): string | undefined {
  const trend = battle?.trendPerLapSec
  if (trend === null || trend === undefined || Math.abs(trend) < 0.0005) return undefined
  return `${trend < 0 ? '-' : '+'}${Math.abs(trend).toFixed(3)}${m.perLap}`
}

function stats(car: DirectorCar, behind: DirectorCar | null, gaps: DirectorDriverGaps | null, isRace: boolean): Stat[] {
  const list: Stat[] = []
  if (isRace) {
    // Measured gaps with trend if the driver gaps follow this car, else the timing values.
    const own = gaps?.carIdx === car.carIdx ? gaps : null
    const ahead =
      car.classPosition === 1
        ? m.towerLeader
        : own?.ahead
          ? formatGap(own.ahead.gapSec, own.ahead.lapsDown, true)
          : formatGap(car.intervalSec, car.lapsDownToAhead, true)
    const behindText = own?.behind
      ? formatGap(own.behind.gapSec, own.behind.lapsDown)
      : behind
        ? formatGap(behind.intervalSec, behind.lapsDownToAhead)
        : ''
    list.push({ label: m.cameraAhead, value: ahead || '–', sub: trendText(own?.ahead) })
    list.push({ label: m.cameraBehind, value: behindText || '–', sub: trendText(own?.behind) })
    list.push({
      label: m.compareStint,
      value: `${car.stintLaps}`,
      sub: car.stintSec !== null ? formatClock(car.stintSec) : undefined
    })
    list.push({ label: m.colPits, value: String(car.pitStops) })
  }

  list.push({ label: m.compareLast, value: formatLapTime(car.lastLapTime) || '–' })
  list.push({
    label: m.compareBest,
    value: formatLapTime(car.bestLapTime) || '–',
    className: car.isClassFastestLap ? 'bc-tower-fastest' : undefined
  })
  return list
}

function pitText(teamCar: DirectorTeamCar, pitWindow: DirectorPitWindow | null): string[] {
  const parts: string[] = []
  if (teamCar.pitInLaps !== null) parts.push(teamCar.pitInLaps === 0 ? m.teamCarPitDue : m.teamCarPitIn(teamCar.pitInLaps))
  if (pitWindow?.carIdx === teamCar.carIdx) parts.push(m.teamCarRejoins(pitWindow.classPosition))
  return parts
}

interface TeamCarGraphicProps {
  car: DirectorCar
  // Next car in the class, for the gap behind without driver gaps.
  behind: DirectorCar | null
  teamCar: DirectorTeamCar
  gaps: DirectorDriverGaps | null
  pitWindow: DirectorPitWindow | null
  isRace: boolean
}

// Everything about the favorite car at once, for a broadcast of one team (team-car-rivals.md, part A).
export function TeamCarGraphic({ car, behind, teamCar, gaps, pitWindow, isRace }: TeamCarGraphicProps) {
  const logo = manufacturerLogoDataUri(car.manufacturerLogoKey)
  const badge = car.status === 'pit' ? m.towerPit : car.status === 'out' ? m.towerOut : null
  const pit = isRace ? pitText(teamCar, pitWindow) : []
  const drivers = teamCar.drivers.slice(0, MAX_DRIVERS)
  const energy = energyText(car.energy)
  const lapsLeft = energyLapsLeft(car.energy)
  return (
    <div className="bc-cam bc-team">
      <div className="bc-battle-title">{car.teamName || m.teamCarTitle}</div>
      <div className="bc-cam-row bc-stagger">
        <div className="bc-cam-car" style={stagger(0)}>
          <span className="bc-battle-color" style={{ background: car.classColorHex }} />
          <span className="bc-battle-pos">{car.classPosition || '–'}</span>
          {logo && <img className="bc-battle-logo" src={logo} alt="" />}
          <span className="bc-cam-names">
            <span className="bc-cam-code">
              {car.code}
              <small>#{car.carNumber}</small>
            </span>
            <span className="bc-cam-name">{car.name}</span>
          </span>
          {badge && <span className={`bc-tower-badge bc-tower-badge-${car.status}`}>{badge}</span>}
        </div>
        {stats(car, behind, gaps, isRace).map((stat, index) => (
          <div key={stat.label} className="bc-cam-stat" style={stagger(index + 1)}>
            <small>{stat.label}</small>
            <span className={stat.className}>{stat.value}</span>
            {stat.sub && <small className="bc-team-sub">{stat.sub}</small>}
          </div>
        ))}
      </div>
      {(drivers.length > 1 || pit.length > 0 || energy) && (
        <div className="bc-team-foot bc-stagger">
          {drivers.length > 1 &&
            drivers.map((driver, index) => (
              <span
                key={driver.name}
                className={`bc-team-driver ${driver.driving ? 'driving' : ''} ${driver.seen ? '' : 'unseen'}`}
                style={stagger(index)}
              >
                {driver.name}
                {driver.driveSec > 0 && <small>{formatClock(driver.driveSec)}</small>}
              </span>
            ))}
          {energy && (
            <span className="bc-team-energy" style={stagger(drivers.length)}>
              {m.energyLabel}
              <b>{energy}</b>
              {lapsLeft !== null && <small>{m.energyLapsLeft(lapsLeft)}</small>}
            </span>
          )}
          {pit.map((text, index) => (
            <span key={text} className="bc-team-pit" style={stagger(drivers.length + 1 + index)}>
              {text}
            </span>
          ))}
        </div>
      )}
    </div>
  )
}
