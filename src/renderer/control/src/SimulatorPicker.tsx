import { useRef, type KeyboardEvent } from 'react'
import { SIMULATOR_IDS, type SimulatorId } from '../../../shared/types'
import { messages } from '../../../shared/messages'

const m = messages.control

interface Props {
  value: SimulatorId
  disabled?: boolean
  onChange: (simulator: SimulatorId) => void
}

// Segmented control with radio group semantics. Arrow keys move the selection.
export function SimulatorPicker({ value, disabled, onChange }: Props) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])

  const handleKeyDown = (event: KeyboardEvent, index: number) => {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1
      : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1
      : 0
    if (step === 0) return
    event.preventDefault()
    const next = (index + step + SIMULATOR_IDS.length) % SIMULATOR_IDS.length
    refs.current[next]?.focus()
    onChange(SIMULATOR_IDS[next])
  }

  return (
    <div className="cc-sims" role="radiogroup" aria-label={m.simulatorHeading}>
      {SIMULATOR_IDS.map((id, index) => {
        const active = id === value
        return (
          <button
            key={id}
            ref={(el) => {
              refs.current[index] = el
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            disabled={disabled}
            className="cc-sim"
            onClick={() => onChange(id)}
            onKeyDown={(event) => handleKeyDown(event, index)}
          >
            {m.simulators[id].name}
          </button>
        )
      })}
    </div>
  )
}
