import fs from 'node:fs'
import path from 'node:path'
import { dirpathFromTrackName, normalizeDirpath, parseCdnUrl, parseFolder, slugFromDirpath } from './folders'
import type { ManualFile, ManualTrack, Origin, OverrideFile, TrackRecord } from './types'

export function readJson<T>(file: string): T | undefined {
  if (!fs.existsSync(file)) return undefined
  return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as T
}

export interface SourceResult {
  records: TrackRecord[]
  warnings: string[]
}

// UTF-8 text that was decoded as Latin-1 before it was saved.
export function repairMojibake(text: string): string {
  if (!/Ã|Â/.test(text)) return text
  const repaired = Buffer.from(text, 'latin1').toString('utf8')
  return repaired.includes('\uFFFD') ? text : repaired
}

// --- Community indexes ---

interface MeowmachineIndex {
  tracks: {
    track_name?: string
    configurations?: { track_id: number; track_dirpath?: string; svg_folder_url?: string; config_name?: string }[]
  }[]
}

export function parseMeowmachineIndex(text: string): SourceResult {
  const index = JSON.parse(text.replace(/^\uFEFF/, '')) as MeowmachineIndex
  const result: SourceResult = { records: [], warnings: [] }
  for (const track of index.tracks) {
    for (const config of track.configurations ?? []) {
      const folder = parseCdnUrl(config.svg_folder_url ?? '', config.track_id)
      if (!folder) {
        result.warnings.push(`meowmachine index: unusable folder for track ${config.track_id}`)
        continue
      }
      result.records.push({
        trackId: config.track_id,
        folder,
        origins: ['meowmachine'],
        ...(track.track_name ? { name: repairMojibake(track.track_name) } : {}),
        ...(config.config_name ? { config: repairMojibake(config.config_name) } : {}),
        ...(config.track_dirpath ? { dirpath: normalizeDirpath(config.track_dirpath) } : {})
      })
    }
  }
  return result
}

export function parseApexIndex(text: string): SourceResult {
  const index = JSON.parse(text.replace(/^\uFEFF/, '')) as Record<string, { track_map?: string }>
  const result: SourceResult = { records: [], warnings: [] }
  for (const [id, entry] of Object.entries(index)) {
    const folder = parseCdnUrl(entry.track_map ?? '', Number(id))
    if (folder) result.records.push({ trackId: Number(id), folder, origins: ['apex'] })
    else result.warnings.push(`apex index: unusable folder for track ${id}`)
  }
  return result
}

// --- Hand-maintained files ---

export interface ManualRecord extends TrackRecord {
  // Known path in the sim, but the CDN family is still open.
  slug?: string
  family?: string
}

export interface ManualResult {
  file: ManualFile
  records: ManualRecord[]
  warnings: string[]
}

export function parseManualFile(file: Partial<ManualFile>): ManualResult {
  const complete: ManualFile = {
    ...file,
    tracks: file.tracks ?? {},
    hints: file.hints ?? [],
    ignoreDirpaths: file.ignoreDirpaths ?? []
  }
  const result: ManualResult = { file: complete, records: [], warnings: [] }
  for (const [id, entry] of Object.entries(complete.tracks)) {
    const record = parseManualTrack(id, entry)
    if (typeof record === 'string') result.warnings.push(`manual-tracks.json: ${id}: ${record}`)
    else result.records.push(record)
  }
  return result
}

function parseManualTrack(id: string, entry: ManualTrack): ManualRecord | string {
  const trackId = Number(id)
  if (!/^\d+$/.test(id)) return 'the key is not a track ID'
  const record: ManualRecord = { trackId, origins: ['manual'] }
  if (entry.name) record.name = entry.name
  if (entry.config) record.config = entry.config
  if (entry.exclude) record.excluded = true

  const dirpath = entry.dirpath ? normalizeDirpath(entry.dirpath) : entry.trackName && dirpathFromTrackName(entry.trackName)
  if (dirpath) record.dirpath = dirpath

  if (entry.folder || entry.url) {
    const folder = entry.url ? parseCdnUrl(entry.url, trackId) : entry.folder
    if (!folder || parseFolder(folder)?.trackId !== trackId) return 'folder or url is not valid for this track ID'
    record.folder = folder
  } else if (dirpath) {
    record.slug = slugFromDirpath(dirpath)
    if (entry.family) record.family = entry.family
  } else if (!entry.exclude) {
    return 'needs one of folder, url, dirpath or trackName'
  }
  return record
}

