import type { DirectorCar, ImageChoice } from '../../../../shared/director'
import { energyText, formatGap, formatLapTime, positionsGained } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { stagger } from '../anim'
import { CarImage, HelmetImage } from '../CarImages'
import { CellText, gainedValue } from './TowerGraphic'

const m = messages.broadcast

export function CamCarNames({ car }: { car: DirectorCar }) {
  return (
    <span className="bc-cam-names">
      <span className="bc-cam-code">
        {car.code}
        <small>#{car.carNumber}</small>
      </span>
      <span className="bc-cam-name">{car.name}</span>
    </span>
  )
}

interface Stat {
  label: string
  value: string
  className?: string
  // Slides in on change. Only for values that change once per lap, gaps change every frame.
  animate?: boolean
  sub?: string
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
  // Small below the last column, a column of its own would not fit the source width.
  const energy = energyText(car.energy)
  if (energy) list[list.length - 1].sub = m.energySub(energy)
  return list
}

interface CameraCarGraphicProps {
  car: DirectorCar
  // Next car in the class, for the gap behind.
  behind: DirectorCar | null
  isRace: boolean
  images: ImageChoice
}

// Live timing of the car on camera. The lower third shows the driver profile instead.
export function CameraCarGraphic({ car, behind, isRace, images }: CameraCarGraphicProps) {
  const logo = manufacturerLogoDataUri(car.manufacturerLogoKey)
  const gained = gainedValue(isRace ? positionsGained(car) : null)
  const badge = car.status === 'pit' ? m.towerPit : car.status === 'out' ? m.towerOut : null
  return (
    <div className="bc-cam">
      <div className="bc-battle-title">{m.cameraTitle}</div>
      <div className="bc-cam-row bc-stagger">
        <div className="bc-cam-car" style={stagger(0)}>
          <span className="bc-battle-color" style={{ background: car.classColorHex }} />
          <span className="bc-battle-pos">{car.classPosition || '–'}</span>
          {gained.className && <span className={`bc-cam-gained ${gained.className}`}><CellText value={gained} /></span>}
          {logo && <img className="bc-battle-logo" src={logo} alt="" />}
          <HelmetImage car={car} show={images.helmet} className="bc-cam-helmet" />
          <CamCarNames car={car} />
          <CarImage car={car} show={images.car} className="bc-cam-car-img" />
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
            {stat.sub && <small className="bc-team-sub">{stat.sub}</small>}
          </div>
        ))}
      </div>
    </div>
  )
}
