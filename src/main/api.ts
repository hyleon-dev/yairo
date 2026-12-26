import type { NumberRange, PresetState } from '../shared/types'
import { isRecord } from '../shared/utils'

// Shared parts of the HTTP APIs (director/directorApi.ts, overlaysApi.ts).

export interface ApiResponse {
  status: number
  body: unknown
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string
  ) {
    super(message)
  }
}

export function invalid(name: string, expected: string): ApiError {
  return new ApiError(400, `"${name}" must be ${expected}`)
}

export function parseBoolean(value: unknown, name: string, current: boolean): boolean {
  if (value === 'toggle') return !current
  if (typeof value !== 'boolean') throw invalid(name, 'true, false or "toggle"')
  return value
}

export function parseNumber(value: unknown, name: string, range: NumberRange | undefined, whole: boolean): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw invalid(name, 'a number')
  if (range && (value < range.min || value > range.max)) throw invalid(name, `${range.min} to ${range.max}`)
  if (whole && !Number.isInteger(value)) throw invalid(name, 'a whole number')
  return value
}

export function parseObject(value: unknown, name: string): Record<string, unknown> {
  if (!isRecord(value)) throw invalid(name, 'an object')
  return value
}

export function checkNames(body: Record<string, unknown>, names: readonly string[], prefix = ''): void {
  const unknown = Object.keys(body).find((name) => !names.includes(name))
  if (unknown !== undefined) throw new ApiError(400, `unknown field "${prefix}${unknown}", use ${names.join(', ')}`)
}

// An empty body changes nothing.
export function parseBody(text: string): Record<string, unknown> {
  if (text.trim() === '') return {}
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    throw new ApiError(400, 'the body is not valid JSON')
  }
  if (!isRecord(body)) throw new ApiError(400, 'the body must be a JSON object')
  return body
}

export function presetList({ presets, activeId }: PresetState): unknown {
  const valid = presets.filter((preset) => preset.valid)
  return {
    active: valid.find((preset) => preset.id === activeId)?.name ?? null,
    presets: valid.map(({ id, name }) => ({ id, name }))
  }
}

// By name, or by id if two presets have the same name.
export function findPresetId({ presets }: PresetState, wanted: string): string {
  const valid = presets.filter((preset) => preset.valid)
  if (valid.some((preset) => preset.id === wanted)) return wanted
  const matches = valid.filter((preset) => preset.name.toLowerCase() === wanted.toLowerCase())
  if (matches.length === 0) throw new ApiError(404, `no preset "${wanted}"`)
  if (matches.length > 1) throw new ApiError(409, `more than one preset "${wanted}", use its id`)
  return matches[0].id
}

// Runs the handler for paths below the prefix. null = other path.
export function handleApi(url: URL, prefix: string, handler: (parts: string[]) => unknown): ApiResponse | null {
  if (url.pathname !== prefix && !url.pathname.startsWith(`${prefix}/`)) return null
  try {
    let parts: string[]
    try {
      parts = url.pathname.slice(prefix.length).split('/').filter(Boolean).map(decodeURIComponent)
    } catch {
      throw new ApiError(400, 'invalid URL')
    }
    return { status: 200, body: handler(parts) }
  } catch (error) {
    if (error instanceof ApiError) return { status: error.status, body: { ok: false, error: error.message } }
    throw error
  }
}
