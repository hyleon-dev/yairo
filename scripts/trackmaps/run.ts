// Local tool. Not part of the running app.
// Collects all iRacing track maps from iRacing's public CDN, calibrates them and writes
// src/renderer/overlay/src/trackmaps/data.json. Needs no iRacing login.
// Then read resources/trackmap-assets/report.md and open preview.html next to it.
//
// Usage: npm run build:iracing-trackmaps -- [options]
//   --offline            use only the local cache
//   --refresh            check all cached files and failed probes again
//   --no-probe           do not search for unknown track IDs
//   --deep               search all free track IDs, not only the new ones
//   --no-sdk             do not read the current track from a running iRacing
//   --iracing-dir=<dir>  iRacing installation, also IRACING_DIR or local-config.json
//   --only=<ids>         process only these track IDs, e.g. --only=596,597
//   --dry-run            write only the report, the preview and the cache
import fs from 'node:fs'
import path from 'node:path'
import { parseArgs } from 'node:util'
import { CdnClient, CONCURRENCY, mapLimit } from './lib/cdn'
import { deriveFolderCandidates, parseFolder, slugFromDirpath } from './lib/folders'
import { mergeSources, processTrack, type MergedRecord } from './lib/merge'
import { buildData, buildManifest, serializeByTrack, writeIfChanged } from './lib/output'
import { buildPreview } from './lib/preview'
import { emptyProbeCache, freeIds, runProbe, type ProbeCache } from './lib/probe'
import { buildReport } from './lib/report'
import { readSdkTrack } from './lib/sdk'
import {
  findTracksDir,
  loadLegacyTracks,
  parseApexIndex,
  parseManualFile,
  parseMeowmachineIndex,
  parseOverrideFile,
  readJson,
  scanLocalConfigs,
  type ManualResult,
  type SourceResult
} from './lib/sources'
import type { Manifest, ManualFile, OverrideFile, TrackMapData, TrackResult } from './lib/types'
import { assetsDir, manifestFile, manualFile, overrideFile, probeCacheFile, shippedFile } from './paths'

const MEOWMACHINE_URL =
  'https://raw.githubusercontent.com/meowmachine/racing-track-maps-vector/main/from-iracing/iracing-tracks-metadata.json'
const APEX_URL = 'https://raw.githubusercontent.com/ShamzOut2/Apex_Overlays/main/data/iracing-track-maps.json'
const SDK_TIMEOUT_MS = 3000
const MAX_PROBE_REQUESTS = 2000

const { values: options } = parseArgs({
  options: {
    offline: { type: 'boolean', default: false },
    refresh: { type: 'boolean', default: false },
    'no-probe': { type: 'boolean', default: false },
    deep: { type: 'boolean', default: false },
    'no-sdk': { type: 'boolean', default: false },
    'iracing-dir': { type: 'string' },
    only: { type: 'string' },
    'dry-run': { type: 'boolean', default: false }
  }
})

