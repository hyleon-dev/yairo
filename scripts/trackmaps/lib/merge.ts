import { calibrate } from './calibrate'
import type { TrackLayers } from './cdn'
import { figureEightLap } from './figureEight'
import { computeFit } from './fit'
import { parseFolder, slugFromDirpath } from './folders'
import { ribbonCenterLine } from './ribbon'
import { sortOrigins, type LegacyTrack, type ManualRecord } from './sources'
import { activePathWarnings, collectShapes, extractActivePath, extractOutline, firstLoop, parseSvg, parseTurnLabels, pathHash, sanitizeStartFinishMarkup, wrapSvg } from './svg'
import type {
  CalibrationOverride,
  Manifest,
  ManifestEntry,
  Origin,
  TrackMapData,
  TrackMapShape,
  TrackRecord,
  TrackResult,
  TurnLabel
} from './types'

export interface Sources {
  manual: ManualRecord[]
  sdk: ManualRecord[]
  meowmachine: TrackRecord[]
  apex: TrackRecord[]
  // Folders found by earlier probes.
  probeHits: Record<string, string>
  localDirpaths: string[]
  legacy: Record<string, LegacyTrack>
  manifest: Manifest
  data: TrackMapData
}

export type MergedRecord = ManualRecord

export function mergeSources(sources: Sources): { records: Map<number, MergedRecord>; warnings: string[] } {
  const warnings: string[] = []
  const byId = (records: ManualRecord[]): Map<number, ManualRecord> => new Map(records.map((r) => [r.trackId, r]))
  const manual = byId(sources.manual)
  const sdk = byId(sources.sdk)
  const meowmachine = byId(sources.meowmachine)
  const apex = byId(sources.apex)
  const localBySlug = new Map(sources.localDirpaths.map((dirpath) => [slugFromDirpath(dirpath), dirpath]))

  const ids = new Set<number>([
    ...[manual, sdk, meowmachine, apex].flatMap((map) => [...map.keys()]),
    ...[sources.probeHits, sources.legacy, sources.manifest, sources.data].flatMap((map) => Object.keys(map).map(Number))
  ])

  const records = new Map<number, MergedRecord>()
  for (const trackId of [...ids].sort((a, b) => a - b)) {
    const row: ManifestEntry | undefined = sources.manifest[trackId]
    const old = sources.legacy[trackId]
    const hand = [manual.get(trackId), sdk.get(trackId)].filter((r) => r !== undefined)
    const indexed = [meowmachine.get(trackId), apex.get(trackId)].filter((r) => r !== undefined)

    const indexFolders = new Set(indexed.map((r) => r.folder))
    if (indexFolders.size > 1) warnings.push(`track ${trackId}: the indexes disagree: ${[...indexFolders].join(', ')}`)
    const knownFolder = indexed[0]?.folder ?? sources.probeHits[trackId] ?? row?.folder

    // Hand-maintained entries and the SDK win. A path without a CDN folder is resolved later.
    const located = hand.find((r) => r.folder ?? r.slug)
    const sameSlug = located?.slug !== undefined && !located.family && knownFolder && parseFolder(knownFolder)?.slug === located.slug
    const folder = located && !sameSlug ? located.folder : knownFolder
    const open = located && !sameSlug && !located.folder ? { slug: located.slug, family: located.family } : {}

    const named = [...hand, row, old, ...indexed].find((r) => r?.name)
    const slug = folder ? parseFolder(folder)?.slug : located?.slug
    const local = slug ? localBySlug.get(slug) : undefined
    const origins: Origin[] = [
      ...hand.flatMap((r) => r.origins),
      ...indexed.flatMap((r) => r.origins),
      ...(local ? (['local'] as const) : []),
      ...(sources.probeHits[trackId] ? (['probe'] as const) : []),
      ...(old || (!folder && sources.data[trackId]) ? (['legacy'] as const) : []),
      // Sources that are not available in this run, e.g. on another computer.
      ...(row && row.folder === folder ? row.origins : [])
    ]
    records.set(trackId, {
      trackId,
      origins: sortOrigins(origins),
      ...(named?.name ? { name: named.name } : {}),
      ...(named?.config ? { config: named.config } : {}),
      ...pick('dirpath', located?.dirpath ?? local ?? indexed.find((r) => r.dirpath)?.dirpath ?? row?.dirpath),
      ...(folder ? { folder } : {}),
      ...open,
      ...(hand.some((r) => r.excluded) ? { excluded: true } : {})
    })
  }
  return { records, warnings }
}

