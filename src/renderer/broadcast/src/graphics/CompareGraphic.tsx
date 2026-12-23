import type { DirectorCar, ImageChoice } from '../../../../shared/director'
import { formatLapTime } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { stagger } from '../anim'
import { CarImage, HelmetImage } from '../CarImages'

const m = messages.broadcast

// lower: a lower value is better. null = no comparison.
interface Stat {
  label: string
  values: [string, string]
  raw: [number, number]
  lower: boolean | null
}

function better(stat: Stat, side: 0 | 1): boolean {
  if (stat.lower === null) return false
  const [a, b] = stat.raw
  if (!(a > 0) || !(b > 0) || a === b) return false
  const mine = side === 0 ? a : b
  const other = side === 0 ? b : a
  return stat.lower ? mine < other : mine > other
}

function Head({ car, side, images }: { car: DirectorCar; side: 'left' | 'right'; images: ImageChoice }) {
  const logo = manufacturerLogoDataUri(car.manufacturerLogoKey)
  return (
    <div className={`bc-compare-head ${side}`}>
      <span className="bc-battle-color" style={{ background: car.classColorHex }} />
      <span className="bc-battle-pos">{car.classPosition || '–'}</span>
      {logo && <img className="bc-battle-logo" src={logo} alt="" />}
      <HelmetImage car={car} show={images.helmet} className="bc-compare-helmet" />
      <span className="bc-compare-names">
        <span className="bc-banner-code">{car.code}</span>
        <span className="bc-banner-name">{car.name}</span>
      </span>
      <CarImage car={car} show={images.car} className="bc-compare-car" />
    </div>
  )
}

function lapStat(label: string, a: number, b: number): Stat {
  return { label, values: [formatLapTime(a), formatLapTime(b)], raw: [a, b], lower: true }
}

export function CompareGraphic({ cars, images }: { cars: [DirectorCar, DirectorCar]; images: ImageChoice }) {
  const [a, b] = cars
  const stats: Stat[] = [
    lapStat(m.compareBest, a.bestLapTime, b.bestLapTime),
    lapStat(m.compareLast, a.lastLapTime, b.lastLapTime),
    lapStat(m.compareAvg, a.avgLapTime, b.avgLapTime),
    {
      label: m.compareStint,
      values: [m.compareLaps(a.stintLaps), m.compareLaps(b.stintLaps)],
      raw: [a.stintLaps, b.stintLaps],
      lower: null
    },
    {
      label: m.compareStops,
      values: [String(a.pitStops), String(b.pitStops)],
      raw: [a.pitStops, b.pitStops],
      lower: null
    }
  ]
  return (
    <div className="bc-compare">
      <div className="bc-battle-title">{m.compareTitle}</div>
      <div className="bc-compare-heads">
        {/* Keyed by car, so a new pair slides in. */}
        <div key={`a${a.carIdx}`} className="bc-value-in">
          <Head car={a} side="left" images={images} />
        </div>
        <div key={`b${b.carIdx}`} className="bc-value-in">
          <Head car={b} side="right" images={images} />
        </div>
      </div>
      <div className="bc-compare-stats bc-stagger">
        {stats.map((stat, index) => (
          <div key={stat.label} className="bc-compare-row" style={stagger(index)}>
            <span className={`bc-compare-value left ${better(stat, 0) ? 'better' : ''}`}>{stat.values[0] || '–'}</span>
            <span className="bc-compare-label">{stat.label}</span>
            <span className={`bc-compare-value right ${better(stat, 1) ? 'better' : ''}`}>{stat.values[1] || '–'}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
