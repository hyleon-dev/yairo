import type { DirectorCar } from '../../../../shared/director'
import { messages } from '../../../../shared/messages'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { stagger } from '../anim'

const m = messages.broadcast

function formatIRating(iRating: number | null): string | null {
  if (iRating === null || !(iRating > 0)) return null
  return iRating >= 1000 ? `${(iRating / 1000).toFixed(1)}k` : String(iRating)
}

export function LowerThirdGraphic({ car, multiclass }: { car: DirectorCar; multiclass: boolean }) {
  const logo = manufacturerLogoDataUri(car.manufacturerLogoKey)
  const iRating = formatIRating(car.iRating)
  const team = car.teamName && car.teamName !== car.name ? car.teamName : null
  return (
    <div className="bc-lower">
      <div className="bc-lower-main bc-stagger">
        <span className="bc-battle-color" style={{ ...stagger(0), background: car.classColorHex }} />
        <span className="bc-lower-pos" style={stagger(0)}>
          {car.classPosition > 0 ? m.lowerThirdPosition(car.classPosition) : '–'}
        </span>
        <span className="bc-lower-number" style={stagger(1)}>
          #{car.carNumber}
        </span>
        <span className="bc-lower-names" style={stagger(2)}>
          <span className="bc-lower-name">
            {car.flagIsoCode && <span className={`fi fi-${car.flagIsoCode} bc-lower-flag`} />}
            {car.name}
          </span>
          {team && <span className="bc-lower-team">{team}</span>}
        </span>
        {logo && <img className="bc-lower-logo" src={logo} alt="" style={stagger(3)} />}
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
      </div>
    </div>
  )
}
