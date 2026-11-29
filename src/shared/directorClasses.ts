import {
  CLASS_CONFIG_MAX_ENTRIES,
  CLASS_NAME_MAX_LENGTH,
  type DirectorClassConfig,
  type DirectorFrame
} from './director'

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

// Keeps only valid entries. Names are not trimmed here, so typing a space in the window is not lost.
export function sanitizeClassConfig(value: unknown): DirectorClassConfig {
  if (!isRecord(value)) return { order: [], names: {} }
  const order = Array.isArray(value.order)
    ? [...new Set(value.order.filter((entry): entry is string => typeof entry === 'string' && entry !== ''))]
    : []
  const names = isRecord(value.names)
    ? Object.entries(value.names)
        .filter((entry): entry is [string, string] => typeof entry[1] === 'string' && entry[0] !== '')
        .slice(0, CLASS_CONFIG_MAX_ENTRIES)
        .map(([simName, name]) => [simName, name.slice(0, CLASS_NAME_MAX_LENGTH)])
    : []
  return { order: order.slice(0, CLASS_CONFIG_MAX_ENTRIES), names: Object.fromEntries(names) }
}

function shownName(config: DirectorClassConfig, simName: string): string {
  return config.names[simName]?.trim() || simName
}

// Sorts and renames the classes. Unlisted classes keep their order (strongest first) behind the listed ones.
// Cars get the new class name too, so events and all graphics use it.
export function applyClassConfig(frame: DirectorFrame, config: DirectorClassConfig): DirectorFrame {
  if (config.order.length === 0 && Object.keys(config.names).length === 0) return frame
  const rank = (simName: string) => {
    const index = config.order.indexOf(simName)
    return index < 0 ? config.order.length : index
  }
  const classes = frame.classes
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => rank(a.entry.simName) - rank(b.entry.simName) || a.index - b.index)
    .map(({ entry }) => ({ ...entry, className: shownName(config, entry.simName) }))
  const names = new Map(classes.map((entry) => [entry.classId, entry.className]))
  const cars = frame.cars.map((car) => ({ ...car, className: names.get(car.classId) ?? car.className }))
  return { ...frame, classes, cars }
}

// New order after moving one class of the session up or down.
// Saved classes that are not in the session keep their place after the session classes.
export function moveClass(config: DirectorClassConfig, sessionOrder: string[], simName: string, delta: -1 | 1): string[] {
  const order = [...sessionOrder]
  const from = order.indexOf(simName)
  const to = from + delta
  if (from < 0 || to < 0 || to >= order.length) return config.order
  ;[order[from], order[to]] = [order[to], order[from]]
  return [...order, ...config.order.filter((entry) => !order.includes(entry))]
}
