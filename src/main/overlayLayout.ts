import type { OverlayConfig } from '../shared/types'

export const DEFAULT_OVERLAYS: OverlayConfig[] = [
  {
    id: 'telemetry',
    name: 'Telemetry',
    enabled: true,
    bounds: { x: 100, y: 100, width: 320, height: 150 }
  },
  {
    id: 'fuel',
    name: 'Fuel',
    enabled: false,
    bounds: { x: 650, y: 100, width: 180, height: 100 }
  },
  {
    id: 'lap-timer',
    name: 'Lap Timer',
    enabled: false,
    bounds: { x: 100, y: 320, width: 220, height: 170 }
  },
  {
    id: 'incidents',
    name: 'Incidents',
    enabled: false,
    bounds: { x: 100, y: 500, width: 220, height: 110 }
  },
  {
    id: 'standings',
    name: 'Standings',
    enabled: false,
    bounds: { x: 400, y: 320, width: 360, height: 460 }
  },
  {
    id: 'relative',
    name: 'Relative',
    enabled: false,
    bounds: { x: 780, y: 320, width: 300, height: 260 }
  },
  {
    id: 'trackmap',
    name: 'Track Map',
    enabled: false,
    bounds: { x: 780, y: 600, width: 360, height: 202 }
  },
  {
    id: 'tires',
    name: 'Tires',
    enabled: false,
    bounds: { x: 100, y: 650, width: 220, height: 200 }
  },
  {
    id: 'flags',
    name: 'Flags',
    enabled: false,
    bounds: { x: 1000, y: 100, width: 200, height: 200 }
  },
  {
    id: 'delta-bar',
    name: 'Delta Bar',
    enabled: false,
    bounds: { x: 960, y: 10, width: 280, height: 50 }
  },
  {
    id: 'damage',
    name: 'Damage',
    enabled: false,
    bounds: { x: 1220, y: 100, width: 160, height: 220 }
  }
]

// Merges saved overlays into DEFAULT_OVERLAYS by id, not by replacing the whole array.
// This way a newly added overlay still appears in older files.
export function mergeOverlays(saved: Partial<OverlayConfig>[] | undefined): OverlayConfig[] {
  const savedById = new Map((saved ?? []).map((o) => [o.id, o]))
  return DEFAULT_OVERLAYS.map((def) => {
    const existing = savedById.get(def.id)
    return existing ? { ...def, ...existing, name: def.name } : def
  })
}
