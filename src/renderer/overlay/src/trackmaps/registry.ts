import trackMapData from './data.json'

// Enlarges and centers a small layout in the shared viewBox
export interface TrackMapFit {
  scale: number
  x: number
  y: number
  // SVG transform for the start/finish marker, which keeps its normal size
  marker: string
}

export interface TrackMapShape {
  // SVG path "d" data (iRacing's official "active" track map layer)
  path: string
  // 1 or -1, whether increasing lapDistPct moves forward or backward along
  // the path's own arc-length parameterization
  direction: number
  // 0..1, position of the start/finish line along the path's own arc-length
  // parameterization. The raw path does not start there.
  offset: number
  // Raw inner SVG markup for the start/finish marker (iRacing's official
  // marker layer, path/rect/polygon/use+symbol depending on the track),
  // already positioned within the same 1920x1080 coordinate space as `path`.
  // Missing for a handful of tracks without a bundled marker asset.
  startFinishMarkup?: string
  // Missing when the layout already fills the viewBox
  fit?: TrackMapFit
}

// Shared by every track in the dataset
export const TRACK_MAP_VIEW_BOX = '0 0 1920 1080'

// One entry per track layout, keyed by WeekendInfo.TrackID (as a string)
export const TRACK_MAP_SHAPES: Record<string, TrackMapShape> = trackMapData as Record<string, TrackMapShape>

export function fitTransform({ fit }: TrackMapShape): string | undefined {
  return fit && `translate(${fit.x} ${fit.y}) scale(${fit.scale})`
}

// The raw path does not start at the start/finish line and can run against the driving
// direction. Direction and offset correct both. Formula from xikxp1/iRaceHUD.
export function trackPoint(
  pathEl: SVGPathElement,
  totalLength: number,
  { direction, offset, fit }: TrackMapShape,
  lapDistPct: number
): { x: number; y: number } {
  const point = pathEl.getPointAtLength(((1 + offset + direction * lapDistPct) % 1) * totalLength)
  return fit ? { x: point.x * fit.scale + fit.x, y: point.y * fit.scale + fit.y } : { x: point.x, y: point.y }
}
