import { BROADCAST_GRAPHICS, IMAGE_GRAPHICS, imageKeys, type DirectorFrame, type DirectorSettings } from '../../../shared/director'
import { messages } from '../../../shared/messages'
import { ToggleSwitch } from '../../control/src/Elements'

const m = messages.director

interface ImagesControlsProps {
  frame: DirectorFrame | null
  settings: DirectorSettings['images']
  onChange: (patch: Partial<DirectorSettings['images']>) => void
}

export function ImagesControls({ frame, settings, onChange }: ImagesControlsProps) {
  const cars = frame?.cars ?? []
  const loaded = cars.filter((car) => car.carImage).length
  return (
    <div className="director-fields">
      <span className="hint">
        {frame?.sim === 'lmu' ? m.imagesLmu : cars.length > 0 ? m.imagesLoaded(loaded, cars.length) : m.imagesNone}
      </span>
      <div className="director-images-grid">
        {IMAGE_GRAPHICS.map((id) => {
          const keys = imageKeys(id)
          return (
            <div key={id} className="director-images-row">
              <span className="director-field-label">{BROADCAST_GRAPHICS.find((graphic) => graphic.id === id)?.name ?? id}</span>
              <ToggleSwitch label={m.imagesCar} checked={settings[keys.car] ?? true} onChange={(on) => onChange({ [keys.car]: on })} />
              <ToggleSwitch
                label={m.imagesHelmet}
                checked={settings[keys.helmet] ?? true}
                onChange={(on) => onChange({ [keys.helmet]: on })}
              />
            </div>
          )
        })}
      </div>
    </div>
  )
}
