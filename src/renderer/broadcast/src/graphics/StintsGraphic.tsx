import type { CSSProperties } from 'react'
import type { DirectorCar, DirectorCarStints, DirectorSettings } from '../../../../shared/director'
import { driveRuleStatus, driveTimes, formatClock, formatLapTime, STINT_DRIVER_COLORS, stintDriverIndex } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { stagger } from '../anim'

const m = messages.broadcast

function driverColor(index: number): string {
  return STINT_DRIVER_COLORS[Math.max(0, index) % STINT_DRIVER_COLORS.length]
}

// Time line of all stints of one car, one color per driver.
interface StintsGraphicProps {
  data: DirectorCarStints
  car: DirectorCar
  nowSec: number
  rules: DirectorSettings['stints'] | null
}

export function StintsGraphic({ data, car, nowSec, rules }: StintsGraphicProps) {
  const first = data.stints[0]
  if (!first) return null
  const last = data.stints[data.stints.length - 1]
  const startSec = first.startTimeSec
  const endSec = Math.max(startSec + 1, last.endTimeSec ?? nowSec)
  const share = (sec: number) => ((sec - startSec) / (endSec - startSec)) * 100
  const times = driveTimes(data, nowSec)

  return (
    <div className="bc-stints" style={{ '--class-color': car.classColorHex } as CSSProperties}>
      <div className="bc-battle-title">{m.stintsTitle(car.carNumber, car.teamName || car.name)}</div>
      <div className="bc-stints-line">
        {data.stints.map((stint, index) => {
          const left = share(stint.startTimeSec)
          const width = share(stint.endTimeSec ?? nowSec) - left
          return (
            <div
              key={index}
              className={`bc-stints-segment ${stint.endTimeSec === null ? 'running' : ''}`}
              style={{ left: `${left}%`, width: `${width}%`, background: driverColor(stintDriverIndex(data, stint)) }}
            >
              <span className="bc-stints-driver">{stint.driverName}</span>
              <span className="bc-stints-detail">
                {m.stintsLaps(stint.laps)}
                {stint.avgLapSec !== null && ` · ${formatLapTime(stint.avgLapSec)}`}
                {stint.stallSec !== null && <span className="bc-stints-stop"> · {m.stintsStop(stint.stallSec)}</span>}
              </span>
            </div>
          )
        })}
      </div>
      <div className="bc-stints-legend bc-stagger">
        {data.drivers.map((driver, index) => (
          <span key={`${driver.driverId}:${driver.driverName}`} className="bc-stints-legend-item" style={stagger(index)}>
            <span className="bc-stints-dot" style={{ background: driverColor(index) }} />
            {driver.driverName}
            <strong>{formatClock(times[index])}</strong>
            <RuleStatus driveSec={times[index]} rules={rules} />
          </span>
        ))}
      </div>
    </div>
  )
}

function RuleStatus({ driveSec, rules }: { driveSec: number; rules: DirectorSettings['stints'] | null }) {
  const status = rules && driveRuleStatus(driveSec, rules.minDriveMin, rules.maxDriveMin)
  if (!status) return null
  return <span className={`bc-stints-rule ${status.kind}`}>{m.stintsRule[status.kind](formatClock(status.sec))}</span>
}
