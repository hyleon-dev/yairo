import type { DirectorCar } from '../../../../shared/director'
import { formatGap, formatLapTime } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { stagger } from '../anim'

const m = messages.broadcast

interface Stat {
  label: string
  value: string
  className?: string
  // Slides in on change. Only for values that change once per lap, gaps change every frame.
  animate?: boolean
}

function stats(car: DirectorCar, behind: DirectorCar | null, isRace: boolean): Stat[] {
  const list: Stat[] = []
  if (isRace) {
    const ahead = car.classPosition === 1 ? m.towerLeader : formatGap(car.intervalSec, car.lapsDownToAhead, true)
    list.push({ label: m.cameraAhead, value: ahead || '–' })
    list.push({ label: m.cameraBehind, value: (behind && formatGap(behind.intervalSec, behind.lapsDownToAhead)) || '–' })
  }
  list.push({ label: m.compareLast, value: formatLapTime(car.lastLapTime) || '–', animate: true })
  list.push({
    label: m.compareBest,
    value: formatLapTime(car.bestLapTime) || '–',
    className: car.isClassFastestLap ? 'bc-tower-fastest' : undefined,
    animate: true
  })
  if (isRace) {
    list.push({ label: m.compareStint, value: String(car.stintLaps) })
    list.push({ label: m.colPits, value: String(car.pitStops) })
  }
  return list
}

interface CameraCarGraphicProps {
  car: DirectorCar
  // Next car in the class, for the gap behind.
  behind: DirectorCar | null
  isRace: boolean
}

// Live timing of the car on camera. The lower third shows the driver profile instead.
export function CameraCarGraphic({ car, behind, isRace }: CameraCarGraphicProps) {
  const logo = manufacturerLogoDataUri(car.manufacturerLogoKey)
  const badge = car.status === 'pit' ? m.towerPit : car.status === 'out' ? m.towerOut : null
  return (
    <div className="bc-cam">
      <div className="bc-battle-title">{m.cameraTitle}</div>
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
        {stats(car, behind, isRace).map((stat, index) => (
          <div key={stat.label} className="bc-cam-stat" style={stagger(index + 1)}>
            <small>{stat.label}</small>
            <span
              key={stat.animate ? stat.value : undefined}
              className={`${stat.animate ? 'bc-value-in' : ''} ${stat.className ?? ''}`}
            >
              {stat.value}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
