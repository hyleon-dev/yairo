import type { DirectorCar, DirectorPace, DirectorPaceCar } from '../../../../shared/director'
import { messages } from '../../../../shared/messages'
import { stagger } from '../anim'

const m = messages.broadcast

const ROWS_PER_COLUMN = 16
const MAX_COLUMNS_SINGLE = 3
const MAX_COLUMNS_DOUBLE = 2

interface Row {
  row: number
  // Single file: one car. Double file: pole side and outside, null for a gap.
  cars: (DirectorPaceCar | null)[]
}

function paceRows(pace: DirectorPace): Row[] {
  if (!pace.doubleFile) return pace.cars.map((car, index) => ({ row: index + 1, cars: [car] }))
  const rows: Row[] = []
  for (const car of pace.cars) {
    let row = rows.find((entry) => entry.row === car.row)
    if (!row) rows.push((row = { row: car.row, cars: [null, null] }))
    row.cars[car.line === 0 ? 0 : 1] = car
  }
  return rows
}

function Cell({ entry, car }: { entry: DirectorPaceCar | null; car: DirectorCar | undefined }) {
  if (!entry || !car) return <span className="bc-pace-car empty" />
  return (
    <span className="bc-pace-car">
      <span className="bc-battle-color" style={{ background: car.classColorHex }} />
      <span className="bc-pace-code">
        {car.code}
        <small>#{car.carNumber}</small>
      </span>
      {entry.mark && (
        <span key={entry.mark} className={`bc-pace-mark bc-value-in ${entry.mark}`}>
          {m.paceMarks[entry.mark]}
        </span>
      )}
    </span>
  )
}

// Order behind the pace car at the start or under caution (oval-restarts.md).
export function RestartGraphic({ pace, cars }: { pace: DirectorPace; cars: DirectorCar[] }) {
  const byIdx = new Map(cars.map((car) => [car.carIdx, car]))
  const rows = paceRows(pace)
  const maxColumns = pace.doubleFile ? MAX_COLUMNS_DOUBLE : MAX_COLUMNS_SINGLE
  const columns = Array.from({ length: Math.min(maxColumns, Math.ceil(rows.length / ROWS_PER_COLUMN)) }, (_, index) =>
    rows.slice(index * ROWS_PER_COLUMN, (index + 1) * ROWS_PER_COLUMN)
  )
  return (
    <div className={`bc-pace ${pace.doubleFile ? 'double' : ''}`}>
      <div className="bc-battle-title">{pace.restart ? m.restartTitle : m.startTitle}</div>
      <div className="bc-pace-columns">
        {columns.map((column, columnIndex) => (
          <div key={columnIndex} className="bc-pace-column">
            {column.map((row, index) => (
              <div key={row.row} className="bc-pace-row" style={stagger(columnIndex * ROWS_PER_COLUMN + index)}>
                <span className="bc-pace-num">{row.row}</span>
                {row.cars.map((entry, line) => (
                  <Cell key={entry?.carIdx ?? `gap-${line}`} entry={entry} car={entry ? byIdx.get(entry.carIdx) : undefined} />
                ))}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}
