import { useRef } from 'react'
import type { DirectorBattle, DirectorCar, ImageChoice } from '../../../../shared/director'
import { formatGap } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { Animated } from '../Animated'
import { stagger } from '../anim'
import { CarImage, HelmetImage } from '../CarImages'

const m = messages.broadcast

interface CarCardProps {
  car: DirectorCar
  side: 'ahead' | 'behind' | 'focus'
  index: number
  images?: ImageChoice
  // Fixed car slot at the inner side, kept while the image loads.
  carSlot?: boolean
}

export function CarCard({ car, side, index, images, carSlot = false }: CarCardProps) {
  const logo = manufacturerLogoDataUri(car.manufacturerLogoKey)
  return (
    <div className={`bc-battle-car bc-battle-${side} bc-value-in ${carSlot ? 'with-car' : ''}`} style={stagger(index)}>
      <span className="bc-battle-color" style={{ background: car.classColorHex }} />
      <span className="bc-battle-pos">{car.classPosition || car.position || '–'}</span>
      {logo && <img className="bc-battle-logo" src={logo} alt="" />}
      {images && <HelmetImage car={car} show={images.helmet} className="bc-battle-helmet" />}
      <span className="bc-battle-code">{car.code}</span>
      {carSlot && (
        <span className="bc-battle-car-slot">
          <CarImage car={car} show />
        </span>
      )}
      {/* The focus car sits between two gaps, so it gets the class color on both sides. */}
      {side === 'focus' && <span className="bc-battle-color" style={{ background: car.classColorHex }} />}
    </div>
  )
}

function trendText(battle: DirectorBattle): string | null {
  const trend = battle.trendPerLapSec
  if (trend === null || Math.abs(trend) < 0.0005) return null
  const value = Math.abs(trend).toFixed(3)
  if (trend < 0 && battle.lapsToCatch !== null) return m.battleClosingCatch(value, Math.ceil(battle.lapsToCatch))
  return trend < 0 ? m.battleClosing(value) : m.battlePulling(value)
}

interface BattleGraphicProps {
  battle: DirectorBattle
  cars: DirectorCar[]
  showTrend: boolean
  images: ImageChoice
  carSlot: boolean
}

export function BattleGraphic({ battle, cars, showTrend, images, carSlot }: BattleGraphicProps) {
  // Keeps the last trend line during its exit animation.
  const lastTrend = useRef<{ text: string; closing: boolean } | null>(null)
  const ahead = cars.find((car) => car.carIdx === battle.aheadCarIdx)
  const behind = cars.find((car) => car.carIdx === battle.behindCarIdx)
  if (!ahead || !behind) return null

  const text = trendText(battle)
  if (text) lastTrend.current = { text, closing: (battle.trendPerLapSec ?? 0) < 0 }
  const trend = lastTrend.current
  return (
    <div className="bc-battle">
      <div className="bc-battle-title">{m.battleTitle}</div>
      <div className="bc-battle-row bc-stagger">
        {/* Keyed by car, so an overtake lets the cards slide in again. */}
        <CarCard key={ahead.carIdx} car={ahead} side="ahead" index={0} images={images} carSlot={carSlot} />
        <div className="bc-battle-gap" style={stagger(1)}>
          {formatGap(battle.gapSec, battle.lapsDown) || m.battleMeasuring}
        </div>
        <CarCard key={behind.carIdx} car={behind} side="behind" index={2} images={images} carSlot={carSlot} />
      </div>
      <Animated show={showTrend && text !== null}>
        {trend && (
          <div key={trend.text} className={`bc-battle-trend bc-value-in ${trend.closing ? 'closing' : 'pulling'}`}>
            {trend.text}
          </div>
        )}
      </Animated>
    </div>
  )
}
