import { offsetDifference } from './calibrate'
import { parseFolder } from './folders'
import { isShipped, type Manifest, type TrackRecord, type TrackResult, type TrackStatus } from './types'

export const MAX_OFFSET_CHANGE = 0.005

export type Tag = 'new' | 'changed' | 'review' | 'medium' | 'removed'

// Used by the report and by the filters of the preview.
export function tagsOf(result: TrackResult, previousManifest: Manifest): Tag[] {
  const { previous, shape, calibration, pathHash, record } = result
  const tags: Tag[] = []
  const shipped = isShipped(result)
  if (shipped && !previous) tags.push('new')
  if (!shipped && previous) tags.push('removed')
  if (result.status === 'review') tags.push('review')
  if (shipped && calibration?.confidence === 'medium' && calibration.method !== 'legacy') tags.push('medium')
  if (previous && shape) {
    const oldHash = previousManifest[record.trackId]?.pathHash
    const redrawn = oldHash !== undefined && pathHash !== undefined && oldHash !== pathHash
    const moved = previous.direction !== shape.direction || offsetDifference(previous.offset, shape.offset) > MAX_OFFSET_CHANGE
    if (redrawn || moved || previous.path !== shape.path) tags.push('changed')
  }
  return tags
}

export function trackTitle(record: TrackRecord): string {
  const name = record.name ?? record.dirpath ?? record.folder ?? 'unknown track'
  return record.config ? `${name}, ${record.config}` : name
}

export interface RunInfo {
  requests: { downloaded: number; notModified: number; probed: number }
  freeIds: number[]
  unresolvedLocal: string[]
  warnings: string[]
  dataChanged: boolean
  manifestChanged: boolean
  dryRun: boolean
}

export interface Report {
  markdown: string
  summary: string
  json: unknown
}

export function buildReport(results: TrackResult[], previousManifest: Manifest, run: RunInfo): Report {
  const tagged = results.map((result) => ({ result, tags: tagsOf(result, previousManifest) }))
  const withTag = (tag: Tag): TrackResult[] => tagged.filter(({ tags }) => tags.includes(tag)).map(({ result }) => result)
  const byStatus: Partial<Record<TrackStatus, number>> = {}
  for (const { status } of results) byStatus[status] = (byStatus[status] ?? 0) + 1

  const overridden = results.filter(({ calibration }) => {
    const auto = calibration?.auto
    return auto && (auto.direction !== calibration.direction || offsetDifference(auto.offset, calibration.offset) > MAX_OFFSET_CHANGE)
  })
  const missingLayers = results.filter((r) => r.status === 'missing-layers')
  const unresolved = results.filter((r) => r.status === 'unresolved')
  const [added, removed, changed, review, medium] = (['new', 'removed', 'changed', 'review', 'medium'] as const).map(withTag)

  const written = run.dryRun ? ' (dry run, nothing written)' : ''
  const summary = [
    `Tracks: ${results.length} (${Object.entries(byStatus).map(([status, count]) => `${count} ${status}`).join(', ')})`,
    `Shipped: ${results.filter(isShipped).length}. New: ${added.length}, changed: ${changed.length}, removed: ${removed.length}`,
    `To check: ${review.length} review (not shipped), ${medium.length} with one direction signal`,
    `Requests: ${run.requests.downloaded} downloads, ${run.requests.notModified} not modified, ${run.requests.probed} probes`,
    `data.json ${run.dataChanged ? 'changed' : 'unchanged'}, manifest ${run.manifestChanged ? 'changed' : 'unchanged'}${written}`,
    ...(run.warnings.length > 0 ? [`Warnings: ${run.warnings.length}, see the report`] : [])
  ].join('\n')

  const sections = [
    section('New tracks', added.map(trackLine)),
    section('Removed from data.json', removed.map(trackLine)),
    section('Review, not shipped', review.map(trackLine)),
    section('Changed map or calibration', changed.map(trackLine)),
    section('Only one direction signal', medium.map(trackLine)),
    section('Overrides that differ from the measured values', overridden.map(overrideLine)),
    section('CDN folder without active.svg', missingLayers.map(trackLine)),
    section('Known ID without any map', unresolved.map(trackLine)),
    section('Free track IDs between known ones', run.freeIds.map((id) => freeIdLine(id, results))),
    section('Local configs without a track ID', localLines(run.unresolvedLocal), run.unresolvedLocal.length),
    section('Warnings', run.warnings.map((warning) => `- ${warning}`))
  ]
  const markdown = [`# Track map report\n\n${summary.split('\n').map((line) => `- ${line}`).join('\n')}`, ...sections]
    .filter(Boolean)
    .join('\n\n')

  return {
    summary,
    markdown: `${markdown}\n`,
    json: {
      ...run,
      byStatus,
      tracks: tagged.map(({ result: { record, status, calibration, pathHash, warnings }, tags }) => ({
        ...record,
        status,
        tags,
        calibration,
        pathHash,
        warnings
      }))
    }
  }
}

const section = (title: string, lines: string[], count = lines.length): string => (lines.length > 0 ? `## ${title} (${count})\n\n${lines.join('\n')}` : '')

function trackLine({ record, calibration, status, warnings }: TrackResult): string {
  const values = calibration ? `, direction ${calibration.direction}, offset ${calibration.offset}, ${calibration.method}` : ''
  const notes = warnings.length > 0 ? `. ${warnings.join('. ')}` : ''
  return `- [${record.trackId}](preview.html#track-${record.trackId}) ${trackTitle(record)} (${status}${values}, from ${record.origins.join('+')})${notes}`
}

function overrideLine({ record, calibration }: TrackResult): string {
  const { direction, offset, auto } = calibration!
  return `- [${record.trackId}](preview.html#track-${record.trackId}) ${trackTitle(record)}: override ${direction} / ${offset}, measured ${auto!.direction} / ${auto!.offset}`
}

function freeIdLine(id: number, results: TrackResult[]): string {
  const known = results.filter((r) => r.record.folder)
  const label = (result: TrackResult | undefined): string =>
    result ? `${result.record.trackId} ${parseFolder(result.record.folder!)!.slug}` : 'nothing'
  const below = known.filter((r) => r.record.trackId < id).at(-1)
  const above = known.find((r) => r.record.trackId > id)
  return `- ${id}: between ${label(below)} and ${label(above)}. Entry for manual-tracks.json: \`"${id}": { "trackName": "..." }\``
}

function localLines(dirpaths: string[]): string[] {
  if (dirpaths.length === 0) return []
  return [
    ...dirpaths.map((dirpath) => `- ${dirpath}`),
    '',
    'If these have no map, add them to `ignoreDirpaths` in manual-tracks.json:',
    '',
    '```json',
    JSON.stringify(dirpaths),
    '```'
  ]
}
