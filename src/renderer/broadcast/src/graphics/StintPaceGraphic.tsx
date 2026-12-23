import type { DirectorCar, DirectorHistory } from '../../../../shared/director'
import { CHART_COLORS, niceTicks, paceStints } from '../../../../shared/directorCharts'
import { formatLapTime } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { ChartPanel, linearScale, linePath, XAxis, YGrid } from '../charts/chartParts'

const m = messages.broadcast
const WIDTH = 1200
const HEIGHT = 420
const PLOT = { left: 90, right: 1010, top: 20, bottom: HEIGHT - 50 }

// Lap times of the running and the previous stint of one car, with a trend line per stint.
export function StintPaceGraphic({ history, car }: { history: DirectorHistory; car: DirectorCar }) {
  const laps = history.cars.find((entry) => entry.carIdx === car.carIdx)?.laps ?? []
  const stints = paceStints(laps).map((stint) => ({ ...stint, color: CHART_COLORS[(stint.number - 1) % 2] }))
  const all = stints.flatMap((stint) => stint.laps)
  if (all.length < 2) return null

  const clean = all.filter((lap) => lap.clean).map((lap) => lap.lapTimeSec)
  const reference = clean.length > 0 ? clean : all.map((lap) => lap.lapTimeSec)
  const low = Math.min(...reference)
  const high = Math.max(...reference)
  const pad = Math.max(0.2, (high - low) * 0.15)
  // Outliers above the range sit at the top edge.
  const y = linearScale([low - pad, high + pad * 2], [PLOT.bottom, PLOT.top])
  const yOf = (sec: number) => Math.max(PLOT.top, y(sec))
  const x = linearScale([Math.min(...all.map((lap) => lap.lap)), Math.max(...all.map((lap) => lap.lap))], [PLOT.left, PLOT.right])
  const yTicks = niceTicks(y.domain[0], y.domain[1], 6)
  const xTicks = niceTicks(x.domain[0], x.domain[1], 10).filter(Number.isInteger)

  return (
    <ChartPanel
      title={m.stintPaceTitle(car.carNumber, car.teamName || car.name)}
      legend={[
        ...stints.map((stint) => ({ label: m.stintPaceStint(stint.number), color: stint.color })),
        { label: m.stintPaceNotCounted, color: '#a1a1a6', hollow: true }
      ]}
      width={WIDTH}
      height={HEIGHT}
    >
      <YGrid ticks={yTicks} y={y} x0={PLOT.left} x1={PLOT.right} format={formatLapTime} />
      <XAxis ticks={xTicks} x={x} y={PLOT.bottom + 12} format={String} label={m.chartLaps} />
      {stints.map((stint) => {
        const first = stint.laps[0].lap
        const last = stint.laps[stint.laps.length - 1].lap
        const trend = stint.trend
        const trendAt = (lap: number) => (trend ? trend.intercept + trend.slope * lap : 0)
        return (
          <g key={stint.number}>
            {trend && first !== last && (
              <>
                <path
                  className="bc-chart-line bc-chart-trend"
                  d={linePath([
                    { x: x(first), y: yOf(trendAt(first)) },
                    { x: x(last), y: yOf(trendAt(last)) }
                  ])}
                  pathLength={1}
                  stroke={stint.color}
                  strokeWidth={2}
                  fill="none"
                />
                <text className="bc-chart-end" x={x(last) + 14} y={yOf(trendAt(last))} dominantBaseline="middle">
                  {m.stintPaceTrend(trend.slope)}
                </text>
              </>
            )}
            {stint.laps.map((lap) => (
              <circle
                key={lap.lap}
                className="bc-chart-dot"
                cx={x(lap.lap)}
                cy={yOf(lap.lapTimeSec)}
                r={5}
                fill={lap.clean ? stint.color : 'var(--bc-bg)'}
                style={lap.clean ? undefined : { stroke: stint.color }}
              />
            ))}
          </g>
        )
      })}
    </ChartPanel>
  )
}
