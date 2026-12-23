import type { CSSProperties } from 'react'
import { hexToRgb } from '../../../shared/color'

// Small collection of styles derived from a 0xRRGGBB color value provided by
// the SDK (see sdkColorHex() in irsdkWorker.ts), one use each for
// Driver.LicColor and Driver.CarClassColor.

// Colors the Safety Rating badge (col-sr in Standings/Relative) to match
// license color provided by the SDK (Driver.LicColor).
export function licBadgeStyle(colorHex: string): CSSProperties {
  const { r, g, b } = hexToRgb(colorHex)
  return {
    color: colorHex,
    backgroundColor: `rgba(${r}, ${g}, ${b}, 0.08)`,
    borderColor: `rgba(${r}, ${g}, ${b}, 0.4)`
  }
}

// Strip at the left edge of the position column (col-pos in Standings/Relative)
// in the car class color (Driver.CarClassColor).
export function classPositionStrip(colorHex: string): CSSProperties {
  return { boxShadow: `inset 4px 0 0 ${colorHex}` }
}
