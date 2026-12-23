import { useState } from 'react'
import { Plus, Video, X } from 'lucide-react'
import {
  DIRECTOR_SETTING_RANGES,
  FAVORITE_EVENT_TYPES,
  sameDriverName,
  TEAM_DRIVER_NAME_MAX_LENGTH,
  TEAM_DRIVERS_MAX_PER_CAR,
  type DirectorFrame,
  type DirectorSettings,
  type TeamDriversConfig
} from '../../../shared/director'
import { formatClock } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'
import { SuffixNumberInput, ToggleSwitch } from '../../control/src/Elements'
import { CarLabel } from './CarLabel'
import { Field } from './Panel'

const m = messages.director

interface FavoriteControlsProps {
  settings: DirectorSettings['favorite']
  gaps: DirectorSettings['gaps']
  frame: DirectorFrame | null
  carIdx: number | null
  teamDrivers: TeamDriversConfig
  // Undefined while the camera can't be moved.
  onCamera?: (carIdx: number) => void
  onClear: () => void
  onChange: (patch: Partial<DirectorSettings['favorite']>) => void
  onGapsChange: (patch: Partial<DirectorSettings['gaps']>) => void
  onTeamDrivers: (carNumber: string, names: string[]) => void
}

export function FavoriteControls(props: FavoriteControlsProps) {
  const { settings, gaps, frame, carIdx, onCamera, onClear, onChange, onGapsChange } = props
  const car = frame?.cars.find((entry) => entry.carIdx === carIdx)
  return (
    <div className="director-fields">
      {car ? (
        <div className="director-monitor-row">
          <CarLabel car={car} />
          <button
            type="button"
            className="director-small-btn director-favorite-camera"
            disabled={!onCamera}
            onClick={() => onCamera?.(car.carIdx)}
          >
            <Video />
            {m.favoriteCamera}
          </button>
          <button type="button" className="overlay-in-line-button" title={m.favoriteClear} onClick={onClear}>
            <X />
          </button>
        </div>
      ) : (
        <span className="hint">{m.favoriteNone}</span>
      )}
      <ToggleSwitch
        label={m.favoriteTowerHighlight}
        checked={settings.towerHighlight}
        onChange={(towerHighlight) => onChange({ towerHighlight })}
      />
      <ToggleSwitch
        label={m.favoriteGaps}
        checked={gaps.followFavorite}
        onChange={(followFavorite) => onGapsChange({ followFavorite })}
      />
      <Field label={m.cameraReturnLabel}>
        <SuffixNumberInput
          value={settings.cameraReturnSec}
          suffix="s"
          min={DIRECTOR_SETTING_RANGES.cameraReturnSec?.min}
          max={DIRECTOR_SETTING_RANGES.cameraReturnSec?.max}
          onChange={(cameraReturnSec) => onChange({ cameraReturnSec })}
        />
      </Field>
      {car && <TeamDrivers {...props} carNumber={car.carNumber} />}
      <span className="director-subheading">{m.favoriteAlwaysShow}</span>
      <div className="director-favorite-events">
        {FAVORITE_EVENT_TYPES.map((type) => (
          <ToggleSwitch
            key={type}
            label={m.eventTypes[type]}
            checked={settings[type]}
            onChange={(checked) => onChange({ [type]: checked })}
          />
        ))}
      </div>
    </div>
  )
}

// Drivers of the favorite car: seen in the car, plus names entered by hand (saved in the preset per car number).
function TeamDrivers({ frame, teamDrivers, onTeamDrivers, carNumber }: FavoriteControlsProps & { carNumber: string }) {
  const [name, setName] = useState('')
  const manual = teamDrivers[carNumber] ?? []
  const drivers = frame?.teamCar?.drivers ?? []
  const add = () => {
    const clean = name.trim()
    if (clean === '' || manual.some((entry) => sameDriverName(entry, clean))) return
    onTeamDrivers(carNumber, [...manual, clean])
    setName('')
  }
  return (
    <>
      <span className="director-subheading">{m.teamDriversHeading}</span>
      {drivers.length === 0 && <span className="hint">{m.teamDriversNone}</span>}
      <ul className="director-team-drivers">
        {drivers.map((driver) => {
          const manualName = manual.find((entry) => sameDriverName(entry, driver.name))
          return (
            <li key={driver.name} className={driver.driving ? 'driving' : ''}>
              <span>{driver.name}</span>
              <span className="hint">
                {driver.driving ? m.teamDriverDriving : driver.seen ? formatClock(driver.driveSec) : m.teamDriverManual}
              </span>
              {manualName !== undefined && (
                <button
                  type="button"
                  className="overlay-in-line-button"
                  title={m.teamDriverRemove}
                  onClick={() => onTeamDrivers(carNumber, manual.filter((entry) => entry !== manualName))}
                >
                  <X />
                </button>
              )}
            </li>
          )
        })}
      </ul>
      {manual.length < TEAM_DRIVERS_MAX_PER_CAR && (
        <div className="director-monitor-row">
          <input
            type="text"
            className="director-team-driver-input"
            value={name}
            maxLength={TEAM_DRIVER_NAME_MAX_LENGTH}
            placeholder={m.teamDriverPlaceholder}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') add()
            }}
          />
          <button type="button" className="director-small-btn" disabled={name.trim() === ''} onClick={add}>
            <Plus />
            {m.teamDriverAdd}
          </button>
        </div>
      )}
    </>
  )
}
