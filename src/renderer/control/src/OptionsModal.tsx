import { useState } from 'react'
import { UPDATE_MODES, type AnyOverlaySettings, type ColorCorrectionMode, type SimulatorId, type UpdateMode } from '../../../shared/types'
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
  updateMode: UpdateMode
  simulator: SimulatorId
  // Shown in the preview, the accent marks position, player row and border there.
  relativeSettings: AnyOverlaySettings | undefined
  targetLapTimeSec: number
  onAccentColorChange: (hex: string) => void
  onColorCorrectionModeChange: (mode: ColorCorrectionMode) => void
  onUpdateModeChange: (mode: UpdateMode) => void
  onCenterOverlays: () => void
  onClose: () => void
}

export function OptionsModal({
  accentColor,
  colorCorrectionMode,
  updateMode,
  simulator,
  relativeSettings,
  targetLapTimeSec,
  onAccentColorChange,
  onColorCorrectionModeChange,
  onUpdateModeChange,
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
            <span className="cc-option-label">
              {m.updateMode}
              <span className="cc-option-hint">{m.updateModeHint}</span>
            </span>
            <Dropdown
              className="cc-option-control"
              ariaLabel={m.updateMode}
              value={updateMode}
              options={UPDATE_MODES.map((mode) => ({ value: mode, label: m.updateModeOptions[mode] }))}
              onChange={(mode) => onUpdateModeChange(mode as UpdateMode)}
            />
          </div>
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
