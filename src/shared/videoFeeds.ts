import { OVERLAY_SERVER_PORT } from './types'
import { isRecord } from './utils'

// Webcam page of a driver for the "Video Feed" graphic, saved in the director preset.
export interface VideoFeed {
  // iRacing customer ID. LMU: driverIdFromName().
  driverId: number
  // Name in the sim when the driver was added. Empty if only the ID was entered.
  simName: string
  // Shown instead of the name of the sim. Empty = name of the sim.
  name: string
  // Empty = not entered yet.
  url: string
}

export type EmbedCheck = 'ok' | 'blocked' | 'unreachable'

export const VIDEO_FEED_NAME_MAX_LENGTH = 60
export const VIDEO_FEED_URL_MAX_LENGTH = 2000
export const VIDEO_FEEDS_MAX = 100

// Any http(s) page. Without a scheme https is added. null = not usable as a page address.
export function normalizeFeedUrl(text: string): string | null {
  const trimmed = text.trim()
  if (trimmed === '') return ''
  const withScheme = /^[a-z][a-z\d+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const url = new URL(withScheme)
    const valid = (url.protocol === 'https:' || url.protocol === 'http:') && url.href.length <= VIDEO_FEED_URL_MAX_LENGTH
    return valid ? url.href : null
  } catch {
    return null
  }
}

// Customer ID typed by hand, null if it is none.
export function parseCustomerId(text: string): number | null {
  const trimmed = text.trim()
  return /^\d{1,10}$/.test(trimmed) && Number(trimmed) > 0 ? Number(trimmed) : null
}

function cleanName(value: unknown): string {
  return typeof value === 'string' ? value.trim().slice(0, VIDEO_FEED_NAME_MAX_LENGTH) : ''
}

// Own preset entry, but it can be imported. Drops wrong entries, the first entry of a driver wins.
export function sanitizeVideoFeeds(value: unknown): VideoFeed[] {
  if (!Array.isArray(value)) return []
  const result: VideoFeed[] = []
  for (const entry of value) {
    if (result.length >= VIDEO_FEEDS_MAX) break
    if (!isRecord(entry) || !Number.isSafeInteger(entry.driverId) || entry.driverId === 0) continue
    const driverId = entry.driverId as number
    if (result.some((feed) => feed.driverId === driverId)) continue
    result.push({
      driverId,
      simName: cleanName(entry.simName),
      name: cleanName(entry.name),
      url: typeof entry.url === 'string' ? (normalizeFeedUrl(entry.url) ?? '') : ''
    })
  }
  return result
}

export function videoFeedOf(feeds: VideoFeed[], driverId: number | null): VideoFeed | null {
  if (driverId === null) return null
  return feeds.find((feed) => feed.driverId === driverId && feed.url !== '') ?? null
}

const PAGE_SOURCES = ['*', 'http:', 'http://127.0.0.1:*', `http://127.0.0.1:${OVERLAY_SERVER_PORT}`]

// True if the response headers of a page stop browsers from showing it inside our graphic.
// frame-ancestors replaces X-Frame-Options when both are sent.
export function isEmbeddingBlocked(frameOptions: string | null, contentSecurityPolicy: string | null): boolean {
  const ancestors = (contentSecurityPolicy ?? '')
    .split(/[;,]/)
    .map((directive) => directive.trim().toLowerCase().split(/\s+/))
    .filter(([name]) => name === 'frame-ancestors')
  if (ancestors.length > 0) {
    return ancestors.some(([, ...sources]) => !sources.some((source) => PAGE_SOURCES.includes(source)))
  }
  return /\b(deny|sameorigin)\b/i.test(frameOptions ?? '')
}
