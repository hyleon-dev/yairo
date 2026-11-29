import type { CSSProperties } from 'react'
import type { DirectorCar } from '../../../../shared/director'
import { messages } from '../../../../shared/messages'
import { stagger } from '../anim'

const m = messages.broadcast

const WAVE_BARS = 5

// Who speaks on the radio right now. Audio bars in the class color show the speaking.
export function RadioGraphic({ car }: { car: DirectorCar }) {
  const team = car.teamName && car.teamName !== car.name ? car.teamName : null
  return (
    <div className="bc-radio" style={{ '--class-color': car.classColorHex } as CSSProperties}>
      <div className="bc-battle-title">{m.radioTitle}</div>
      <div className="bc-radio-row bc-stagger">
        <span className="bc-battle-color" style={stagger(0)} />
        <span className="bc-radio-number" style={stagger(0)}>
          #{car.carNumber}
        </span>
        <span className="bc-radio-names" style={stagger(1)}>
          <span className="bc-radio-name">
            {car.flagIsoCode && <span className={`fi fi-${car.flagIsoCode} bc-lower-flag`} />}
            {car.name}
          </span>
          {team && <span className="bc-radio-team">{team}</span>}
        </span>
        <span className="bc-radio-wave" style={stagger(2)} aria-hidden>
          {Array.from({ length: WAVE_BARS }, (_, index) => (
            <span key={index} style={{ '--bar': index } as CSSProperties} />
          ))}
        </span>
      </div>
    </div>
  )
}
