import { Eye, Video } from 'lucide-react'
import {
  DIRECTOR_EVENT_TYPES,
  DIRECTOR_SETTING_RANGES,
  EVENT_MODES,
  type DirectorEvent,
  type DirectorSettings,
  type EventMode
} from '../../../shared/director'
import { formatClock, formatLapTime, passedCodes } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'
import { Dropdown } from '../../control/src/Dropdown'
import { NumberInput, ToggleSwitch } from '../../control/src/Elements'
import { Field } from './Panel'

const m = messages.director

export function eventText(event: DirectorEvent): string {
  const code = event.car?.code ?? '???'
  const other = event.otherCar?.code ?? '???'
  switch (event.type) {
    case 'fastestLap': {
      const gain = event.improvementSec ? `-${event.improvementSec.toFixed(3)}` : null
      return m.eventFastestLap(code, formatLapTime(event.lapTime ?? 0), gain)
    }
    case 'overtake':
      return m.eventOvertake(code, passedCodes(event), event.toPosition ?? 0)
    case 'leader':
      return m.eventLeader(code, other)
    case 'pit':
      return event.pit === 'in'
        ? m.eventPitIn(code)
        : m.eventPitOut(code, event.car?.classPosition ?? 0, event.pitLaneSec != null ? event.pitLaneSec.toFixed(1) : null)
    case 'flag':
      return event.flag ? m.eventFlags[event.flag] : ''
    case 'winner':
      return m.eventWinner(code)
    case 'retire':
      return m.eventRetire(code)
  }
}

interface EventLogProps {
  log: DirectorEvent[]
  settings: DirectorSettings['events']
  bannerOnAir: boolean
  multiclass: boolean
  onShow: (id: number) => void
  onCamera?: (carIdx: number) => void
  onChange: (patch: Partial<DirectorSettings['events']>) => void
}

export function EventLog({ log, settings, bannerOnAir, multiclass, onShow, onCamera, onChange }: EventLogProps) {
  const range = (key: string) => DIRECTOR_SETTING_RANGES[key]
  return (
    <div className="director-events">
      <details className="director-event-settings">
        <summary>{m.eventSettings}</summary>
        <div className="director-fields director-fields-two">
          {DIRECTOR_EVENT_TYPES.map((type) => (
            <Field key={type} label={m.eventTypes[type]}>
              <Dropdown
                ariaLabel={m.eventTypes[type]}
                value={settings[type]}
                options={EVENT_MODES.map((mode) => ({ value: mode, label: m.eventModes[mode] }))}
                onChange={(mode) => onChange({ [type]: mode as EventMode })}
              />
            </Field>
          ))}
          <Field label={m.eventsOvertakeTopN}>
            <NumberInput
              value={settings.overtakeTopN}
              min={range('overtakeTopN')?.min}
              max={range('overtakeTopN')?.max}
              onChange={(overtakeTopN) => onChange({ overtakeTopN })}
            />
          </Field>
          <Field label={m.eventsOvertakeCooldownSec}>
            <NumberInput
              value={settings.overtakeCooldownSec}
              min={range('overtakeCooldownSec')?.min}
              max={range('overtakeCooldownSec')?.max}
              onChange={(overtakeCooldownSec) => onChange({ overtakeCooldownSec })}
            />
          </Field>
          <ToggleSwitch
            label={m.eventsOvertakeCameraOnly}
            checked={settings.overtakeCameraOnly}
            onChange={(overtakeCameraOnly) => onChange({ overtakeCameraOnly })}
          />
          <Field label={m.eventsBannerSec}>
            <NumberInput
              value={settings.bannerSec}
              min={range('bannerSec')?.min}
              max={range('bannerSec')?.max}
              onChange={(bannerSec) => onChange({ bannerSec })}
            />
          </Field>
        </div>
      </details>

      {log.length === 0 ? (
        <p className="hint">{m.eventsEmpty}</p>
      ) : (
        <ul className="director-event-list">
            {log.map((event) => (
              <li key={event.id} className={`director-event director-event-${event.type}`}>
                <span className="director-event-time">{formatClock(event.sessionTimeSec)}</span>
                <span className="director-event-type">{m.eventTypes[event.type]}</span>
                {multiclass && event.car && (
                  <span className="director-class" style={{ borderLeftColor: event.car.classColorHex }}>
                    {event.car.className}
                  </span>
                )}
                <span className="director-event-text">{eventText(event)}</span>
                {onCamera && event.car && (
                  <button
                    type="button"
                    className="overlay-in-line-button"
                    title={m.cameraToCar}
                    onClick={() => onCamera(event.car!.carIdx)}
                  >
                    <Video />
                  </button>
                )}
                <button
                  type="button"
                  className="overlay-in-line-button"
                  title={m.eventShow}
                  disabled={!bannerOnAir}
                  onClick={() => onShow(event.id)}
                >
                  <Eye />
                </button>
              </li>
            ))}
        </ul>
      )}
    </div>
  )
}
