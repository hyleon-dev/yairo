import { useState } from 'react'
import { BROADCAST_GRAPHICS, IMAGE_GRAPHICS, imageKeys, type DirectorFrame, type DirectorSettings } from '../../../shared/director'
import { messages } from '../../../shared/messages'
import { ToggleSwitch } from '../../control/src/Elements'
import { DialogModal } from '../../control/src/Modals'

const m = messages.director

interface ImagesControlsProps {
  frame: DirectorFrame | null
  settings: DirectorSettings['images']
  onChange: (patch: Partial<DirectorSettings['images']>) => void
  onOpenFolder: () => void
  onClearCache: () => void
}

export function ImagesControls({ frame, settings, onChange, onOpenFolder, onClearCache }: ImagesControlsProps) {
  const [confirming, setConfirming] = useState(false)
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
      <div className="director-images-actions">
        <button type="button" className="director-small-btn" onClick={onOpenFolder}>
          {m.imagesOpenFolder}
        </button>
        <button type="button" className="director-small-btn" onClick={() => setConfirming(true)}>
          {m.imagesClear}
        </button>
      </div>
      {confirming && (
        <DialogModal
          title={m.imagesClearTitle}
          lines={[m.imagesClearMessage]}
          onClose={() => setConfirming(false)}
          actions={[
            { label: m.imagesClearCancel, variant: 'secondary', onClick: () => setConfirming(false) },
            {
              label: m.imagesClearConfirm,
              variant: 'danger',
              onClick: () => {
                setConfirming(false)
                onClearCache()
              }
            }
          ]}
        />
      )}
    </div>
  )
}