const pick = <K extends string>(key: K, value: string | undefined): Partial<Record<K, string>> =>
  value ? ({ [key]: value } as Record<K, string>) : {}

export interface TrackInput {
  record: TrackRecord
  layers?: TrackLayers
  override?: CalibrationOverride
  previous?: TrackMapShape
  previousRow?: ManifestEntry
  legacy?: LegacyTrack
}

export function processTrack(input: TrackInput): TrackResult {
  const result = input.record.folder ? processCdnTrack(input) : processLegacyTrack(input)
  return input.record.excluded ? { ...result, status: 'excluded' } : result
}

interface Drawing {
  activePath: string
  outline?: string
  markup?: string
  turns: TurnLabel[]
  warnings: string[]
}

function processCdnTrack(input: TrackInput): TrackResult {
  const { layers, previous, previousRow } = input
  const active = layers?.svg.active
  const activePath = active ? extractActivePath(active) : null
  if (!active || !activePath) {
    return {
      ...base(input),
      status: 'missing-layers',
      shape: previous,
      pathHash: previousRow?.pathHash,
      calibration: carriedCalibration(input),
      warnings: active ? ['active.svg has no usable path'] : []
    }
  }
  const warnings = activePathWarnings(active)
  const marker = layers.svg['start-finish']
  const sanitized = marker ? sanitizeStartFinishMarkup(marker) : undefined
  return draw(input, {
    activePath,
    outline: extractOutline(active) ?? undefined,
    markup: sanitized?.markup,
    turns: layers.svg.turns ? parseTurnLabels(layers.svg.turns) : [],
    warnings: [...warnings, ...(sanitized?.warnings ?? [])]
  })
}

// Tracks without a CDN folder, mostly retired versions.
function processLegacyTrack(input: TrackInput): TrackResult {
  const { previous, legacy } = input
  const activePath = previous?.path ?? legacy?.activePath
  if (!activePath) return { ...base(input), status: 'unresolved', warnings: [] }

  const marker = previous?.startFinishMarkup ? wrapSvg(previous.startFinishMarkup) : legacy?.startFinishSvg
  const sanitized = marker ? sanitizeStartFinishMarkup(marker) : undefined
  const result = draw(input, { activePath, markup: sanitized?.markup, turns: [], warnings: sanitized?.warnings ?? [] })
  return result.status === 'ok' ? { ...result, status: 'legacy' } : result
}

const base = ({ record, previous }: TrackInput): Pick<TrackResult, 'record' | 'previous' | 'turns'> => ({ record, previous, turns: [] })

// Keeps the manifest row stable for entries that are taken over without a new measurement.
function carriedCalibration({ previous, previousRow }: TrackInput): TrackResult['calibration'] {
  if (!previous) return undefined
  const row = previousRow?.calibration
  return {
    method: row?.method ?? 'legacy',
    confidence: row?.confidence ?? 'medium',
    direction: previous.direction === -1 ? -1 : 1,
    offset: previous.offset,
    signals: {
      ...(row?.arrow ? { arrow: { dir: row.arrow, ratio: 0 } } : {}),
      ...(row?.turns ? { turns: { dir: row.turns, plus: 0, minus: 0 } } : {})
    }
  }
}

function draw(input: TrackInput, drawing: Drawing): TrackResult {
  const { activePath, outline, markup, turns } = drawing
  const hash = pathHash(activePath)
  const loop = firstLoop(activePath)
  const path = input.override?.customTrackPath ?? ribbonCenterLine(loop) ?? (outline && figureEightLap(outline)) ?? loop
  const shapes = markup ? collectShapes(parseSvg(wrapSvg(markup))) : []
  const { calibration, status, warnings } = calibrate({
    path,
    shapes,
    turns,
    pathHash: hash,
    override: input.override
  })
  const fit = computeFit(path, calibration.offset, shapes)
  return {
    ...base(input),
    status,
    shape: {
      path,
      direction: calibration.direction,
      offset: calibration.offset,
      ...(markup ? { startFinishMarkup: markup } : {}),
      ...(fit ? { fit } : {})
    },
    calibration,
    pathHash: hash,
    turns,
    warnings: [...drawing.warnings, ...warnings]
  }
}
