import type { CSSProperties } from 'react'
import type { DirectorCar, DirectorOnboard, ImageChoice, SpeedUnit } from '../../../../shared/director'
import { messages } from '../../../../shared/messages'
import { clamp01 } from '../../../../shared/utils'
import { CarImage, HelmetImage } from '../CarImages'

const m = messages.broadcast

const KPH_PER_MPH = 1.609344
// Last part of the rpm bar in red, like a shift light.
const RPM_RED_FROM = 0.9

function gearText(gear: number): string {
  if (gear < 0) return 'R'
  return gear === 0 ? 'N' : String(gear)
}

function Pedal({ value, className }: { value: number; className: string }) {
  return (
    <span className={`bc-onboard-pedal ${className}`}>
      <span style={{ transform: `scaleY(${clamp01(value)})` }} />
    </span>
  )
}

interface OnboardGraphicProps {
  data: DirectorOnboard
  car: DirectorCar
  unit: SpeedUnit
  images: ImageChoice
}

export function OnboardGraphic({ data, car, unit, images }: OnboardGraphicProps) {
  const speed = data.speedKph === null ? null : Math.round(unit === 'mph' ? data.speedKph / KPH_PER_MPH : data.speedKph)
  const rpmShare = data.rpmMax ? Math.min(1, data.rpm / data.rpmMax) : null
  return (
    <div className="bc-onboard" style={{ '--class-color': car.classColorHex } as CSSProperties}>
      <div className="bc-onboard-head">
        <span className="bc-battle-color" />
        <HelmetImage car={car} show={images.helmet} className="bc-onboard-helmet" />
        <span>{car.code}</span>
        {car.p2p && (
          <span className={`bc-onboard-p2p ${car.p2p.active ? 'active' : ''}`}>{m.onboardP2p(car.p2p.remainingSec)}</span>
        )}
      </div>
      <div className="bc-onboard-body">
        <span className="bc-onboard-gear">{gearText(data.gear)}</span>
        <div className="bc-onboard-main">
          {speed !== null && (
            <span className="bc-onboard-speed">
              {speed}
              <small>{unit === 'mph' ? m.onboardMph : m.onboardKph}</small>
            </span>
          )}
          {rpmShare !== null ? (
            <span className="bc-onboard-rpm">
              <span className={rpmShare >= RPM_RED_FROM ? 'red' : ''} style={{ transform: `scaleX(${rpmShare})` }} />
            </span>
          ) : (
            <span className="bc-onboard-rpm-text">{m.onboardRpm(Math.round(data.rpm))}</span>
          )}
        </div>
        <CarImage car={car} show={images.car} className="bc-onboard-car" />
        {data.throttlePct !== null && data.brakePct !== null && (
          <span className="bc-onboard-pedals">
            <Pedal value={data.throttlePct} className="throttle" />
            <Pedal value={data.brakePct} className="brake" />
          </span>
        )}
      </div>
    </div>
  )
}
