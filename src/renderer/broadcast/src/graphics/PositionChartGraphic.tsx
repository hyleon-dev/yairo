import type { DirectorCar, DirectorHistory, DirectorSession, HistoryAxis } from '../../../../shared/director'
import { showsTeamNames } from '../../../../shared/directorFormat'
import { CHART_COLORS, niceTicks, spreadLabels, timeTicks } from '../../../../shared/directorCharts'
import { messages } from '../../../../shared/messages'
import { ChartPanel, formatHoursMinutes, linearScale, linePath, XAxis, YGrid } from '../charts/chartParts'

const m = messages.broadcast
const WIDTH = 1600
const HEIGHT = 520
const PLOT = { left: 60, right: 1490, top: 16, bottom: HEIGHT - 50 }

interface PositionChartProps {
  history: DirectorHistory
  cars: DirectorCar[]
  session: DirectorSession
  axis: HistoryAxis
  favoriteCarIdx: number | null
}

// Class position of the chosen cars lap by lap, P1 on top, pit laps as dots.
export function PositionChartGraphic({ history, cars, session, axis, favoriteCarIdx }: PositionChartProps) {
  // In team races the code changes with the driver, the car number stays.
  const label = (car: DirectorCar) => (showsTeamNames({ session, cars }, true) ? `#${car.carNumber}` : car.code)
  const series = history.cars
    .map((entry, index) => ({
      ...entry,
      car: cars.find((car) => car.carIdx === entry.carIdx),
      color: CHART_COLORS[index % CHART_COLORS.length]
    }))
    .filter((entry) => entry.car && entry.laps.length > 0)
  if (series.length === 0) return null

  const startSec = history.greenTimeSec ?? Math.min(...series.map((entry) => entry.laps[0].timeSec))
  const xValue = (lap: { lap: number; timeSec: number }) => (axis === 'laps' ? lap.lap : lap.timeSec - startSec)
  const allLaps = series.flatMap((entry) => entry.laps)
  const xs = allLaps.map(xValue)
  const maxPosition = Math.max(3, ...allLaps.map((lap) => lap.classPosition))
  const x = linearScale([axis === 'laps' ? Math.min(...xs) : 0, Math.max(...xs)], [PLOT.left, PLOT.right])
  const y = linearScale([1, maxPosition], [PLOT.top, PLOT.bottom])
  const yTicks = maxPosition <= 15 ? [...Array(maxPosition).keys()].map((i) => i + 1) : niceTicks(1, maxPosition, 10)
  const xTicks = axis === 'laps' ? niceTicks(x.domain[0], x.domain[1], 10).filter(Number.isInteger) : timeTicks(x.domain[0], x.domain[1], 10)

  const ends = series.map((entry) => y(entry.laps[entry.laps.length - 1].classPosition))
  const labelYs = spreadLabels(ends, 22, PLOT.top, PLOT.bottom)

  return (
    <ChartPanel
      title={m.positionChartTitle}
      legend={series.map((entry) => ({ label: label(entry.car!), color: entry.color }))}
      width={WIDTH}
      height={HEIGHT}
    >
      <YGrid ticks={yTicks} y={y} x0={PLOT.left} x1={PLOT.right} format={(v) => `P${v}`} />
      <XAxis
        ticks={xTicks}
        x={x}
        y={PLOT.bottom + 12}
        format={(v) => (axis === 'laps' ? String(v) : formatHoursMinutes(v))}
        label={axis === 'laps' ? m.chartLaps : m.chartRaceTime}
      />
      {series.map((entry, index) => {
        const points = entry.laps.map((lap) => ({ x: x(xValue(lap)), y: y(lap.classPosition) }))
        const emphasis = entry.carIdx === favoriteCarIdx
        const last = points[points.length - 1]
        return (
          <g key={entry.carIdx}>
            <path
              className="bc-chart-line"
              d={linePath(points)}
              pathLength={1}
              stroke={entry.color}
              strokeWidth={emphasis ? 4 : 2}
              fill="none"
            />
            {/* One dot per stop, on the in-lap. */}
            {entry.laps.map((lap, i) =>
              lap.pit && !entry.laps[i - 1]?.pit ? (
                <circle key={lap.lap} className="bc-chart-dot" cx={points[i].x} cy={points[i].y} r={5} fill={entry.color} />
              ) : null
            )}
            <circle className="bc-chart-dot" cx={last.x} cy={last.y} r={4} fill={entry.color} />
            <line className="bc-chart-leader" x1={last.x + 6} x2={PLOT.right + 14} y1={last.y} y2={labelYs[index]} />
            <rect x={PLOT.right + 18} y={labelYs[index] - 6} width={12} height={12} fill={entry.color} />
            <text className={`bc-chart-end ${emphasis ? 'emphasis' : ''}`} x={PLOT.right + 36} y={labelYs[index]} dominantBaseline="middle">
              {label(entry.car!)}
            </text>
          </g>
        )
      })}
    </ChartPanel>
  )
}
