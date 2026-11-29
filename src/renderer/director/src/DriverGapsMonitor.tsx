import { X } from 'lucide-react'
import type { DirectorBattle, DirectorFrame } from '../../../shared/director'
import { formatGap } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'
import { CarLabel } from './CarLabel'

const m = messages.director


function GapLabel({ battle, ahead }: { battle: DirectorBattle; ahead: boolean }) {
  const trend = battle.trendPerLapSec
  return (
    <span className="director-gap-label">
      <strong>{formatGap(battle.gapSec, battle.lapsDown, ahead) || m.measuring}</strong>
      {trend !== null && (
        <small className={trend < 0 ? 'director-closing' : 'director-pulling'}>
          {trend < 0 ? '▼' : '▲'} {Math.abs(trend).toFixed(3)}
          {m.perLap}
        </small>
      )}
    </span>
  )
}

interface DriverGapsMonitorProps {
  focusCarIdx: number | null
  frame: DirectorFrame | null
  onClear: () => void
  trendVisible: boolean
  onTrendVisible: (visible: boolean) => void
}

// Car ahead and behind the focus driver in its class. Neighbors follow overtakes.
export function DriverGapsMonitor({ focusCarIdx, frame, onClear, trendVisible, onTrendVisible }: DriverGapsMonitorProps) {
  if (focusCarIdx === null) {
    return (
<p className="hint">{m.gapsHint}</p>
    )
  }

  const gaps = frame?.driverGaps ?? null
  const car = (carIdx: number | undefined) => frame?.cars.find((entry) => entry.carIdx === carIdx)
  const aheadIdx = gaps?.ahead?.aheadCarIdx === focusCarIdx ? gaps?.ahead?.behindCarIdx : gaps?.ahead?.aheadCarIdx
  const behindIdx = gaps?.behind?.behindCarIdx === focusCarIdx ? gaps?.behind?.aheadCarIdx : gaps?.behind?.behindCarIdx

  return (
    <div className="director-monitor">
      <div className="director-monitor-row">
        {gaps?.ahead ? <CarLabel car={car(aheadIdx)} /> : <span className="director-car-label hint">{m.gapsLeader}</span>}
        {gaps?.ahead && <GapLabel battle={gaps.ahead} ahead />}
        <span className="director-gaps-focus">
          <CarLabel car={car(focusCarIdx)} />
        </span>
        {gaps?.behind && <GapLabel battle={gaps.behind} ahead={false} />}
        {gaps?.behind ? <CarLabel car={car(behindIdx)} /> : <span className="director-car-label hint">{m.gapsLast}</span>}
        <button type="button" className="overlay-in-line-button" title={m.gapsClear} onClick={onClear}>
          <X />
        </button>
      </div>
      <div className="director-monitor-details">
        <button
          type="button"
          className={`director-air-btn director-trend-btn ${trendVisible ? 'on-air' : ''}`}
          title={m.gapsTrendToggleHint}
          onClick={() => onTrendVisible(!trendVisible)}
        >
          {trendVisible ? m.trendShown : m.trendHidden}
        </button>
      </div>
    </div>
  )
}
