// OBS control over obs-websocket v5 (obs-control.md).

export const OBS_DEFAULT_PORT = 4455

export interface ObsConnectionConfig {
  enabled: boolean
  host: string
  port: number
}

export const DEFAULT_OBS_CONNECTION: ObsConnectionConfig = { enabled: false, host: '127.0.0.1', port: OBS_DEFAULT_PORT }

export type ObsConnectionState = 'off' | 'connecting' | 'connected' | 'error'

export interface ObsStatus extends ObsConnectionConfig {
  // The password itself never leaves the main process.
  hasPassword: boolean
  state: ObsConnectionState
  error: string | null
  scenes: string[]
  transitions: string[]
  currentScene: string | null
  streaming: boolean
  recording: boolean
  // Result scene waits for a click (mode "suggest").
  resultSuggested: boolean
}

// null = keep the saved password, '' = remove it.
export interface ObsConnectionUpdate extends ObsConnectionConfig {
  password: string | null
}

export function sanitizeObsConnection(value: unknown): ObsConnectionConfig {
  const raw = (value && typeof value === 'object' ? value : {}) as Partial<ObsConnectionConfig>
  const port = Number(raw.port)
  return {
    enabled: raw.enabled === true,
    host: typeof raw.host === 'string' && raw.host.trim() !== '' ? raw.host.trim() : DEFAULT_OBS_CONNECTION.host,
    port: Number.isInteger(port) && port > 0 && port < 65536 ? port : OBS_DEFAULT_PORT
  }
}

// Null for an address that cannot work, e.g. "my pc". IPv6 works with and without brackets.
export function obsUrl(host: string, port: number): string | null {
  if (/[\s/\\?#@]/.test(host)) return null
  const name = host.includes(':') && !host.startsWith('[') ? `[${host}]` : host
  try {
    const url = new URL(`ws://${name}:${port}`)
    return url.hostname === '' ? null : `ws://${name}:${port}`
  } catch {
    return null
  }
}

export function parseSceneList(value: string): string[] {
  return value.split('\n').filter((name) => name !== '')
}

export function formatSceneList(names: string[]): string {
  return names.join('\n')
}

// Button scenes in OBS order. Saved names that OBS does not list are left out.
export function buttonScenes(scenes: string[], setting: string): string[] {
  const chosen = new Set(parseSceneList(setting))
  return chosen.size === 0 ? scenes : scenes.filter((scene) => chosen.has(scene))
}
