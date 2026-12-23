import type { DirectorCar, DirectorRival } from '../../../../shared/director'
import { formatGap } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { stagger } from '../anim'

const m = messages.broadcast

// Change of the rival gap per lap from the favorite view: + = the rival drops back.
export function rivalTrend(rival: DirectorRival): number | null {
  const trend = rival.battle.trendPerLapSec
  if (trend === null || rival.gapSec === null) return null
  return rival.battle.behindCarIdx === rival.carIdx ? trend : -trend
}

function gapText(rival: DirectorRival): string {
  if (rival.battle.lapsDown > 0) {
    return formatGap(null, rival.battle.lapsDown, rival.battle.aheadCarIdx === rival.carIdx)
  }
  return rival.gapSec === null ? m.battleMeasuring : formatGap(rival.gapSec, 0)
}

function effText(rival: DirectorRival): string {
  return rival.effectiveGapSec === null ? '–' : formatGap(rival.effectiveGapSec, 0)
}

interface RowProps {
  car: DirectorCar
  index: number
  rival: DirectorRival | null
  showEff: boolean
}

function Row({ car, index, rival, showEff }: RowProps) {
  const trend = rival ? rivalTrend(rival) : null
  const hasTrend = trend !== null && Math.abs(trend) >= 0.0005
  return (
    <div className={`bc-rivals-row ${rival ? '' : 'favorite'}`} style={stagger(index)}>
      <span className="bc-battle-color" style={{ background: car.classColorHex }} />
      <span className="bc-rivals-pos">{car.classPosition || '–'}</span>
      <span className="bc-rivals-code">
        {car.code}
        <small>#{car.carNumber}</small>
      </span>
      <span className="bc-rivals-gap">{rival ? gapText(rival) : m.rivalsReference}</span>
      <span className={`bc-rivals-trend ${hasTrend && trend !== null ? (trend > 0 ? 'good' : 'bad') : ''}`}>
        {hasTrend && trend !== null ? `${trend > 0 ? '+' : '-'}${Math.abs(trend).toFixed(2)}` : ''}
      </span>
      {showEff && <span className="bc-rivals-eff">{rival ? effText(rival) : ''}</span>}
      <span className="bc-rivals-num">{car.stintLaps}</span>
      <span className="bc-rivals-num">{car.pitStops}</span>
    </div>
  )
}

interface RivalsGraphicProps {
  favorite: DirectorCar
  rivals: DirectorRival[]
  cars: DirectorCar[]
  effectiveGap: boolean
}

// The favorite and its rivals, gaps seen from the favorite (team-car-rivals.md, part C).
export function RivalsGraphic({ favorite, rivals, cars, effectiveGap }: RivalsGraphicProps) {
  const rows = rivals.flatMap((rival) => {
    const car = cars.find((entry) => entry.carIdx === rival.carIdx)
    return car ? [{ car, rival }] : []
  })
  // EFF only helps once a pit loss is known.
  const showEff = effectiveGap && rows.some(({ rival }) => rival.pitLossSec !== null)
  return (
    <div className="bc-rivals">
      <div className="bc-battle-title">{m.rivalsTitle}</div>
      <div className="bc-rivals-table">
        <div className="bc-rivals-row head">
          <span />
          <span />
          <span />
          <span className="bc-rivals-gap">{m.rivalsGap}</span>
          <span className="bc-rivals-trend">{m.rivalsTrend}</span>
          {showEff && <span className="bc-rivals-eff">{m.rivalsEff}</span>}
          <span className="bc-rivals-num">{m.compareStint}</span>
          <span className="bc-rivals-num">{m.colPits}</span>
        </div>
        <div className="bc-stagger">
          <Row car={favorite} index={0} rival={null} showEff={showEff} />
          {rows.map(({ car, rival }, index) => (
            <Row key={car.carIdx} car={car} index={index + 1} rival={rival} showEff={showEff} />
          ))}
        </div>
      </div>
    </div>
  )
}
