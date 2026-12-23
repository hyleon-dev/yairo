import type { CSSProperties } from 'react'
import type { DirectorCar, DirectorPitWindow } from '../../../../shared/director'
import { formatPitGap } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { stagger } from '../anim'

const m = messages.broadcast

export function PitWindowGraphic({ window, cars }: { window: DirectorPitWindow; cars: DirectorCar[] }) {
  const car = cars.find((entry) => entry.carIdx === window.carIdx)
  const code = (carIdx: number) => cars.find((entry) => entry.carIdx === carIdx)?.code ?? '???'
  if (!car) return null
  return (
    <div className="bc-radio" style={{ '--class-color': car.classColorHex } as CSSProperties}>
      <div className="bc-battle-title">{m.pitWindowTitle(car.code)}</div>
      <div className="bc-radio-row bc-stagger">
        <span className="bc-battle-color" style={stagger(0)} />
        <span className="bc-radio-number" style={stagger(0)}>
          P{window.classPosition}
        </span>
        <span className="bc-radio-names" style={stagger(1)}>
          {window.ahead && (
            <span className="bc-pit-line">{m.pitWindowBehind(formatPitGap(window.ahead.gapSec), code(window.ahead.carIdx))}</span>
          )}
          {window.behind && (
            <span className="bc-pit-line bc-pit-sub">
              {m.pitWindowAhead(formatPitGap(window.behind.gapSec), code(window.behind.carIdx))}
            </span>
          )}
        </span>
      </div>
    </div>
  )
}
