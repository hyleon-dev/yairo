import type { DirectorCar, ImageChoice } from '../../../../shared/director'
import { formatIRating, positionsGained } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { stagger } from '../anim'
import { CarImage, HelmetImage } from '../CarImages'
import { CellText, gainedValue } from './TowerGraphic'

const m = messages.broadcast

interface LowerThirdGraphicProps {
  car: DirectorCar
  multiclass: boolean
  isRace: boolean
  images: ImageChoice
  // Keeps the car slot even while the image loads, so the width stays the same.
  carSlot: boolean
}

export function LowerThirdGraphic({ car, multiclass, isRace, images, carSlot }: LowerThirdGraphicProps) {
  const logo = manufacturerLogoDataUri(car.manufacturerLogoKey)
  const iRating = formatIRating(car.iRating)
  const gained = isRace ? positionsGained(car) : null
  const team = car.teamName && car.teamName !== car.name ? car.teamName : null
  return (
    <div className="bc-lower">
      <div className={`bc-lower-main bc-stagger ${carSlot ? 'with-car' : ''}`}>
        <span className="bc-battle-color" style={{ ...stagger(0), background: car.classColorHex }} />
        <span className="bc-lower-pos" style={stagger(0)}>
          {car.classPosition > 0 ? m.lowerThirdPosition(car.classPosition) : '–'}
        </span>
        <span className="bc-lower-number" style={stagger(1)}>
          #{car.carNumber}
        </span>
        <HelmetImage car={car} show={images.helmet} className="bc-lower-helmet" />
        <span className="bc-lower-names" style={stagger(2)}>
          <span className="bc-lower-name">
            {car.flagIsoCode && <span className={`fi fi-${car.flagIsoCode} bc-lower-flag`} />}
            <span className="bc-lower-text">{car.name}</span>
          </span>
          {team && <span className="bc-lower-team bc-lower-text">{team}</span>}
        </span>
        {logo && <img className="bc-lower-logo" src={logo} alt="" style={stagger(3)} />}
        {carSlot && (
          <span className="bc-lower-car" style={stagger(3)}>
            <CarImage car={car} show />
          </span>
        )}
      </div>
      <div className="bc-lower-info bc-stagger">
        {multiclass && (
          <span className="bc-lower-class" style={{ ...stagger(4), background: car.classColorHex }}>
            {car.className}
          </span>
        )}
        <span style={stagger(5)}>{car.carName}</span>
        {car.licString && (
          <span className="bc-lower-license" style={{ ...stagger(6), borderColor: car.licColorHex ?? undefined }}>
            {car.licString}
          </span>
        )}
        {iRating && <span style={stagger(7)}>iR {iRating}</span>}
        {isRace && car.startClassPosition !== null && (
          <span style={stagger(8)}>
            {m.lowerThirdStarted(car.startClassPosition)}
            {gained ? (
              <span className={gainedValue(gained).className}>
                {' · '}
                <CellText value={gainedValue(gained)} />
              </span>
            ) : null}
          </span>
        )}
      </div>
    </div>
  )
}
