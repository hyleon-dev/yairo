import type { DirectorCar, DirectorCarLaps, DirectorLap } from '../../../../shared/director'
import { formatLapTime } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { clamp01 } from '../../../../shared/utils'
import { stagger } from '../anim'

const m = messages.broadcast

// Bars start this much below the fastest lap shown, so small differences stay visible.
const BAR_FLOOR_SEC = 1

interface LapRow {
  lap: number
  times: [DirectorLap | undefined, DirectorLap | undefined]
}

// Newest lap first. Both cars are matched by lap number.
function lapRows(pair: [DirectorCarLaps, DirectorCarLaps], count: number): LapRow[] {
  const laps = [...new Set([...pair[0].laps, ...pair[1].laps].map((entry) => entry.lap))]
    .sort((x, y) => y - x)
    .slice(0, count)
  return laps.map((lap) => ({
    lap,
    times: [pair[0].laps.find((entry) => entry.lap === lap), pair[1].laps.find((entry) => entry.lap === lap)]
  }))
}

interface BarProps {
  lap: DirectorLap | undefined
  min: number
  max: number
  side: 'a' | 'b'
}

function Bar({ lap, min, max, side }: BarProps) {
  if (!lap) return <span className="bc-laps-bar-wrap" />
  // Longer bar = faster lap. Pit laps get the shortest bar.
  const share = max > min ? clamp01((max - lap.time) / (max - min)) : 1
  return (
    <span className="bc-laps-bar-wrap">
      <span className={`bc-laps-bar ${side}`} style={{ transform: `scaleX(${0.3 + 0.7 * share})` }} />
      <span className="bc-laps-time">{lap.pit ? `${formatLapTime(lap.time)} ${m.lapsPit}` : formatLapTime(lap.time)}</span>
    </span>
  )
}

interface LapsGraphicProps {
  cars: [DirectorCar, DirectorCar]
  pair: [DirectorCarLaps, DirectorCarLaps]
  lapCount: number
}

export function LapsGraphic({ cars, pair, lapCount }: LapsGraphicProps) {
  const rows = lapRows(pair, lapCount)
  const times = rows.flatMap((row) => row.times).filter((entry) => entry && !entry.pit).map((entry) => entry!.time)
  const min = times.length > 0 ? Math.min(...times) - BAR_FLOOR_SEC : 0
  const max = times.length > 0 ? Math.max(...times) : 0
  return (
    <div className="bc-laps">
      <div className="bc-battle-title">{m.lapsTitle}</div>
      <div className="bc-laps-legend">
        {cars.map((car, index) => (
          <span key={car.carIdx} className="bc-laps-legend-item">
            <span className={`bc-laps-swatch ${index === 0 ? 'a' : 'b'}`} />
            {car.code}
          </span>
        ))}
      </div>
      {rows.length === 0 ? (
        <div className="bc-laps-empty">{m.lapsEmpty}</div>
      ) : (
        <div className="bc-laps-rows">
          {rows.map((row, index) => {
            const [a, b] = row.times
            const delta = a && b ? b.time - a.time : null
            return (
              // Keyed by lap, so a new lap slides in on top.
              <div key={row.lap} className="bc-laps-row bc-tower-row-in" style={stagger(index)}>
                <span className="bc-laps-lap">{m.lapsLap(row.lap)}</span>
                <span className="bc-laps-bars">
                  <Bar lap={a} min={min} max={max} side="a" />
                  <Bar lap={b} min={min} max={max} side="b" />
                </span>
                {/* Seen from the second car: + = slower than the first. */}
                <span className={`bc-laps-delta ${delta === null ? '' : delta > 0 ? 'a' : 'b'}`}>
                  {delta === null ? '' : `${delta > 0 ? '+' : '-'}${Math.abs(delta).toFixed(3)}`}
                </span>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
