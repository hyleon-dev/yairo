import { useEffect, useId } from 'react'
import type { ColorCorrectionMode } from '../../../shared/types'
import { messages } from '../../../shared/messages'
import { Dropdown } from './Dropdown'

const m = messages.options
const mControl = messages.control

interface Props {
  accentColor: string
  colorCorrectionMode: ColorCorrectionMode
  onEditAccentColor: () => void
  onColorCorrectionModeChange: (mode: ColorCorrectionMode) => void
  onCenterOverlays: () => void
  onClose: () => void
}

export function OptionsModal({
  accentColor,
  colorCorrectionMode,
  onEditAccentColor,
  onColorCorrectionModeChange,
  onCenterOverlays,
  onClose
}: Props) {
  const titleId = useId()

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onClose])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal dialog-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={titleId}>{m.title}</h3>

        <div className="options-row">
          <span>{m.accentColor}</span>
          <button type="button" className="accent-color-btn secondary-btn options-control" onClick={onEditAccentColor}>
            <span className="accent-color-swatch" style={{ background: accentColor }} />
            {accentColor.toUpperCase()}
          </button>
        </div>

        <div className="options-row">
          <span>{m.colorCorrection}</span>
          <Dropdown
            className="options-control"
            ariaLabel={m.colorCorrection}
            value={colorCorrectionMode}
            options={(Object.keys(mControl.colorCorrectionOptions) as ColorCorrectionMode[]).map((mode) => ({
              value: mode,
              label: mControl.colorCorrectionOptions[mode]
            }))}
            onChange={(mode) => onColorCorrectionModeChange(mode as ColorCorrectionMode)}
          />
        </div>

        <div className="options-row">
          <span>{m.overlayPositions}</span>
          <button type="button" className="secondary-btn options-control" onClick={onCenterOverlays}>
            {messages.presets.centerBtn}
          </button>
        </div>

        <div className="dialog-modal-actions">
          <button type="button" autoFocus onClick={onClose}>
            {m.close}
          </button>
        </div>
      </div>
    </div>
  )
}
