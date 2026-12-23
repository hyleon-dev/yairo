import { RotateCcw } from 'lucide-react'
import { messages } from '../../../shared/messages'
import { NumberInput } from './Elements'

const m = messages.overlaySettings

interface Props {
  targetLapTimeSec: number
  onChange: (targetLapTimeSec: number) => void
}

// Typing into a full field pushes the first digit out.
const lastDigits = (value: number, limit: number) => Math.trunc(Math.abs(value)) % limit

// Stored as total seconds, split into min/sec/ms only for the inputs. 0 means "not set".
export function TargetLapTimeField({ targetLapTimeSec, onChange }: Props) {
  const totalMs = Math.max(0, Math.round(targetLapTimeSec * 1000))
  const minutes = Math.floor(totalMs / 60000)
  const seconds = Math.floor((totalMs % 60000) / 1000)
  const millis = totalMs % 1000
  const isSet = totalMs > 0

  const update = (patch: Partial<{ minutes: number; seconds: number; millis: number }>) => {
    const next = { minutes, seconds, millis, ...patch }
    onChange(next.minutes * 60 + next.seconds + next.millis / 1000)
  }

  return (
    <div className="cc-laptime-row">
      <div
        className={`cc-laptime${isSet ? '' : ' unset'}`}
        role="group"
        aria-label={m.targetTime}
        title={isSet ? undefined : m.targetUnset}
      >
        <NumberInput
          ariaLabel={m.targetMinutes}
          min={0}
          max={999}
          value={minutes}
          onChange={(value) => update({ minutes: lastDigits(value, 1000) })}
        />
        <span aria-hidden="true">:</span>
        <NumberInput
          ariaLabel={m.targetSeconds}
          min={0}
          max={59}
          digits={2}
          value={seconds}
          onChange={(value) => update({ seconds: Math.min(59, lastDigits(value, 100)) })}
        />
        <span aria-hidden="true">.</span>
        <NumberInput
          ariaLabel={m.targetMillis}
          min={0}
          max={999}
          digits={3}
          value={millis}
          onChange={(value) => update({ millis: lastDigits(value, 1000) })}
        />
      </div>
      <button
        type="button"
        className="overlay-in-line-button"
        title={m.resetTargetTime}
        aria-label={m.resetTargetTime}
        disabled={!isSet}
        onClick={() => onChange(0)}
      >
        <RotateCcw />
      </button>
    </div>
  )
}
