/**
 * Pure hex/RGB helpers for the accent color picker (Control Center). No DOM
 * access here so this can be included by both the main process and renderer
 * tsconfig projects.
 */

export interface RgbColor {
  r: number
  g: number
  b: number
}

const HEX_RE = /^#?([0-9a-f]{6})$/i

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value)
}

export function hexToRgb(hex: string): RgbColor {
  const match = HEX_RE.exec(hex)
  if (!match) return { r: 0, g: 0, b: 0 }
  const int = parseInt(match[1], 16)
  return { r: (int >> 16) & 255, g: (int >> 8) & 255, b: int & 255 }
}

export function rgbToHex({ r, g, b }: RgbColor): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)))
  return `#${[clamp(r), clamp(g), clamp(b)].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

// "r, g, b" form, for CSS custom properties consumed as rgba(var(--x-rgb), a).
export function hexToRgbTriplet(hex: string): string {
  const { r, g, b } = hexToRgb(hex)
  return `${r}, ${g}, ${b}`
}

function relativeLuminance(hex: string): number {
  const linear = (v: number) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }
  const { r, g, b } = hexToRgb(hex)
  return 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b)
}

// Picks the text color with the higher WCAG contrast on the given background.
export function readableTextOn(hex: string, dark: string, light: string): string {
  const bg = relativeLuminance(hex)
  const contrast = (fg: number) => (Math.max(bg, fg) + 0.05) / (Math.min(bg, fg) + 0.05)
  return contrast(relativeLuminance(dark)) >= contrast(relativeLuminance(light)) ? dark : light
}
