import { useState } from 'react'
import {
  PIT_LOSS_RANGE,
  PIT_WINDOW_EXTRA_RANGE,
  type DirectorFrame,
  type DirectorSettings,
  type PitLossConfig
} from '../../../shared/director'
import { formatPitGap } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'
import { Dropdown } from '../../control/src/Dropdown'
import { SuffixNumberInput, ToggleSwitch } from '../../control/src/Elements'
import { Field } from './Panel'

const m = messages.director
const FAVORITE_VALUE = 'favorite'

interface PitWindowControlsProps {
  frame: DirectorFrame | null
  settings: DirectorSettings['pitWindow']
  pitLoss: PitLossConfig
  carIdx: number | null
  favoriteCarIdx: number | null
  extraSec: number
  onCar: (carIdx: number | null) => void
  onExtra: (sec: number) => void
  onPitLoss: (trackId: number, simName: string, sec: number | null) => void
  onChange: (patch: Partial<DirectorSettings['pitWindow']>) => void
}

export function PitWindowControls(props: PitWindowControlsProps) {
  const { frame, settings, pitLoss, carIdx, favoriteCarIdx, extraSec } = props
  // Text while typing, so an empty or half typed field is not replaced by the saved value.
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  const carByIdx = (idx: number | null) => frame?.cars.find((car) => car.carIdx === idx)
  const trackId = frame?.session.trackId
  const manual = trackId === undefined ? {} : (pitLoss[String(trackId)] ?? {})
  const window = frame?.pitWindow ?? null
  const target = carIdx ?? favoriteCarIdx

  const options = [
    { value: FAVORITE_VALUE, label: m.pitWindowFavorite(carByIdx(favoriteCarIdx)?.code ?? null) },
    ...(frame?.cars ?? [])
      .filter((car) => car.status !== 'out')
      .map((car) => ({ value: String(car.carIdx), label: `P${car.classPosition || car.position || '–'} ${car.code} ${car.name}` }))
  ]

  const editManual = (simName: string, text: string) => {
    setDrafts((current) => ({ ...current, [simName]: text }))
    if (trackId === undefined) return
    const sec = Number(text)
    if (text.trim() === '') props.onPitLoss(trackId, simName, null)
    else if (Number.isFinite(sec) && sec >= PIT_LOSS_RANGE.min && sec <= PIT_LOSS_RANGE.max) {
      props.onPitLoss(trackId, simName, sec)
    }
  }
  const endEdit = (simName: string) =>
    setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== simName)))

  const code = (idx: number) => carByIdx(idx)?.code ?? '???'
  return (
    <div className="director-fields">
      <Field label={m.pitWindowCar}>
        <Dropdown
          ariaLabel={m.pitWindowCar}
          value={carIdx === null ? FAVORITE_VALUE : String(carIdx)}
          options={options}
          onChange={(value) => props.onCar(value === FAVORITE_VALUE ? null : Number(value))}
        />
      </Field>

      {target === null ? (
        <span className="hint">{m.pitWindowNoCar}</span>
      ) : window ? (
        <div className="director-pit-result">
          <strong>{m.pitWindowResult(window.classPosition)}</strong>
          {window.ahead && <span>{m.pitWindowBehind(formatPitGap(window.ahead.gapSec), code(window.ahead.carIdx))}</span>}
          {window.behind && <span>{m.pitWindowAhead(formatPitGap(window.behind.gapSec), code(window.behind.carIdx))}</span>}
          <small className="hint">{m.pitWindowBase(window.lossSec, window.lossSource === 'learned')}</small>
        </div>
      ) : (
        <span className="hint">{m.pitWindowNoData}</span>
      )}

      <div className="director-classes">
        {(frame?.classes ?? []).map((entry) => (
          <div key={entry.simName} className="director-class-row">
            <span className="director-class-color" style={{ background: entry.colorHex }} />
            <span className="director-class-sim" title={entry.simName}>
              {entry.className}
            </span>
            <span className="director-pit-learned">
              {entry.pitLossSec !== null ? m.pitWindowLearned(entry.pitLossSec, entry.pitLossSamples) : m.pitWindowNoStop}
            </span>
            <input
              type="number"
              className="director-class-name director-pit-manual"
              aria-label={m.pitWindowManual(entry.className)}
              title={m.pitWindowManual(entry.className)}
              min={PIT_LOSS_RANGE.min}
              max={PIT_LOSS_RANGE.max}
              placeholder="s"
              disabled={trackId === undefined}
              value={drafts[entry.simName] ?? manual[entry.simName] ?? ''}
              onChange={(event) => editManual(entry.simName, event.target.value)}
              onBlur={() => endEdit(entry.simName)}
            />
          </div>
        ))}
      </div>

      <Field label={m.pitWindowExtra}>
        <SuffixNumberInput
          value={extraSec}
          suffix="s"
          min={PIT_WINDOW_EXTRA_RANGE.min}
          max={PIT_WINDOW_EXTRA_RANGE.max}
          onChange={props.onExtra}
        />
      </Field>
      <ToggleSwitch
        label={m.pitWindowGhost}
        checked={settings.ghostOnMap}
        onChange={(ghostOnMap) => props.onChange({ ghostOnMap })}
      />
    </div>
  )
}
