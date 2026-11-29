import { Video, X } from 'lucide-react'
import { FAVORITE_EVENT_TYPES, type DirectorFrame, type DirectorSettings } from '../../../shared/director'
import { messages } from '../../../shared/messages'
import { ToggleSwitch } from '../../control/src/Elements'
import { CarLabel } from './CarLabel'

const m = messages.director

interface FavoriteControlsProps {
  settings: DirectorSettings['favorite']
  frame: DirectorFrame | null
  carIdx: number | null
  // Undefined while the camera can't be moved.
  onCamera?: (carIdx: number) => void
  onClear: () => void
  onChange: (patch: Partial<DirectorSettings['favorite']>) => void
}

export function FavoriteControls({ settings, frame, carIdx, onCamera, onClear, onChange }: FavoriteControlsProps) {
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
