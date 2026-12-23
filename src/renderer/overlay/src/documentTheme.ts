import type { ColorCorrectionMode } from '../../../shared/types'
import { hexToRgbTriplet } from '../../../shared/color'
import {
  COLOR_CORRECTION_FILTER_SVG_ID,
  COLOR_CORRECTION_FILTER_SVG_MARKUP,
  colorCorrectionFilterId
} from '../../../shared/colorCorrectionFilters'

// Window look for the Control Center and the overlay windows.

export function applyAccentColor(hex: string): void {
  document.documentElement.style.setProperty('--color-accent', hex)
  document.documentElement.style.setProperty('--color-accent-rgb', hexToRgbTriplet(hex))
}

export function applyColorCorrectionMode(mode: ColorCorrectionMode): void {
  if (!document.getElementById(COLOR_CORRECTION_FILTER_SVG_ID)) {
    document.body.insertAdjacentHTML('beforeend', COLOR_CORRECTION_FILTER_SVG_MARKUP)
  }
  document.documentElement.style.filter = mode === 'none' ? '' : `url(#${colorCorrectionFilterId(mode)})`
}
