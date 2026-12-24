import type { TrackMapFit, TrackMapShape } from '../../../src/renderer/overlay/src/trackmaps/registry'

export type { TrackMapFit, TrackMapShape }
export type TrackMapData = Record<string, TrackMapShape>

export type Direction = 1 | -1
export interface Point {
  x: number
  y: number
}

export type Origin = 'manual' | 'sdk' | 'meowmachine' | 'apex' | 'local' | 'probe' | 'legacy'

export interface TrackRecord {
  trackId: number
  name?: string
  config?: string
  // e.g. 'roadamerica/2026/full'
  dirpath?: string
  // CDN folder, e.g. 'tracks_roadamerica/596-roadamerica-2026-full'
  folder?: string
  origins: Origin[]
  excluded?: boolean
}

export interface ManualTrack {
  folder?: string
  url?: string
  dirpath?: string
  trackName?: string
  family?: string
  name?: string
  config?: string
  note?: string
  exclude?: boolean
}

export interface ManualFile {
  $comment?: string
  tracks: Record<string, ManualTrack>
  hints: string[]
  ignoreDirpaths: string[]
}

export interface CalibrationOverride {
  direction?: Direction
  offset?: number
  customTrackPath?: string
  sfPoint?: Point
  confirmed?: boolean
  // Hash of the active path that the values belong to.
  pathHash?: string
  note?: string
}

export interface OverrideFile {
  $comment?: string
  tracks: Record<string, CalibrationOverride>
}

export interface TurnLabel extends Point {
  num: number
  label: string
}

export interface CalibrationSignals {
  // Pixels between the start/finish line and the path.
  sfDistance?: number
  // More than one part of the path passes the start/finish line.
  ambiguous?: boolean
  arrow?: { dir: Direction; ratio: number }
  turns?: { dir: Direction; plus: number; minus: number }
}

export type Confidence = 'high' | 'medium' | 'low'

export interface Calibration {
  direction: Direction
  offset: number
  method: 'auto' | 'override' | 'legacy'
  confidence: Confidence
  signals: CalibrationSignals
  // Measured values, set when an override replaces them.
  auto?: { direction: Direction; offset: number }
}

export type TrackStatus = 'ok' | 'review' | 'excluded' | 'legacy' | 'missing-layers' | 'unresolved'

export interface ManifestEntry {
  name?: string
  config?: string
  dirpath?: string
  folder?: string
  origins: Origin[]
  pathHash?: string
  status: TrackStatus
  calibration?: {
    method: Calibration['method']
    confidence: Confidence
    direction: Direction
    offset: number
    arrow?: Direction
    turns?: Direction
  }
  warnings: string[]
}

export type Manifest = Record<string, ManifestEntry>

export interface TrackResult {
  record: TrackRecord
  status: TrackStatus
  // Set for every track that can be drawn, also for tracks that are not shipped.
  shape?: TrackMapShape
  calibration?: Calibration
  pathHash?: string
  warnings: string[]
  turns: TurnLabel[]
  // The shipped entry before this run.
  previous?: TrackMapShape
}

export function isShipped(result: TrackResult): boolean {
  return (result.status === 'ok' || result.status === 'legacy' || result.status === 'missing-layers') && !!result.shape
}
