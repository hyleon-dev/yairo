import { DIRECTOR_SETTING_RANGES, type DirectorCarStints, type DirectorFrame, type DirectorSettings } from '../../../shared/director'
import { driveRuleStatus, driveTimes, formatClock, formatLapTime, STINT_DRIVER_COLORS, stintDriverIndex } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'
import { Dropdown } from '../../control/src/Dropdown'
import { NumberInput } from '../../control/src/Elements'
import { Field } from './Panel'

const m = messages.director
const FAVORITE_VALUE = 'favorite'

interface StintsControlsProps {
  frame: DirectorFrame | null
  stints: DirectorCarStints | null
  carIdx: number | null
  favoriteCarIdx: number | null
  settings: DirectorSettings['stints']
  onCar: (carIdx: number | null) => void
  onChange: (patch: Partial<DirectorSettings['stints']>) => void
}

export function StintsControls({ frame, stints, carIdx, favoriteCarIdx, settings, onCar, onChange }: StintsControlsProps) {
  const rules = frame?.session.driverRules ?? null
  const favorite = frame?.cars.find((car) => car.carIdx === favoriteCarIdx)
  const options = [
    { value: FAVORITE_VALUE, label: m.stintsFavorite(favorite?.code ?? null) },
    ...(frame?.cars ?? []).map((car) => ({
      value: String(car.carIdx),
      label: `#${car.carNumber} ${car.teamName || car.name}`
    }))
  ]
  const nowSec = frame?.session.timeSec ?? 0
  const times = stints ? driveTimes(stints, nowSec) : []

  return (
    <div className="director-fields">
      <Field label={m.stintsCar}>
        <Dropdown
          ariaLabel={m.stintsCar}
          value={carIdx === null ? FAVORITE_VALUE : String(carIdx)}
          options={options}
          onChange={(value) => onCar(value === FAVORITE_VALUE ? null : Number(value))}
        />
      </Field>
      {stints && stints.stints.length > 0 ? (
        <>
          <table className="director-api-table director-stints">
            <thead>
              <tr>
                <th>#</th>
                <th>{m.stintsDriver}</th>
                <th>{m.stintsLapsHeading}</th>
                <th>{m.stintsTime}</th>
                <th>{m.stintsAvg}</th>
                <th>{m.stintsBest}</th>
                <th>{m.stintsStop}</th>
              </tr>
            </thead>
            <tbody>
              {stints.stints.map((stint, index) => (
                <tr key={index}>
                  <td>{index + 1}</td>
                  <td>
                    <span
                      className="director-stints-dot"
                      style={{ background: STINT_DRIVER_COLORS[stintDriverIndex(stints, stint) % STINT_DRIVER_COLORS.length] }}
                    />
                    {stint.driverName}
                    {stint.incomplete && <span className="hint"> {m.stintsIncomplete}</span>}
                  </td>
                  <td>{stint.laps}</td>
                  <td>{formatClock((stint.endTimeSec ?? nowSec) - stint.startTimeSec)}</td>
                  <td>{stint.avgLapSec !== null ? formatLapTime(stint.avgLapSec) : '–'}</td>
                  <td>{stint.bestLapSec !== null ? formatLapTime(stint.bestLapSec) : '–'}</td>
                  <td>
                    {stint.endTimeSec === null
                      ? m.stintsRunning
                      : stint.pitLaneSec !== null
                        ? m.stintsStopValue(stint.pitLaneSec, stint.stallSec)
                        : '–'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="director-stints-drivers">
            {stints.drivers.map((driver, index) => (
              <span key={`${driver.driverId}:${driver.driverName}`}>
                <span className="director-stints-dot" style={{ background: STINT_DRIVER_COLORS[index % STINT_DRIVER_COLORS.length] }} />
                {driver.driverName} <strong>{formatClock(times[index])}</strong>
                <RuleStatus driveSec={times[index]} settings={settings} />
              </span>
            ))}
          </div>
        </>
      ) : (
        <span className="hint">{m.stintsNone}</span>
      )}
      {rules && <span className="hint">{m.stintsSimRules(rules.ruleSet, rules.minDrivers, rules.maxDrivers)}</span>}
      <Field label={m.stintsMinDrive}>
        <NumberInput
          value={settings.minDriveMin}
          min={DIRECTOR_SETTING_RANGES.minDriveMin?.min}
          max={DIRECTOR_SETTING_RANGES.minDriveMin?.max}
          onChange={(minDriveMin) => onChange({ minDriveMin })}
        />
      </Field>
      <Field label={m.stintsMaxDrive}>
        <NumberInput
          value={settings.maxDriveMin}
          min={DIRECTOR_SETTING_RANGES.maxDriveMin?.min}
          max={DIRECTOR_SETTING_RANGES.maxDriveMin?.max}
          onChange={(maxDriveMin) => onChange({ maxDriveMin })}
        />
      </Field>
    </div>
  )
}

function RuleStatus({ driveSec, settings }: { driveSec: number; settings: DirectorSettings['stints'] }) {
  const status = driveRuleStatus(driveSec, settings.minDriveMin, settings.maxDriveMin)
  if (!status) return null
  return <span className={`director-stints-rule ${status.kind}`}> {m.stintsRule[status.kind](formatClock(status.sec))}</span>
}
