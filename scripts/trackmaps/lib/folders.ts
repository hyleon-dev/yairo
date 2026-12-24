export const CDN_HOST = 'members-assets.iracing.com'
export const CDN_BASE = `https://${CDN_HOST}/public/track-maps`

export type Layer = 'active' | 'start-finish' | 'turns'

const FOLDER_PATTERN = /^(tracks_[a-z0-9_]+)\/(\d+)-([a-z0-9]+(?:-[a-z0-9]+)*)$/

export interface FolderParts {
  family: string
  trackId: number
  slug: string
}

export function parseFolder(folder: string): FolderParts | null {
  const match = FOLDER_PATTERN.exec(folder)
  if (!match) return null
  return { family: match[1], trackId: Number(match[2]), slug: match[3] }
}

// Accepts the folder URL or the URL of a layer in it. Anything else gives null.
export function parseCdnUrl(url: string, expectedId?: number): string | null {
  const prefix = `${CDN_BASE}/`
  if (!url.startsWith(prefix)) return null
  const folder = url.slice(prefix.length).replace(/\/(?:[a-z-]+\.svg)?$/, '')
  const parts = parseFolder(folder)
  if (!parts || (expectedId !== undefined && parts.trackId !== expectedId)) return null
  return folder
}

export function folderToUrl(folder: string, layer: Layer): string {
  return `${CDN_BASE}/${folder}/${layer}.svg`
}

export function normalizeDirpath(dirpath: string): string {
  return dirpath.trim().replace(/\\/g, '/').replace(/^\/+|\/+$/g, '').toLowerCase()
}

export function slugFromDirpath(dirpath: string): string {
  return normalizeDirpath(dirpath).replace(/\//g, '-')
}

// The SDK writes the track path with spaces, e.g. 'lemans full'.
export function dirpathFromTrackName(trackName: string): string {
  return trackName.trim().toLowerCase().replace(/\s+/g, '/')
}

export function slugFromTrackName(trackName: string): string {
  return slugFromDirpath(dirpathFromTrackName(trackName))
}

export function deriveFamilies(slug: string, knownFamilies: Iterable<string> = []): string[] {
  const [first, second] = slug.split('-')
  const base = `tracks_${first}`
  const related = [...new Set(knownFamilies)].filter((f) => f.startsWith(`${base}_`)).sort()
  return [...new Set([base, ...related, ...(second ? [`${base}_${second}`] : [])])]
}

export function deriveFolderCandidates(options: {
  trackId: number
  slug: string
  family?: string
  knownFamilies?: Iterable<string>
}): string[] {
  const families = options.family ? [options.family] : deriveFamilies(options.slug, options.knownFamilies)
  return families.map((family) => `${family}/${options.trackId}-${options.slug}`)
}
