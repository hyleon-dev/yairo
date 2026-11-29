import { useRef } from 'react'
import type { DirectorBattle, DirectorCar, DirectorDriverGaps } from '../../../../shared/director'
import { formatGap } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { CarCard } from './BattleGraphic'
import { Animated } from '../Animated'
import { stagger } from '../anim'

const m = messages.broadcast

interface GapBoxProps {
  battle: DirectorBattle
  index: number
  // Gap to the car in front of the focus driver, shown with a minus.
  ahead: boolean
  showTrend: boolean
}

function GapBox({ battle, index, ahead, showTrend }: GapBoxProps) {
  // Keeps the last trend during its exit animation.
  const lastTrend = useRef<number | null>(null)
  const trend = battle.trendPerLapSec
  const hasTrend = trend !== null && Math.abs(trend) >= 0.0005
  if (hasTrend) lastTrend.current = trend
  const shown = lastTrend.current
  return (
    <div className="bc-gaps-gap" style={stagger(index)}>
      <span className="bc-gaps-value">{formatGap(battle.gapSec, battle.lapsDown, ahead) || m.battleMeasuring}</span>
      <Animated show={showTrend && hasTrend}>
        {shown !== null && (
          // + = gap grows, - = gap shrinks. No color: either can be good, depending on the side.
          <span key={shown.toFixed(3)} className="bc-gaps-trend bc-value-in">
            {shown < 0 ? '-' : '+'}
            {Math.abs(shown).toFixed(3)}
            {m.perLap}
          </span>
        )}
      </Animated>
    </div>
  )
}

function otherCar(battle: DirectorBattle, focusCarIdx: number): number {
  return battle.aheadCarIdx === focusCarIdx ? battle.behindCarIdx : battle.aheadCarIdx
}

// Focus driver in the middle, the car ahead left, the car behind right.
interface DriverGapsGraphicProps {
  gaps: DirectorDriverGaps
  cars: DirectorCar[]
  showTrend: boolean
}

export function DriverGapsGraphic({ gaps, cars, showTrend }: DriverGapsGraphicProps) {
  const find = (carIdx: number) => cars.find((car) => car.carIdx === carIdx)
  const focus = find(gaps.carIdx)
  if (!focus) return null
  const ahead = gaps.ahead ? find(otherCar(gaps.ahead, gaps.carIdx)) : undefined
  const behind = gaps.behind ? find(otherCar(gaps.behind, gaps.carIdx)) : undefined

  return (
    <div className="bc-battle">
      <div className="bc-battle-title">{m.gapsTitle}</div>
      <div className="bc-battle-row bc-stagger">
        {/* Keyed by car, so a new neighbor after an overtake slides in. */}
        {ahead && gaps.ahead && <CarCard key={`a${ahead.carIdx}`} car={ahead} side="ahead" index={0} />}
        {ahead && gaps.ahead && <GapBox battle={gaps.ahead} index={1} ahead showTrend={showTrend} />}
        <CarCard key={`f${focus.carIdx}`} car={focus} side="focus" index={2} />
        {behind && gaps.behind && <GapBox battle={gaps.behind} index={3} ahead={false} showTrend={showTrend} />}
        {behind && gaps.behind && <CarCard key={`b${behind.carIdx}`} car={behind} side="behind" index={4} />}
      </div>
    </div>
  )
}
