import { Eye, RotateCcw, Video } from 'lucide-react'
import {
  DIRECTOR_EVENT_TYPES,
  DIRECTOR_SETTING_RANGES,
  EVENT_MODES,
  type DirectorEvent,
  type DirectorFrame,
  type DirectorSettings,
  type EventMode
} from '../../../shared/director'
import { canReplay, formatClock, formatLapTime, involvedCarsOf, passedCodes, simHasReplay, trackThird } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'
import { Dropdown } from '../../control/src/Dropdown'
import { NumberInput, ToggleSwitch } from '../../control/src/Elements'
import { Field } from './Panel'

const m = messages.director

// Tooltip with the whole text, only when the ellipsis cuts it.
function showFullTextIfCut(e: { currentTarget: HTMLElement }) {
  const el = e.currentTarget
  el.title = el.scrollWidth > el.clientWidth ? (el.textContent ?? '') : ''
}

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
        : m.eventPitOut(
            code,
            event.car?.classPosition ?? 0,
            event.pitLaneSec ?? null,
            event.stallSec ?? null,
            event.fastestStop === true,
            event.newTireCompound ?? null
          )
    case 'flag':
      return event.flag ? m.eventFlags[event.flag] : ''
    case 'winner':
      return m.eventWinner(code)
    case 'retire':
      return m.eventRetire(code)
    case 'driverChange':
      return m.eventDriverChange(code, event.fromDriverName ?? '?', event.car?.name ?? '?')
    case 'lapsToGo':
      return m.eventLapsToGo(event.lapsToGo ?? 0)
    case 'pace':
      return m.eventPace(event.pace ?? 'endOfLine', involvedCarsOf(event).map((car) => car.code))
    case 'bookmark':
      return m.eventBookmark(event.car?.code ?? null)
    case 'incident':
      return m.eventIncident(
        event.incident ?? 'slow',
        involvedCarsOf(event).map((car) => car.code),
        trackThird(event.lapDistPct ?? 0)
      )
  }
}

interface EventLogProps {
  log: DirectorEvent[]
  frame: DirectorFrame | null
  settings: DirectorSettings['events']
  replaySettings: DirectorSettings['replay']
  bannerOnAir: boolean
  multiclass: boolean
  // Event playing as replay right now.
  replayEventId: number | null
  highlightIds: number[]
  onShow: (id: number) => void
  onReplay: (id: number) => void
  onHighlight: (id: number, on: boolean) => void
  onCamera?: (carIdx: number) => void
  onChange: (patch: Partial<DirectorSettings['events']>) => void
  onReplayChange: (patch: Partial<DirectorSettings['replay']>) => void
}

export function EventLog(props: EventLogProps) {
  const { log, frame, settings, replaySettings, bannerOnAir, multiclass, replayEventId, highlightIds } = props
  const { onShow, onReplay, onHighlight, onCamera, onChange, onReplayChange } = props
  const range = (key: string) => DIRECTOR_SETTING_RANGES[key]
  const withReplay = frame !== null && simHasReplay(frame.sim)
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
          <Field label={m.eventsLapsToGoAt}>
            <NumberInput
              value={settings.lapsToGoAt}
              min={range('lapsToGoAt')?.min}
              max={range('lapsToGoAt')?.max}
              onChange={(lapsToGoAt) => onChange({ lapsToGoAt })}
            />
          </Field>
          <ToggleSwitch
            label={m.eventsLapsToGoEachLap}
            checked={settings.lapsToGoEachLap}
            onChange={(lapsToGoEachLap) => onChange({ lapsToGoEachLap })}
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

      {withReplay && (
        <details className="director-event-settings">
          <summary>{m.replaySettings}</summary>
          <div className="director-fields director-fields-two">
            <Field label={m.replayPreRollSec}>
              <NumberInput
                value={replaySettings.preRollSec}
                min={range('preRollSec')?.min}
                max={range('preRollSec')?.max}
                onChange={(preRollSec) => onReplayChange({ preRollSec })}
              />
            </Field>
            <Field label={m.replayDurationSec}>
              <NumberInput
                value={replaySettings.replayDurationSec}
                min={range('replayDurationSec')?.min}
                max={range('replayDurationSec')?.max}
                onChange={(replayDurationSec) => onReplayChange({ replayDurationSec })}
              />
            </Field>
            <ToggleSwitch
              label={m.replaySlowMotion}
              checked={replaySettings.replaySlowMotion}
              onChange={(replaySlowMotion) => onReplayChange({ replaySlowMotion })}
            />
            <ToggleSwitch
              label={m.replayLowerThird}
              checked={replaySettings.replayLowerThird}
              onChange={(replayLowerThird) => onReplayChange({ replayLowerThird })}
            />
          </div>
        </details>
      )}

      {log.length === 0 ? (
        <p className="hint">{m.eventsEmpty}</p>
      ) : (
        <ul className="director-event-list">
            {log.map((event) => (
              <li
                key={event.id}
                className={`director-event director-event-${event.type}${replayEventId === event.id ? ' director-event-replaying' : ''}`}
              >
                {withReplay && (
                  <input
                    type="checkbox"
                    className="director-event-highlight"
                    title={m.eventHighlight}
                    checked={highlightIds.includes(event.id)}
                    onChange={(e) => onHighlight(event.id, e.target.checked)}
                  />
                )}
                <span className="director-event-time">{formatClock(event.sessionTimeSec)}</span>
                <span className="director-event-type">
                  {event.type === 'bookmark' ? m.bookmarkType : m.eventTypes[event.type]}
                </span>
                {multiclass && event.car && (
                  <span className="director-class" style={{ borderLeftColor: event.car.classColorHex }}>
                    {event.car.className}
                  </span>
                )}
                <span className="director-event-text" onPointerEnter={showFullTextIfCut}>
                  {eventText(event)}
                </span>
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
                {withReplay && (
                  <button
                    type="button"
                    className="overlay-in-line-button"
                    title={canReplay(event, frame) ? m.eventReplay : m.eventReplayUnavailable}
                    disabled={!canReplay(event, frame)}
                    onClick={() => onReplay(event.id)}
                  >
                    <RotateCcw />
                  </button>
                )}
                <button
                  type="button"
                  className="overlay-in-line-button"
                  title={m.eventShow}
                  disabled={!bannerOnAir || event.type === 'bookmark'}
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
