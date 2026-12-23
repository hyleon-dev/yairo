import type { CSSProperties } from 'react'
import type { DirectorCar, DirectorLiveLap } from '../../../../shared/director'
import { formatDelta, formatLapTime, formatRunningTime } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { stagger } from '../anim'

const m = messages.broadcast

// Running lap like in a qualifying broadcast: time, delta, sector boxes and the projected position.
export function LiveLapGraphic({ lap, car }: { lap: DirectorLiveLap; car: DirectorCar }) {
  const deltaClass = lap.deltaSec === null ? '' : lap.deltaSec <= 0 ? 'bc-live-faster' : 'bc-live-slower'
  return (
    <div className="bc-live" style={{ '--class-color': car.classColorHex } as CSSProperties}>
      <div className="bc-radio-row bc-live-row bc-stagger">
        <span className="bc-battle-color" style={stagger(0)} />
        <span className="bc-radio-number" style={stagger(0)}>
          {car.code}
        </span>
        <span className={`bc-live-time ${lap.finished ? 'bc-live-finished' : ''}`} style={stagger(1)}>
          {formatRunningTime(lap.lapTimeSec)}
        </span>
        <span className={`bc-live-delta ${deltaClass}`} style={stagger(2)}>
          {formatDelta(lap.deltaSec)}
        </span>
        {lap.projectedClassPosition !== null && (
          <span className="bc-live-position" style={stagger(3)}>
            P{lap.projectedClassPosition}
          </span>
        )}
      </div>
      <div className="bc-live-sectors bc-stagger">
        {lap.sectors.map((sector, index) => (
          <span key={index} className={`bc-live-sector ${sector.color ?? ''}`} style={stagger(index + 1)}>
            <small>{m.liveLapSector(index)}</small>
            {sector.time !== null ? formatLapTime(sector.time) : ''}
          </span>
        ))}
      </div>
    </div>
  )
}
