import {
  DIRECTOR_SETTING_RANGES,
  SUN_CORRECTION_RANGE,
  type DirectorFrame,
  type DirectorSettings,
  type SunCorrectionConfig
} from '../../../shared/director'
import { messages } from '../../../shared/messages'
import { NumberInput, ToggleSwitch } from '../../control/src/Elements'
import { timeOfDay } from '../../broadcast/src/sessionFormat'
import { Field } from './Panel'

const m = messages.director

interface ClockControlsProps {
  frame: DirectorFrame | null
  settings: DirectorSettings['clock']
  sunCorrection: SunCorrectionConfig
  onChange: (patch: Partial<DirectorSettings['clock']>) => void
  onSunCorrection: (trackId: number, hours: number) => void
}

function utcText(hours: number): string {
  return `UTC${hours >= 0 ? '+' : '-'}${Math.abs(hours)}`
}

export function ClockControls({ frame, settings, sunCorrection, onChange, onSunCorrection }: ClockControlsProps) {
  const session = frame?.session
  const sun = session?.sun ?? null
  const trackId = session?.trackId ?? -1
  const correction = sunCorrection[String(trackId)] ?? 0
  return (
    <div className="director-fields">
      <ToggleSwitch label={m.clockRace} checked={settings.clockRace} onChange={(clockRace) => onChange({ clockRace })} />
      <ToggleSwitch
        label={m.clockTimeOfDay}
        checked={settings.clockTimeOfDay}
        onChange={(clockTimeOfDay) => onChange({ clockTimeOfDay })}
      />
      <ToggleSwitch
        label={m.clockSunTimes}
        checked={settings.clockSunTimes}
        onChange={(clockSunTimes) => onChange({ clockSunTimes })}
      />
      <Field label={m.clockHoursFrom}>
        <NumberInput
          value={settings.clockHoursFrom}
          min={DIRECTOR_SETTING_RANGES.clockHoursFrom?.min}
          max={DIRECTOR_SETTING_RANGES.clockHoursFrom?.max}
          onChange={(clockHoursFrom) => onChange({ clockHoursFrom })}
        />
      </Field>
      {session?.timeOfDaySec != null && <span className="hint">{m.clockNow(timeOfDay(session.timeOfDaySec))}</span>}
      {sun && trackId >= 0 ? (
        <>
          <Field label={m.clockCorrection}>
            <NumberInput
              value={correction}
              step={0.5}
              min={SUN_CORRECTION_RANGE.min}
              max={SUN_CORRECTION_RANGE.max}
              onChange={(hours) => onSunCorrection(trackId, hours)}
            />
          </Field>
          <span className="hint">
            {m.clockSunInfo(
              utcText(sun.utcOffsetHours),
              sun.sunriseSec !== null ? timeOfDay(sun.sunriseSec) : '–',
              sun.sunsetSec !== null ? timeOfDay(sun.sunsetSec) : '–'
            )}
          </span>
        </>
      ) : (
        <span className="hint">{m.clockNoSun}</span>
      )}
    </div>
  )
}
