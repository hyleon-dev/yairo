import { useState } from 'react'
import { DEFAULT_BROADCAST_ACCENT, type DirectorSettings } from '../../../shared/director'
import { AccentColorField } from '../../control/src/AccentColorField'

interface GraphicsLookControlsProps {
  settings: DirectorSettings['graphics']
  onChange: (patch: Partial<DirectorSettings['graphics']>) => void
}

// Mount again on a preset switch (key), so "Undo" goes back to the color of that preset.
export function GraphicsLookControls({ settings, onChange }: GraphicsLookControlsProps) {
  const [initialColor] = useState(settings.accentColor)
  return (
    <AccentColorField
      color={settings.accentColor}
      initialColor={initialColor}
      defaultColor={DEFAULT_BROADCAST_ACCENT}
      onChange={(accentColor) => onChange({ accentColor })}
    />
  )
}
