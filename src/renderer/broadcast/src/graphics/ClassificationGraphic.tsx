import type { CSSProperties } from 'react'
import type { DirectorCar, DirectorFrame, ImageChoice } from '../../../../shared/director'
import { formatGap, formatLapTime, positionsGained } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { sessionLabel } from '../sessionFormat'
import { stagger } from '../anim'
import { CarImage, HelmetImage } from '../CarImages'
import { CellText, gainedValue } from './TowerGraphic'

const m = messages.broadcast

// More cars than this go into a second column.
const ROWS_PER_COLUMN = 20

type Kind = 'grid' | 'result' | 'standings'

function kindOf(frame: DirectorFrame): Kind {
  const { isRace, state, leaderLap } = frame.session
  if (state === 'checkered' || state === 'cooldown') return 'result'
  if (isRace && (state === 'get-in-car' || state === 'warmup' || state === 'parade' || leaderLap === 0)) return 'grid'
  return 'standings'
}

// iRacing repeats the driver name as team name in races without teams.
function hasTeam(car: DirectorCar): boolean {
  return car.teamName !== '' && car.teamName !== car.name
}

interface RowProps {
  car: DirectorCar
  kind: Kind
  isRace: boolean
  index: number
  images: ImageChoice
}

function Row({ car, kind, isRace, index, images }: RowProps) {
  const logo = manufacturerLogoDataUri(car.manufacturerLogoKey)
  const leader = car.classPosition === 1
  const gap = leader
    ? isRace
      ? m.towerLeader
      : formatLapTime(car.bestLapTime)
    : formatGap(car.gapToClassLeaderSec, car.lapsDownToLeader)
  const change = gainedValue(positionsGained(car))
  return (
    <div className="bc-class-row bc-tower-row-in" style={stagger(index)}>
      <span className="bc-class-pos">{car.classPosition || '–'}</span>
      <span className="bc-tower-color" style={{ background: car.classColorHex }} />
      <span className="bc-class-number">#{car.carNumber}</span>
      <span className="bc-class-flag">{car.flagIsoCode && <span className={`fi fi-${car.flagIsoCode}`} />}</span>
      {images.helmet && (
        <span className="bc-class-helmet">
          <HelmetImage car={car} show />
        </span>
      )}
      <span className="bc-class-name">{car.name}</span>
      {images.car && (
        <span className="bc-class-car">
          <CarImage car={car} show />
        </span>
      )}
      {/* The car image shows the make already. */}
      {!images.car && <span className="bc-class-logo">{logo && <img src={logo} alt="" />}</span>}
      {kind === 'grid' ? (
        <span className="bc-class-team">{hasTeam(car) ? car.teamName : car.carName}</span>
      ) : (
        <>
          {isRace && <span className="bc-class-num bc-class-laps">{car.lapsCompleted}</span>}
          <span className="bc-class-num">{gap}</span>
          <span className={`bc-class-num ${car.isClassFastestLap ? 'bc-tower-fastest' : ''}`}>
            {formatLapTime(car.bestLapTime)}
          </span>
          {isRace && <span className={`bc-class-num bc-class-small ${change.className ?? ''}`}><CellText value={change} /></span>}
        </>
      )}
    </div>
  )
}

function Header({ kind, isRace, images, teams }: { kind: Kind; isRace: boolean; images: ImageChoice; teams: boolean }) {
  return (
    <div className="bc-class-row bc-class-header">
      <span className="bc-class-pos">{m.colPos}</span>
      <span className="bc-tower-color" />
      <span className="bc-class-number" />
      <span className="bc-class-flag" />
      {images.helmet && <span className="bc-class-helmet" />}
      <span className="bc-class-name">{m.colDriver}</span>
      {images.car ? <span className="bc-class-car" /> : <span className="bc-class-logo" />}
      {kind === 'grid' ? (
        <span className="bc-class-team">{teams ? m.colTeam : m.colCar}</span>
      ) : (
        <>
          {isRace && <span className="bc-class-num bc-class-laps">{m.colLaps}</span>}
          <span className="bc-class-num">{m.colGap}</span>
          <span className="bc-class-num">{m.colBest}</span>
          {isRace && <span className="bc-class-num bc-class-small">{m.colGained}</span>}
        </>
      )}
    </div>
  )
}

interface ClassificationGraphicProps {
  frame: DirectorFrame
  // Same class as the timing tower. null = strongest class.
  classId: number | null
  images: ImageChoice
}

export function ClassificationGraphic({ frame, classId, images: chosen }: ClassificationGraphicProps) {
  const info = frame.classes.find((entry) => entry.classId === classId) ?? frame.classes[0]
  if (!info) return null
  const kind = kindOf(frame)
  const { isRace } = frame.session
  const cars = frame.cars
    .filter((car) => car.classId === info.classId)
    .sort((a, b) => (a.classPosition || Infinity) - (b.classPosition || Infinity))
  const columns = cars.length > ROWS_PER_COLUMN ? [cars.slice(0, Math.ceil(cars.length / 2)), cars.slice(Math.ceil(cars.length / 2))] : [cars]
  const title =
    kind === 'grid' ? m.classificationGrid : kind === 'result' ? `${sessionLabel(frame.session.type)} ${m.classificationResult}` : m.classificationStandings

  // Columns only when the sim has images (not LMU).
  const hasImages = cars.some((car) => car.carImage || car.helmetImage)
  const images = { car: chosen.car && hasImages, helmet: chosen.helmet && hasImages }
  const teams = cars.some(hasTeam)
  let index = 0
  return (
    // Keyed by class, so a class switch lets the rows slide in again.
    <div key={info.classId} className="bc-class">
      <div className="bc-class-title">
        <span className="bc-battle-title">{title}</span>
        <span className="bc-class-track">{frame.session.trackName}</span>
        {frame.classes.length > 1 && (
          <span className="bc-tower-class bc-class-classname" style={{ '--class-color': info.colorHex } as CSSProperties}>
            {info.className}
          </span>
        )}
      </div>
      <div className="bc-class-columns">
        {columns.map((column, columnIndex) => (
          <div key={columnIndex} className={`bc-class-column ${columns.length > 1 ? 'half' : ''}`}>
            <Header kind={kind} isRace={isRace} images={images} teams={teams} />
            {column.map((car) => (
              <Row key={car.carIdx} car={car} kind={kind} isRace={isRace} index={index++} images={images} />
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
