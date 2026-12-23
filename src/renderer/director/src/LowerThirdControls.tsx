import { X } from 'lucide-react'
import { DIRECTOR_SETTING_RANGES, type DirectorFrame, type DirectorSettings } from '../../../shared/director'
import { messages } from '../../../shared/messages'
import { NumberInput, ToggleSwitch } from '../../control/src/Elements'
import { CarLabel } from './CarLabel'
import { Field } from './Panel'

const m = messages.director

interface LowerThirdControlsProps {
  settings: DirectorSettings['lowerThird']
  frame: DirectorFrame | null
  carIdx: number | null
  onClear: () => void
  onChange: (patch: Partial<DirectorSettings['lowerThird']>) => void
}

export function LowerThirdControls({ settings, frame, carIdx, onClear, onChange }: LowerThirdControlsProps) {
  const range = DIRECTOR_SETTING_RANGES.showSec
  const changeRange = DIRECTOR_SETTING_RANGES.driverChangeSec
  const car = frame?.cars.find((entry) => entry.carIdx === carIdx)
  return (
    <div className="director-fields">
      <ToggleSwitch
        label={m.lowerThirdFollow}
        checked={settings.followCamera}
        onChange={(followCamera) => onChange({ followCamera })}
      />
      {settings.followCamera ? (
        <Field label={m.lowerThirdShowSec}>
          <NumberInput value={settings.showSec} min={range?.min} max={range?.max} onChange={(showSec) => onChange({ showSec })} />
        </Field>
      ) : car ? (
        <div className="director-monitor-row">
          <CarLabel car={car} />
          <button type="button" className="overlay-in-line-button" title={m.lowerThirdClear} onClick={onClear}>
            <X />
          </button>
        </div>
      ) : (
        <span className="hint">{m.lowerThirdHint}</span>
      )}
      <ToggleSwitch
        label={m.lowerThirdDriverChange}
        checked={settings.showDriverChange}
        onChange={(showDriverChange) => onChange({ showDriverChange })}
      />
      {settings.showDriverChange && (
        <Field label={m.lowerThirdDriverChangeSec}>
          <NumberInput
            value={settings.driverChangeSec}
            min={changeRange?.min}
            max={changeRange?.max}
            onChange={(driverChangeSec) => onChange({ driverChangeSec })}
          />
        </Field>
      )}
    </div>
  )
}
