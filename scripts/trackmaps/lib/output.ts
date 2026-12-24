import fs from 'node:fs'
import { roundOffset } from './calibrate'
import { isShipped, type Manifest, type ManifestEntry, type TrackMapData, type TrackResult } from './types'

const byNumber = (a: string, b: string): number => Number(a) - Number(b)

// One line per track in numeric order, so a Git diff shows single tracks.
export function serializeByTrack(entries: Record<string, unknown>): string {
  const lines = Object.keys(entries)
    .sort(byNumber)
    .map((id) => `${JSON.stringify(id)}:${JSON.stringify(entries[id])}`)
  return `{\n${lines.join(',\n')}\n}\n`
}

// Tracks that were not processed in this run keep their old entry.
export function buildData(results: TrackResult[], previous: TrackMapData): TrackMapData {
  const data: TrackMapData = { ...previous }
  for (const result of results) {
    const id = String(result.record.trackId)
    delete data[id]
    if (!isShipped(result)) continue
    const { path, direction, offset, startFinishMarkup, fit } = result.shape!
    data[id] = {
      path,
      direction,
      offset: roundOffset(offset),
      ...(startFinishMarkup ? { startFinishMarkup } : {}),
      ...(fit ? { fit } : {})
    }
  }
  return data
}

export function buildManifest(results: TrackResult[], previous: Manifest): Manifest {
  const manifest: Manifest = { ...previous }
  for (const result of results) manifest[result.record.trackId] = manifestEntry(result)
  return manifest
}

function manifestEntry({ record, status, calibration, pathHash, warnings }: TrackResult): ManifestEntry {
  return {
    name: record.name,
    config: record.config,
    dirpath: record.dirpath,
    folder: record.folder,
    origins: record.origins,
    pathHash,
    status,
    ...(calibration
      ? {
          calibration: {
            method: calibration.method,
            confidence: calibration.confidence,
            direction: calibration.direction,
            offset: roundOffset(calibration.offset),
            arrow: calibration.signals.arrow?.dir,
            turns: calibration.signals.turns?.dir
          }
        }
      : {}),
    warnings
  }
}

const withoutCarriageReturns = (text: string): string => text.replace(/\r\n/g, '\n')

export function writeIfChanged(file: string, text: string, dryRun: boolean): boolean {
  const current = fs.existsSync(file) ? withoutCarriageReturns(fs.readFileSync(file, 'utf8')) : null
  if (current === text) return false
  if (!dryRun) fs.writeFileSync(file, text, 'utf8')
  return true
}
