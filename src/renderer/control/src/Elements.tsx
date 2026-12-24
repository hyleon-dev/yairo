import { useContext, useEffect, useRef, type RefObject } from 'react'
import { Check, Info } from 'lucide-react'
import type { Hint } from '../../../shared/messages'
import type { NumberRange } from '../../../shared/types'
import { SimulatorContext } from './simulatorContext'

function useWheelStep(
    ref: RefObject<HTMLInputElement>,
    value: number,
    step: number,
    min: number | undefined,
    max: number | undefined,
    onChange: (value: number) => void
) {
  useEffect(() => {
    const el = ref.current
    if (!el) return

    const handleWheel = (e: WheelEvent) => {
      if (document.activeElement !== el) return
      e.preventDefault()
      const next = value + (e.deltaY < 0 ? step : -step)
      onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, next)))
    }

    el.addEventListener('wheel', handleWheel, {passive: false})
    return () => el.removeEventListener('wheel', handleWheel)
  }, [ref, value, step, min, max, onChange])
}

// For a whole feature (overlay on/off). Content options use Checkbox.
export function ToggleSwitch(
    {checked, onChange, label, hideLabel = false, disabled}:
    { checked: boolean, onChange: (checked: boolean) => void, label: string, hideLabel?: boolean, disabled?: boolean }
) {
  return (
      <label className="checkbox-slide">
        <input
            type="checkbox"
            role="switch"
            checked={checked}
            disabled={disabled}
            aria-label={hideLabel ? label : undefined}
            onChange={(e) => onChange(e.target.checked)}
        />
        <span className="checkbox-slide__box"></span>
        {!hideLabel && <span className="checkbox-slide__label">{label}</span>}
      </label>
  );
}

export function Checkbox(
    {checked, onChange, label, disabled}:
    { checked: boolean, onChange: (checked: boolean) => void, label: string, disabled?: boolean }
) {
  return (
      <label className={`ui-check${disabled ? ' disabled' : ''}`}>
        <input type="checkbox" checked={checked} disabled={disabled} onChange={(e) => onChange(e.target.checked)}/>
        <span className="ui-check__box"><Check/></span>
        <span className="ui-check__label">{label}</span>
      </label>
  )
}

// Info button with every hint that applies to the active sim. Renders nothing if none apply.
export function SimHints({hints}: { hints: readonly Hint[] | undefined }) {
  const simulator = useContext(SimulatorContext)
  const texts = (hints ?? [])
      .filter((hint) => !hint.simulators || hint.simulators.includes(simulator))
      .map((hint) => hint.text)
  if (texts.length === 0) return null
  return <InfoHint text={texts.join('\n\n')}/>
}

export function InfoHint({text}: { text: string }) {
  return (
      <span className="info-hint">
        <button type="button" className="info-hint-btn" aria-label="Info">
          <Info />
        </button>
        <textarea className="info-hint-popup" readOnly value={text}/>
      </span>
  )
}

// range: shorthand for min and max.
export function NumberInput(
    {value, range, min = range?.min, max = range?.max, step = 1, digits = 0, ariaLabel, onChange}:
    // digits = minimum digit count, filled with leading zeros.
    { value: number, range?: NumberRange, min?: number, max?: number, step?: number, digits?: number, ariaLabel?: string, onChange: (value: number) => void }
) {
  const ref = useRef<HTMLInputElement>(null)
  useWheelStep(ref, value, step, min, max, onChange)

  return (
      <span className="input-wrap">
      <input
          ref={ref}
          type="number"
          aria-label={ariaLabel}
          min={min}
          max={max}
          step={step}
          value={digits ? String(value).padStart(digits, '0') : value}
          onChange={(e) => onChange(Number(e.target.value))}
      />
      </span>
  )
}

export function SuffixNumberInput(
    {value, suffix, range, min = range?.min, max = range?.max, step = 1, ariaLabel, onChange}:
    { value: number, suffix: string, range?: NumberRange, min?: number, max?: number, step?: number, ariaLabel?: string, onChange: (value: number) => void }
) {
  const ref = useRef<HTMLInputElement>(null)
  useWheelStep(ref, value, step, min, max, onChange)

  return (
      <span className="input-suffix-wrap">
      <input
          ref={ref}
          type="number"
          aria-label={ariaLabel}
          min={min}
          max={max}
          step={step}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
      />
      <span className="input-suffix">{suffix}</span>
    </span>
  )
}
