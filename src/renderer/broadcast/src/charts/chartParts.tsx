import type { ReactNode } from 'react'

export interface Scale {
  (value: number): number
  domain: [number, number]
  range: [number, number]
}

export function linearScale(domain: [number, number], range: [number, number]): Scale {
  const [d0, d1] = domain[0] === domain[1] ? [domain[0] - 1, domain[1] + 1] : domain
  const scale = ((value: number) => range[0] + ((value - d0) / (d1 - d0)) * (range[1] - range[0])) as Scale
  scale.domain = [d0, d1]
  scale.range = range
  return scale
}

// Horizontal hairlines with labels on the left.
export function YGrid({ ticks, y, x0, x1, format }: { ticks: number[]; y: Scale; x0: number; x1: number; format: (v: number) => string }) {
  return (
    <g className="bc-chart-grid">
      {ticks.map((tick) => (
        <g key={tick}>
          <line x1={x0} x2={x1} y1={y(tick)} y2={y(tick)} />
          <text x={x0 - 10} y={y(tick)} textAnchor="end" dominantBaseline="middle">
            {format(tick)}
          </text>
        </g>
      ))}
    </g>
  )
}

// Labels below the plot and a baseline.
export function XAxis({ ticks, x, y, format, label }: { ticks: number[]; x: Scale; y: number; format: (v: number) => string; label: string }) {
  return (
    <g className="bc-chart-axis">
      <line x1={x.range[0]} x2={x.range[1]} y1={y} y2={y} />
      {ticks.map((tick) => (
        <text key={tick} x={x(tick)} y={y + 22} textAnchor="middle">
          {format(tick)}
        </text>
      ))}
      <text className="bc-chart-axis-label" x={x.range[1] + 18} y={y + 22}>
        {label}
      </text>
    </g>
  )
}

export function linePath(points: { x: number; y: number }[]): string {
  return points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join('')
}

// Title bar and legend above an SVG chart.
export function ChartPanel({
  title,
  legend,
  width,
  height,
  children
}: {
  title: string
  legend: { label: string; color: string; hollow?: boolean }[]
  width: number
  height: number
  children: ReactNode
}) {
  return (
    <div className="bc-chart" style={{ width }}>
      <div className="bc-chart-head">
        <div className="bc-battle-title">{title}</div>
        <div className="bc-chart-legend">
          {legend.map((item) => (
            <span key={item.label}>
              <span
                className={`bc-chart-swatch ${item.hollow ? 'hollow' : ''}`}
                style={item.hollow ? { borderColor: item.color } : { background: item.color }}
              />
              {item.label}
            </span>
          ))}
        </div>
      </div>
      <svg className="bc-chart-svg" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
        {children}
      </svg>
    </div>
  )
}

// 5400 -> "1:30" (h:mm), for race time axes.
export function formatHoursMinutes(sec: number): string {
  const total = Math.max(0, Math.round(sec / 60))
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
