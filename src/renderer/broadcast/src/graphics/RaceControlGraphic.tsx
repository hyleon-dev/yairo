import { useLayoutEffect, useRef } from 'react'
import type { DirectorEvent } from '../../../../shared/director'
import { formatClock, formatLapTime, involvedCarsOf, passedCodes, shortCompoundName, trackThird } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'

const m = messages.broadcast

const MAX_ENTRIES = 6

function eventText(event: DirectorEvent): string {
  const code = event.car?.code ?? ''
  switch (event.type) {
    case 'fastestLap':
      return m.rcFastestLap(code, formatLapTime(event.lapTime ?? 0))
    case 'overtake':
      return m.rcOvertake(code, passedCodes(event), event.toPosition ?? 0)
    case 'leader':
      return m.rcLeader(code, event.car?.className ?? '')
    case 'pit':
      return event.pit === 'in'
        ? m.rcPitIn(code)
        : m.rcPitOut(
            code,
            event.pitLaneSec ?? null,
            event.stallSec ?? null,
            event.fastestStop === true,
            event.newTireCompound ? shortCompoundName(event.newTireCompound) : null
          )
    case 'winner':
      return m.rcWinner(code, event.car?.className ?? '')
    case 'retire':
      return m.rcRetire(code)
    case 'driverChange':
      return m.rcDriverChange(code, event.fromDriverName ?? '', event.car?.name ?? '')
    case 'lapsToGo':
      return m.rcLapsToGo(event.lapsToGo ?? 0)
    case 'pace':
      return m.rcPace(m.paceTitles[event.pace ?? 'endOfLine'], involvedCarsOf(event).map((car) => car.code))
    case 'flag':
      return event.flag ? m.towerFlags[event.flag] : ''
    case 'bookmark':
      return ''
    case 'incident':
      return m.rcIncident(event.incident ?? 'slow', involvedCarsOf(event).map((car) => car.code), trackThird(event.lapDistPct ?? 0))
  }
}

// Last detected events, newest on top. Shows all logged events, not only the shown banners.
export function RaceControlGraphic({ events }: { events: DirectorEvent[] }) {
  const listRef = useRef<HTMLDivElement>(null)

  // Entries wrap, e.g. an overtake of many cars. Older entries that don't fit completely are hidden.
  useLayoutEffect(() => {
    const list = listRef.current
    if (!list) return
    let full = false
    for (const entry of Array.from(list.children) as HTMLElement[]) {
      full ||= entry.offsetTop - list.offsetTop + entry.offsetHeight > list.clientHeight
      entry.style.visibility = full ? 'hidden' : ''
    }
  }, [events])

  return (
    <div className="bc-rc">
      <div className="bc-battle-title">{m.rcTitle}</div>
      <div ref={listRef} className="bc-rc-list">
        {events.filter((event) => event.type !== 'bookmark').slice(0, MAX_ENTRIES).map((event) => (
          // Keyed by id, so only new entries slide in.
          <div key={event.id} className={`bc-rc-entry bc-value-in bc-rc-${event.type}`}>
            <span className="bc-rc-time">{formatClock(event.sessionTimeSec)}</span>
            <span className="bc-rc-tag" style={{ background: event.car?.classColorHex }} />
            <span className="bc-rc-text">{eventText(event)}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