export function parseOverrideFile(file: Partial<OverrideFile>): { file: OverrideFile; warnings: string[] } {
  const warnings: string[] = []
  const tracks: OverrideFile['tracks'] = {}
  for (const [id, entry] of Object.entries(file.tracks ?? {})) {
    const validDirection = entry.direction === undefined || entry.direction === 1 || entry.direction === -1
    const validOffset = entry.offset === undefined || (entry.offset >= 0 && entry.offset <= 1)
    if (validDirection && validOffset) tracks[id] = entry
    else warnings.push(`calibration-overrides.json: ${id}: direction must be 1 or -1, offset must be 0 to 1`)
  }
  return { file: { ...file, tracks }, warnings }
}

// Hand-maintained files stay easy to edit, so they are written with indentation.
export function writeHandFile(file: string, content: ManualFile | OverrideFile): void {
  const tracks = Object.fromEntries(Object.entries(content.tracks).sort(([a], [b]) => Number(a) - Number(b)))
  fs.writeFileSync(file, `${JSON.stringify({ ...content, tracks }, null, 2)}\n`, 'utf8')
}

// --- Local iRacing installation ---

const DEFAULT_IRACING_DIR = 'C:\\Program Files (x86)\\iRacing'

export function findTracksDir(assetsDir: string, argument?: string): string | null {
  const configured = readJson<{ iracingDir?: string }>(path.join(assetsDir, 'local-config.json'))?.iracingDir
  const root = argument ?? process.env.IRACING_DIR ?? configured ?? DEFAULT_IRACING_DIR
  const tracks = path.join(root, 'tracks')
  return fs.existsSync(tracks) ? tracks : null
}

// A config is a folder X with X.dat in it and no config below it.
export function scanLocalConfigs(tracksDir: string): string[] {
  const walk = (relative: string): string[] => {
    const entries = fs.readdirSync(path.join(tracksDir, relative), { withFileTypes: true })
    const below = entries.filter((e) => e.isDirectory()).flatMap((e) => walk(relative ? `${relative}/${e.name}` : e.name))
    if (below.length > 0 || !relative) return below
    const dat = `${path.basename(relative)}.dat`.toLowerCase()
    return entries.some((e) => e.isFile() && e.name.toLowerCase() === dat) ? [normalizeDirpath(relative)] : []
  }
  return walk('').sort()
}

// --- Old iRaceHUD files, the only source for retired tracks ---

export interface LegacyTrack {
  name?: string
  config?: string
  activePath?: string
  startFinishSvg?: string
}

export function loadLegacyTracks(assetsDir: string): Record<string, LegacyTrack> {
  interface Info {
    trackName?: string
    configName?: string
    activePath?: string
  }
  const info = readJson<Record<string, Info>>(path.join(assetsDir, 'track_info.json')) ?? {}
  return Object.fromEntries(
    Object.entries(info).map(([id, track]) => {
      const marker = path.join(assetsDir, 'start_finish', `${id}.svg`)
      return [
        id,
        {
          name: track.trackName,
          config: track.configName,
          activePath: track.activePath,
          startFinishSvg: fs.existsSync(marker) ? fs.readFileSync(marker, 'utf8') : undefined
        }
      ]
    })
  )
}

const ORIGIN_ORDER: Origin[] = ['manual', 'sdk', 'meowmachine', 'apex', 'local', 'probe', 'legacy']
export const sortOrigins = (origins: Iterable<Origin>): Origin[] => {
  const present = new Set(origins)
  return ORIGIN_ORDER.filter((origin) => present.has(origin))
}
