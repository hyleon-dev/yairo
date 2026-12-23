import { ArrowUp } from 'lucide-react'
import type { DirectorEvent } from '../../../../shared/director'
import { formatLapTime, involvedCarsOf, passedCodes, shortCompoundName, trackThird } from '../../../../shared/directorFormat'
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
  gained?: boolean
}

function pitOutDetail(event: DirectorEvent): string | null {
  const parts = [
    event.stallSec != null ? m.bannerStop(event.stallSec) : null,
    event.newTireCompound ? m.bannerTires(shortCompoundName(event.newTireCompound)) : null
  ].filter(Boolean)
  return parts.length > 0 ? parts.join(' · ') : null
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
        value: `P${event.toPosition}`,
        gained: true,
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
            title: event.fastestStop ? m.bannerTitles.fastestStop : m.bannerTitles.pitOut,
            detail: pitOutDetail(event),
            value: event.pitLaneSec != null ? `${event.pitLaneSec.toFixed(1)}s` : `P${event.car?.classPosition ?? ''}`,
            sub: event.pitLaneSec != null ? m.bannerPitLane : null,
            valueClass: event.fastestStop ? 'bc-banner-green' : undefined
          }
    case 'winner':
      return { title: m.bannerTitles.winner, detail: event.car?.className ?? null, value: 'P1', sub: null }
    case 'retire':
      return { title: m.bannerTitles.retire, detail: null, value: m.bannerOut, sub: null, valueClass: 'bc-banner-red' }
    case 'driverChange':
      return {
        title: m.bannerTitles.driverChange,
        detail: m.bannerDriverChange(event.fromDriverName ?? '', event.car?.name ?? ''),
        value: `P${event.car?.classPosition ?? ''}`,
        sub: null
      }
    case 'incident': {
      const others = involvedCarsOf(event).slice(1).map((car) => car.code)
      return {
        title: others.length > 0 ? m.bannerTitles.incident : m.bannerTitles[event.incident ?? 'slow'],
        detail: others.length > 0 ? m.bannerWith(others) : null,
        value: m.bannerSector(trackThird(event.lapDistPct ?? 0)),
        sub: null,
        valueClass: 'bc-banner-yellow'
      }
    }
    case 'pace': {
      const mark = event.pace ?? 'endOfLine'
      const others = involvedCarsOf(event).slice(1).map((car) => car.code)
      return {
        title: m.paceTitles[mark],
        detail: others.length > 0 ? m.bannerAlso(others) : null,
        value: m.paceValues[mark],
        sub: null,
        valueClass: 'bc-banner-yellow'
      }
    }
    case 'flag':
    case 'lapsToGo':
    case 'bookmark':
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
  if (event.type === 'lapsToGo') {
    return (
      <div className="bc-banner">
        <div className="bc-banner-flag bc-banner-laps">{m.rcLapsToGo(event.lapsToGo ?? 0)}</div>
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
          <span className={`bc-banner-main ${text.valueClass ?? ''}`}>
            {text.gained && <ArrowUp className="bc-banner-icon" strokeWidth={2.5} />}
            {text.value}
          </span>
          {text.sub && <small>{text.sub}</small>}
        </div>
      </div>
    </div>
  )
}
