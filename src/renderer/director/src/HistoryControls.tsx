import { HISTORY_AXES, HISTORY_MAX_CARS, type DirectorFrame, type DirectorSettings, type HistoryAxis } from '../../../shared/director'
import { CHART_COLORS } from '../../../shared/directorCharts'
import { messages } from '../../../shared/messages'
import { Dropdown } from '../../control/src/Dropdown'
import { Field } from './Panel'

const m = messages.director
const ADD_VALUE = 'add'

interface HistoryControlsProps {
  frame: DirectorFrame | null
  // Picked by hand, null = automatic.
  carIdxs: number[] | null
  settings: DirectorSettings['history']
  onCars: (carIdxs: number[] | null) => void
  onChange: (patch: Partial<DirectorSettings['history']>) => void
}

export function HistoryControls({ frame, carIdxs, settings, onCars, onChange }: HistoryControlsProps) {
  const shown = frame?.historyCarIdxs ?? []
  const carOf = (carIdx: number) => frame?.cars.find((car) => car.carIdx === carIdx)
  const addable = (frame?.cars ?? []).filter((car) => !shown.includes(car.carIdx) && car.status !== 'out')
  const options = [
    { value: ADD_VALUE, label: m.historyAdd },
    ...addable.map((car) => ({ value: String(car.carIdx), label: `P${car.classPosition || '–'} ${car.code} ${car.name}` }))
  ]

  return (
    <div className="director-fields">
      <div className="director-history-cars">
        {shown.map((carIdx, index) => (
          <span key={carIdx} className="director-history-car">
            <span className="director-stints-dot" style={{ background: CHART_COLORS[index % CHART_COLORS.length] }} />
            {carOf(carIdx)?.code ?? `#${carIdx}`}
            <button
              type="button"
              className="director-history-remove"
              aria-label={m.historyRemove}
              title={m.historyRemove}
              onClick={() => onCars(shown.filter((idx) => idx !== carIdx))}
            >
              ×
            </button>
          </span>
        ))}
        {shown.length === 0 && <span className="hint">{m.historyNoCars}</span>}
      </div>
      <span className="hint">{carIdxs === null ? m.historyAuto : m.historyManual}</span>
      {shown.length < HISTORY_MAX_CARS && (
        <Field label={m.historyAddLabel}>
          <Dropdown
            ariaLabel={m.historyAddLabel}
            value={ADD_VALUE}
            options={options}
            onChange={(value) => value !== ADD_VALUE && onCars([...shown, Number(value)])}
          />
        </Field>
      )}
      {carIdxs !== null && (
        <button type="button" className="director-small-btn" onClick={() => onCars(null)}>
          {m.historyResetAuto}
        </button>
      )}
      <Field label={m.historyAxis}>
        <Dropdown
          ariaLabel={m.historyAxis}
          value={settings.historyAxis}
          options={HISTORY_AXES.map((axis) => ({ value: axis, label: m.historyAxes[axis] }))}
          onChange={(value) => onChange({ historyAxis: value as HistoryAxis })}
        />
      </Field>
    </div>
  )
}
