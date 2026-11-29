import type { DirectorEvent } from '../../../../shared/director'
import { formatLapTime, passedCodes } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { stagger } from '../anim'

const m = messages.broadcast

// From this many passed cars the banner shows only the count, the codes would not fit.
const PASSED_COUNT_FROM = 4

interface BannerContent {
  title: string
  // Text below the driver name, e.g. the passed car.
  detail: string | null
  value: string
  sub: string | null
  valueClass?: string
}

function content(event: DirectorEvent): BannerContent | null {
  const other = event.otherCar?.code ?? ''
  switch (event.type) {
    case 'fastestLap':
      return {
        title: m.bannerTitles.fastestLap,
        detail: null,
        value: formatLapTime(event.lapTime ?? 0),
        sub: event.improvementSec ? `-${event.improvementSec.toFixed(3)}` : m.bannerFirstTime,
        valueClass: 'bc-banner-purple'
      }
    case 'overtake': {
      const passed = passedCodes(event)
      return {
        title: m.bannerTitles.overtake,
        detail: passed.length >= PASSED_COUNT_FROM ? m.bannerPassesCount(passed.length) : m.bannerPasses(passed),
        value: `▲ P${event.toPosition}`,
        sub: passed.length > 1 ? `+${passed.length}` : null,
        valueClass: 'bc-banner-green'
      }
    }
    case 'leader':
      return { title: m.bannerTitles.leader, detail: m.bannerFrom(other), value: 'P1', sub: null }
    case 'pit':
      return event.pit === 'in'
        ? { title: m.bannerTitles.pitIn, detail: null, value: m.bannerInPit, sub: null }
        : {
            title: m.bannerTitles.pitOut,
            detail: null,
            value: event.pitLaneSec != null ? `${event.pitLaneSec.toFixed(1)}s` : `P${event.car?.classPosition ?? ''}`,
            sub: event.pitLaneSec != null ? m.bannerPitLane : null
          }
    case 'winner':
      return { title: m.bannerTitles.winner, detail: event.car?.className ?? null, value: 'P1', sub: null }
    case 'retire':
      return { title: m.bannerTitles.retire, detail: null, value: m.bannerOut, sub: null, valueClass: 'bc-banner-red' }
    case 'flag':
      return null
  }
}

export function BannerGraphic({ event }: { event: DirectorEvent }) {
  if (event.type === 'flag' && event.flag) {
    return (
      <div className="bc-banner">
        <div className={`bc-banner-flag bc-tower-flag-${event.flag}`}>{m.towerFlags[event.flag]}</div>
      </div>
    )
  }
  const text = content(event)
  const car = event.car
  if (!text || !car) return null
  const logo = manufacturerLogoDataUri(car.manufacturerLogoKey)
  return (
    <div className="bc-banner">
      <div className="bc-battle-title">{text.title}</div>
      <div className="bc-banner-row bc-stagger">
        <div className="bc-banner-car" style={stagger(0)}>
          <span className="bc-battle-color" style={{ background: car.classColorHex }} />
          <span className="bc-battle-pos">{car.classPosition || '–'}</span>
          {logo && <img className="bc-battle-logo" src={logo} alt="" />}
          <span className="bc-banner-names">
            <span className="bc-banner-code">{car.code}</span>
            <span className="bc-banner-name">{car.name}</span>
          </span>
          {text.detail && <span className="bc-banner-detail">{text.detail}</span>}
        </div>
        <div className="bc-banner-value" style={stagger(1)}>
          <span className={text.valueClass}>{text.value}</span>
          {text.sub && <small>{text.sub}</small>}
        </div>
      </div>
    </div>
  )
}
