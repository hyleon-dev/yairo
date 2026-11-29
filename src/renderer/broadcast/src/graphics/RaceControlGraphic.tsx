import { useLayoutEffect, useRef } from 'react'
import type { DirectorEvent } from '../../../../shared/director'
import { formatClock, formatLapTime, passedCodes } from '../../../../shared/directorFormat'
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
      return event.pit === 'in' ? m.rcPitIn(code) : m.rcPitOut(code, event.pitLaneSec ?? null)
    case 'winner':
      return m.rcWinner(code, event.car?.className ?? '')
    case 'retire':
      return m.rcRetire(code)
    case 'flag':
      return event.flag ? m.towerFlags[event.flag] : ''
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
        {events.slice(0, MAX_ENTRIES).map((event) => (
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
