import { useState } from 'react'
import { HexColorInput, HexColorPicker } from 'react-colorful'
import { ChevronDown } from 'lucide-react'
import { DEFAULT_ACCENT_COLOR } from '../../../shared/types'
import { hexToRgb, rgbToHex, type RgbColor } from '../../../shared/color'
import { messages } from '../../../shared/messages'
import { NumberInput } from './Elements'

const m = messages.accentColor

interface Props {
  color: string
  // Color when the options were opened, for "Undo".
  initialColor: string
  defaultColor?: string
  onChange: (hex: string) => void
}

// Setting row that opens in place. Every change applies and saves right away.
export function AccentColorField({ color, initialColor, defaultColor = DEFAULT_ACCENT_COLOR, onChange }: Props) {
  const [open, setOpen] = useState(false)
  const rgb = hexToRgb(color)
  const applyRgb = (patch: Partial<RgbColor>) => onChange(rgbToHex({ ...rgb, ...patch }))

  return (
    <div className={`cc-color${open ? ' open' : ''}`}>
      <div className="cc-option">
        <span className="cc-option-label">{m.title}</span>
        <button
          type="button"
          className="secondary-btn cc-option-control cc-color-trigger"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          <span className="cc-color-swatch" style={{ background: color }} />
          <span className="cc-color-hex">{color.toUpperCase()}</span>
          <ChevronDown className="cc-color-chevron" />
        </button>
      </div>

      {open && (
        <div className="cc-color-editor">
          <HexColorPicker color={color} onChange={onChange} />
          <div className="cc-color-values">
            {(['r', 'g', 'b'] as const).map((channel) => (
              <label key={channel} className="cc-field">
                <span className="cc-field-label">{channel.toUpperCase()}</span>
                <NumberInput value={rgb[channel]} min={0} max={255} onChange={(v) => applyRgb({ [channel]: v })} />
              </label>
            ))}
            <label className="cc-field cc-color-hex-field">
              <span className="cc-field-label">{m.hexLabel}</span>
              <HexColorInput color={color} onChange={onChange} prefixed />
            </label>
          </div>
          <div className="cc-color-actions">
            <button
              type="button"
              className="text-btn"
              disabled={color.toLowerCase() === initialColor.toLowerCase()}
              onClick={() => onChange(initialColor)}
            >
              {m.undo}
            </button>
            <button
              type="button"
              className="text-btn"
              disabled={color.toLowerCase() === defaultColor}
              onClick={() => onChange(defaultColor)}
            >
              {m.resetToDefault}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