async function main(): Promise<void> {
  const cdn = new CdnClient({ cacheDir: assetsDir, offline: options.offline, refresh: options.refresh })
  const manual = parseManualFile(readJson<ManualFile>(manualFile) ?? {})
  const overrides = parseOverrideFile(readJson<OverrideFile>(overrideFile) ?? {})
  const previousData = readJson<TrackMapData>(shippedFile) ?? {}
  const previousManifest = readJson<Manifest>(manifestFile) ?? {}
  const probeCache = readJson<ProbeCache>(probeCacheFile) ?? emptyProbeCache()
  const legacy = loadLegacyTracks(assetsDir)
  const warnings = [...manual.warnings, ...overrides.warnings]
  fs.mkdirSync(assetsDir, { recursive: true })

  const loadIndex = async (name: string, url: string, parse: (text: string) => SourceResult): Promise<SourceResult> => {
    const { text, warning } = await cdn.loadIndex(name, url)
    if (warning) warnings.push(warning)
    const result = text ? parse(text) : { records: [], warnings: [] }
    warnings.push(...result.warnings)
    return result
  }
  const [meowmachine, apex, sdk] = await Promise.all([
    loadIndex('meowmachine', MEOWMACHINE_URL, parseMeowmachineIndex),
    loadIndex('apex', APEX_URL, parseApexIndex),
    options['no-sdk'] ? null : loadSdkTrack()
  ])

  const tracksDir = findTracksDir(assetsDir, options['iracing-dir'])
  if (!tracksDir) console.log('[trackmaps] no local iRacing installation found, set IRACING_DIR or --iracing-dir')
  const localDirpaths = tracksDir ? scanLocalConfigs(tracksDir) : []

  const merge = () =>
    mergeSources({
      manual: manual.records,
      sdk: sdk?.records ?? [],
      meowmachine: meowmachine.records,
      apex: apex.records,
      probeHits: probeCache.hits,
      localDirpaths,
      legacy,
      manifest: previousManifest,
      data: previousData
    })
  let { records } = merge()

  const ignored = new Set(manual.file.ignoreDirpaths.map(slugFromDirpath))
  const maxIndexId = Math.max(0, ...[...meowmachine.records, ...apex.records].map((r) => r.trackId))
  let unresolvedLocal = unknownLocalConfigs(records, localDirpaths, ignored)
  if (!options['no-probe'] && !options.offline && maxIndexId > 0) {
    console.log('[trackmaps] looking for unknown track IDs')
    const probe = await runProbe({
      folders: new Map([...records.values()].flatMap((r) => (r.folder ? [[r.trackId, r.folder] as const] : []))),
      otherIds: [...records.values()].filter((r) => !r.folder).map((r) => r.trackId),
      maxIndexId,
      unknownSlugs: unresolvedLocal.map(slugFromDirpath),
      hints: manual.file.hints,
      localSlugs: localDirpaths.map(slugFromDirpath),
      deep: options.deep,
      refresh: options.refresh,
      maxRequests: MAX_PROBE_REQUESTS,
      cache: probeCache,
      exists: (folder) => cdn.folderExists(folder),
      concurrency: CONCURRENCY,
      now: () => new Date().toISOString()
    })
    warnings.push(...probe.warnings)
    fs.writeFileSync(probeCacheFile, JSON.stringify(probeCache, null, 2), 'utf8')
  }

  const merged = merge()
  records = merged.records
  warnings.push(...merged.warnings)
  unresolvedLocal = unknownLocalConfigs(records, localDirpaths, ignored)

  const only = options.only ? new Set(options.only.split(',').map(Number)) : null
  const selected = [...records.values()].filter((record) => !only || only.has(record.trackId))
  await resolveOpenFolders(selected, cdn, probeCache)

  console.log(`[trackmaps] loading and calibrating ${selected.length} tracks`)
  const results: TrackResult[] = await mapLimit(selected, CONCURRENCY, async (record) => {
    const id = record.trackId
    const layers = record.folder ? await cdn.loadLayers(id, record.folder) : undefined
    warnings.push(...(layers?.errors ?? []).map((error) => `track ${id}: ${error}`))
    return processTrack({
      record,
      layers,
      override: overrides.file.tracks[id],
      previous: previousData[id],
      previousRow: previousManifest[id],
      legacy: legacy[id]
    })
  })

  const dryRun = options['dry-run']
  const dataChanged = writeIfChanged(shippedFile, serializeByTrack(buildData(results, previousData)), dryRun)
  const manifestChanged = writeIfChanged(manifestFile, serializeByTrack(buildManifest(results, previousManifest)), dryRun)

  const maxKnownId = Math.max(...records.keys())
  const report = buildReport(results, previousManifest, {
    requests: cdn.requests,
    freeIds: maxIndexId > 0 ? freeIds(new Set(records.keys()), maxIndexId + 1, maxKnownId) : [],
    unresolvedLocal,
    warnings,
    dataChanged,
    manifestChanged,
    dryRun
  })
  fs.writeFileSync(path.join(assetsDir, 'report.md'), report.markdown, 'utf8')
  fs.writeFileSync(path.join(assetsDir, 'report.json'), JSON.stringify(report.json, null, 2), 'utf8')
  fs.writeFileSync(path.join(assetsDir, 'preview.html'), buildPreview(results, previousManifest), 'utf8')
  console.log(`\n${report.summary}\n\nReport:  ${path.join(assetsDir, 'report.md')}\nPreview: ${path.join(assetsDir, 'preview.html')}`)
}

async function loadSdkTrack(): Promise<ManualResult | null> {
  const track = await readSdkTrack(SDK_TIMEOUT_MS)
  if (!track) return null
  const { trackId, ...entry } = track
  console.log(`[trackmaps] iRacing is on track ${trackId} (${track.trackName})`)
  const result = parseManualFile({ tracks: { [trackId]: entry } })
  return { ...result, records: result.records.map((record) => ({ ...record, origins: ['sdk'] })) }
}

function unknownLocalConfigs(records: Map<number, MergedRecord>, dirpaths: string[], ignored: Set<string>): string[] {
  const known = new Set([...records.values()].map((r) => r.slug ?? (r.folder && parseFolder(r.folder)?.slug)))
  return dirpaths.filter((dirpath) => !known.has(slugFromDirpath(dirpath)) && !ignored.has(slugFromDirpath(dirpath)))
}

// Track ID and path are known, only the CDN family is open.
async function resolveOpenFolders(records: MergedRecord[], cdn: CdnClient, cache: ProbeCache): Promise<void> {
  const knownFamilies = records.flatMap((r) => (r.folder ? [parseFolder(r.folder)!.family] : []))
  for (const record of records) {
    if (record.folder || !record.slug) continue
    const candidates = deriveFolderCandidates({ ...record, slug: record.slug, knownFamilies })
    record.folder = candidates.find((folder) => folder === cache.hits[record.trackId])
    for (const folder of options.offline ? [] : candidates) {
      if (record.folder) break
      if (await cdn.folderExists(folder)) record.folder = cache.hits[record.trackId] = folder
    }
    record.folder ??= candidates[0]
  }
  fs.writeFileSync(probeCacheFile, JSON.stringify(cache, null, 2), 'utf8')
}

main().catch((error: unknown) => {
  console.error('[trackmaps]', error)
  process.exit(1)
})
