import { useEffect, useId, useRef, useState } from 'react'
import { Ruler } from 'lucide-react'
import { SOURCE_SCALE_RANGE } from '../../../shared/director'
import { messages } from '../../../shared/messages'

const m = messages.director

const QUICK_PERCENTS = [50, 75, 100, 150, 200]
// Dragging the slider would otherwise write the preset file on every step.
const SAVE_DELAY_MS = 300

export function scaledSize(width: number, height: number, percent: number): string {
  return `${Math.round((width * percent) / 100)} × ${Math.round((height * percent) / 100)}`
}

interface SizeCalculatorProps {
  name: string
  width: number
  height: number
  // Saved in the preset. Only changes the size shown, not the graphic.
  percent: number
  onPercent: (percent: number) => void
}

export function SizeCalculator(props: SizeCalculatorProps) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" className="overlay-in-line-button" title={m.sizeCalcOpen} onClick={() => setOpen(true)}>
        <Ruler />
      </button>
      {open && <SizeCalculatorModal {...props} onClose={() => setOpen(false)} />}
    </>
  )
}

function SizeCalculatorModal({ name, width, height, percent, onPercent, onClose }: SizeCalculatorProps & { onClose: () => void }) {
  const titleId = useId()
  const [value, setValue] = useState(percent)
  const saveTimer = useRef<ReturnType<typeof setTimeout>>()
  const latest = useRef({ value, percent, onPercent })
  latest.current = { value, percent, onPercent }

  const change = (next: number) => {
    setValue(next)
    clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => onPercent(next), SAVE_DELAY_MS)
  }

  // Saves a pending value when the modal closes.
  useEffect(
    () => () => {
      clearTimeout(saveTimer.current)
      const { value: last, percent: saved, onPercent: save } = latest.current
      if (last !== saved) save(last)
    },
    []
  )

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal dialog-modal director-size-calc"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <h3 id={titleId}>{m.sizeCalcTitle(name)}</h3>
        <div className="director-size-calc-result">
          {scaledSize(width, height, value)}
          <small>{value} %</small>
        </div>
        <input
          type="range"
          aria-label={m.sizeCalcScale}
          min={SOURCE_SCALE_RANGE.min}
          max={SOURCE_SCALE_RANGE.max}
          step={SOURCE_SCALE_RANGE.step}
          value={value}
          autoFocus
          onChange={(event) => change(Number(event.target.value))}
        />
        <div className="director-size-calc-quick">
          {QUICK_PERCENTS.map((quick) => (
            <button
              key={quick}
              type="button"
              className={`director-small-btn ${quick === value ? 'selected' : ''}`}
              onClick={() => change(quick)}
            >
              {quick} %
            </button>
          ))}
        </div>
        <p className="dialog-modal-hint">{m.sizeCalcHint}</p>
        <div className="dialog-modal-actions">
          <button type="button" onClick={onClose}>
            {m.sizeCalcClose}
          </button>
        </div>
      </div>
    </div>
  )
}
