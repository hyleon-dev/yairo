import { useState } from 'react'
import type { AnyOverlaySettings, ColorCorrectionMode, SimulatorId } from '../../../shared/types'
import { messages } from '../../../shared/messages'
import { Dropdown } from './Dropdown'
import { ModalShell } from './Modals'
import { AccentColorField } from './AccentColorField'
import { OverlayPreview } from './OverlayPreview'

const m = messages.options
const mControl = messages.control

interface Props {
  accentColor: string
  colorCorrectionMode: ColorCorrectionMode
  simulator: SimulatorId
  // Shown in the preview, the accent marks position, player row and border there.
  relativeSettings: AnyOverlaySettings | undefined
  targetLapTimeSec: number
  onAccentColorChange: (hex: string) => void
  onColorCorrectionModeChange: (mode: ColorCorrectionMode) => void
  onCenterOverlays: () => void
  onClose: () => void
}

export function OptionsModal({
  accentColor,
  colorCorrectionMode,
  simulator,
  relativeSettings,
  targetLapTimeSec,
  onAccentColorChange,
  onColorCorrectionModeChange,
  onCenterOverlays,
  onClose
}: Props) {
  const [initialColor] = useState(accentColor)

  return (
    <ModalShell title={m.title} closeLabel={m.close} className="cc-options" onClose={onClose}>
      <div className="modal-shell-body cc-options-body">
        {relativeSettings && (
          <OverlayPreview
            overlayId="relative"
            settings={{ ...relativeSettings, scale: 1 }}
            simulator={simulator}
            targetLapTimeSec={targetLapTimeSec}
            compact
          />
        )}

        <section className="cc-group">
          <h3 className="cc-group-title">{m.groupAppearance}</h3>
          <AccentColorField color={accentColor} initialColor={initialColor} onChange={onAccentColorChange} />
          <div className="cc-option">
            <span className="cc-option-label">
              {m.colorCorrection}
              <span className="cc-option-hint">{m.colorCorrectionHint}</span>
            </span>
            <Dropdown
              className="cc-option-control"
              ariaLabel={m.colorCorrection}
              value={colorCorrectionMode}
              options={(Object.keys(mControl.colorCorrectionOptions) as ColorCorrectionMode[]).map((mode) => ({
                value: mode,
                label: mControl.colorCorrectionOptions[mode]
              }))}
              onChange={(mode) => onColorCorrectionModeChange(mode as ColorCorrectionMode)}
            />
          </div>
        </section>

        <section className="cc-group">
          <h3 className="cc-group-title">{m.groupOverlays}</h3>
          <div className="cc-option">
            <span className="cc-option-label">{m.overlayPositions}</span>
            <button type="button" className="secondary-btn cc-option-control" onClick={onCenterOverlays}>
              {messages.presets.centerBtn}
            </button>
          </div>
        </section>
      </div>
    </ModalShell>
  )
}
