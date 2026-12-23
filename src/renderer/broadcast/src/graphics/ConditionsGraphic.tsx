import type { DirectorConditionsSample, DirectorHistory } from '../../../../shared/director'
import { CHART_COLORS, niceTicks, spreadLabels, timeTicks } from '../../../../shared/directorCharts'
import { messages } from '../../../../shared/messages'
import { ChartPanel, formatHoursMinutes, linearScale, linePath, XAxis, YGrid } from '../charts/chartParts'
import { temperature } from '../sessionFormat'

const m = messages.broadcast
const WIDTH = 1200
const HEIGHT = 330
const PLOT = { left: 70, right: 1030, top: 16, bottom: 200 }
// Strips for wetness and rain below the temperatures, they have no common scale with them.
const STRIP_HEIGHT = 22
const WET_Y = PLOT.bottom + 56
const RAIN_Y = WET_Y + STRIP_HEIGHT + 6
const WET_COLOR = CHART_COLORS[0]
const AIR_COLOR = CHART_COLORS[2]
const TRACK_COLOR = CHART_COLORS[1]

// Track and air temperature over the race, cautions as bands, wetness and rain as strips.
export function ConditionsGraphic({ history }: { history: DirectorHistory }) {
  const samples = history.conditions
  if (samples.length < 2) return null
  const startSec = history.greenTimeSec ?? samples[0].timeSec
  const t = (sample: DirectorConditionsSample) => sample.timeSec - startSec
  const x = linearScale([Math.min(0, t(samples[0])), t(samples[samples.length - 1])], [PLOT.left, PLOT.right])
  const temps = samples.flatMap((sample) => [sample.airTemp, sample.trackTemp])
  const low = Math.floor(Math.min(...temps) - 2)
  const high = Math.ceil(Math.max(...temps) + 2)
  const y = linearScale([low, high], [PLOT.bottom, PLOT.top])
  const unit = history.tempUnit
  const spanEnd = (index: number) => x(t(samples[index + 1] ?? samples[index])) - x(t(samples[index]))
  const last = samples[samples.length - 1]
  const [trackLabelY, airLabelY] = spreadLabels([y(last.trackTemp), y(last.airTemp)], 22, PLOT.top, PLOT.bottom)
  const hasWetness = samples.some((sample) => sample.trackWetness > 0)

  return (
    <ChartPanel
      title={m.conditionsTitle}
      legend={[
        { label: m.conditionsTrack, color: TRACK_COLOR },
        { label: m.conditionsAir, color: AIR_COLOR },
        { label: m.conditionsCaution, color: 'rgba(245, 197, 24, 0.35)' }
      ]}
      width={WIDTH}
      height={HEIGHT}
    >
      {samples.map((sample, i) =>
        sample.yellow ? (
          <rect key={`y${i}`} className="bc-chart-caution" x={x(t(sample))} y={PLOT.top} width={spanEnd(i)} height={PLOT.bottom - PLOT.top} />
        ) : null
      )}
      <YGrid ticks={niceTicks(low, high, 4)} y={y} x0={PLOT.left} x1={PLOT.right} format={(v) => temperature(v, unit)} />
      {[
        { key: 'track', color: TRACK_COLOR, value: (s: DirectorConditionsSample) => s.trackTemp, labelY: trackLabelY, label: m.conditionsTrack },
        { key: 'air', color: AIR_COLOR, value: (s: DirectorConditionsSample) => s.airTemp, labelY: airLabelY, label: m.conditionsAir }
      ].map((line) => (
        <g key={line.key}>
          <path
            className="bc-chart-line"
            d={linePath(samples.map((sample) => ({ x: x(t(sample)), y: y(line.value(sample)) })))}
            pathLength={1}
            stroke={line.color}
            strokeWidth={2}
            fill="none"
          />
          <rect x={PLOT.right + 14} y={line.labelY - 6} width={12} height={12} fill={line.color} />
          <text className="bc-chart-end" x={PLOT.right + 32} y={line.labelY} dominantBaseline="middle">
            {line.label} {temperature(line.value(last), unit)}
          </text>
        </g>
      ))}
      <XAxis
        ticks={timeTicks(x.domain[0], x.domain[1], 8)}
        x={x}
        y={PLOT.bottom + 8}
        format={formatHoursMinutes}
        label={m.chartRaceTime}
      />
      {hasWetness && (
        <g>
          <text className="bc-chart-strip-label" x={PLOT.left - 10} y={WET_Y + STRIP_HEIGHT / 2} textAnchor="end" dominantBaseline="middle">
            {m.conditionsWet}
          </text>
          <rect className="bc-chart-strip" x={PLOT.left} y={WET_Y} width={PLOT.right - PLOT.left} height={STRIP_HEIGHT} />
          {samples.map((sample, i) =>
            sample.trackWetness > 1 ? (
              <rect
                key={`w${i}`}
                x={x(t(sample))}
                y={WET_Y}
                width={spanEnd(i)}
                height={STRIP_HEIGHT}
                fill={WET_COLOR}
                opacity={(sample.trackWetness - 1) / 6}
              />
            ) : null
          )}
        </g>
      )}
      <text className="bc-chart-strip-label" x={PLOT.left - 10} y={RAIN_Y + STRIP_HEIGHT / 2} textAnchor="end" dominantBaseline="middle">
        {m.conditionsRain}
      </text>
      <rect className="bc-chart-strip" x={PLOT.left} y={RAIN_Y} width={PLOT.right - PLOT.left} height={STRIP_HEIGHT} />
      {samples.map((sample, i) =>
        sample.rain > 0.02 ? (
          <rect key={`r${i}`} x={x(t(sample))} y={RAIN_Y} width={spanEnd(i)} height={STRIP_HEIGHT} fill={WET_COLOR} opacity={Math.min(1, sample.rain)} />
        ) : null
      )}
      <text className="bc-chart-strip-label" x={PLOT.right + 14} y={RAIN_Y + STRIP_HEIGHT / 2} dominantBaseline="middle">
        {m.conditionsStripHint}
      </text>
    </ChartPanel>
  )
}
