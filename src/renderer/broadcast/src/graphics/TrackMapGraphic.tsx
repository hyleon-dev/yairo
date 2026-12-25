import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { DirectorCar, DirectorFrame, DirectorPitWindow } from '../../../../shared/director'
import type { TrackShape } from '../../../../shared/types'
import { fitTransform, TRACK_MAP_SHAPES, TRACK_MAP_VIEW_BOX, trackPoint } from '../../../overlay/src/trackmaps/registry'
import { ARROW_DISTANCE, distanceToLine, outlinePoints, startFinishOf, startFromCar, wrap, type StartFinish, type TrackLine } from '../startFinish'

// Plain circle for tracks without bundled map, same as the trackmap overlay.
const FALLBACK_VIEW_BOX = '0 0 1920 1080'
const FALLBACK_CENTER = { x: 960, y: 540 }
const FALLBACK_RADIUS = 440
// Width of the bundled maps. Strokes, dots and labels are sized for it.
const MAP_WIDTH = 1920
const MAP_HEIGHT = 1080
// Lap share from which a car is close enough to the line to stop searching.
const MIN_START_DISTANCE = 0.002

const DOT_RADIUS = 18
const HIGHLIGHT_RADIUS = 30
// Room around the LMU outline, so dots and the codes above them are not cut off.
const WORLD_MARGIN = 45
const WORLD_MARGIN_TOP = 95

const CHECKER_SIZE = 13
const CHECKER_COLUMNS = 2
const CHECKER_ROWS = 6
const CHECKER_WIDTH = CHECKER_COLUMNS * CHECKER_SIZE
const CHECKER_HEIGHT = CHECKER_ROWS * CHECKER_SIZE
const CHECKER_BORDER = 5
const CHECKER_FIELDS = Array.from({ length: CHECKER_ROWS }, (_, row) => {
  const x = (row % CHECKER_COLUMNS) * CHECKER_SIZE - CHECKER_WIDTH / 2
  const y = row * CHECKER_SIZE - CHECKER_HEIGHT / 2
  return `M${x} ${y}h${CHECKER_SIZE}v${CHECKER_SIZE}h${-CHECKER_SIZE}z`
}).join('')
const DIRECTION_ARROWS = 'M-18 -20L4 0L-18 20M14 -20L36 0L14 20'
const DIRECTION_ARROWS_CENTER = 9

interface Dot {
  car: DirectorCar
  x: number
  y: number
}

interface WorldLayout {
  viewBox: string
  height: number
  pathTransform: string
  // Keeps the outline strokes as thick as on the bundled maps inside the scaled group.
  strokeScale: number
  project: (pos: { x: number; y: number }) => { x: number; y: number }
}

// LMU outline in world meters, scaled to the width of the bundled maps. Cars are placed in
// that space outside the rotated group, so their labels stay upright.
function worldLayout(shape: TrackShape): WorldLayout {
  const [minX, minY, width, height] = shape.viewBox.split(' ').map(Number)
  const scale = MAP_WIDTH / (width || 1)
  // buildTrackShape() in lmuRest.ts writes "rotate(<deg>)" or nothing.
  const angle = (Number(shape.transform.match(/rotate\(([-\d.e]+)\)/)?.[1] ?? 0) * Math.PI) / 180
  const cos = Math.cos(angle)
  const sin = Math.sin(angle)
  return {
    viewBox: [
      -WORLD_MARGIN,
      -WORLD_MARGIN_TOP,
      MAP_WIDTH + 2 * WORLD_MARGIN,
      (height * scale + WORLD_MARGIN_TOP + WORLD_MARGIN).toFixed(1)
    ].join(' '),
    height: height * scale,
    pathTransform: `scale(${scale}) translate(${-minX} ${-minY}) ${shape.transform}`,
    strokeScale: 1 / scale,
    project: ({ x, y }) => ({ x: (x * cos - y * sin - minX) * scale, y: (x * sin + y * cos - minY) * scale })
  }
}

const FALLBACK_LINE: TrackLine = {
  length: 2 * Math.PI * FALLBACK_RADIUS,
  pointAt: (lapPct) => {
    const angle = lapPct * Math.PI * 2 - Math.PI / 2
    return { x: FALLBACK_CENTER.x + FALLBACK_RADIUS * Math.cos(angle), y: FALLBACK_CENTER.y + FALLBACK_RADIUS * Math.sin(angle) }
  }
}

// Position of the line on the LMU outline, 0..1. Gets more exact with each car closer to the line.
function useWorldStart(cars: DirectorCar[], shape: TrackShape | null): number | null {
  const outline = useMemo(() => (shape ? outlinePoints(shape.trackPath) : []), [shape])
  const [found, setFound] = useState<{ key: string; pct: number; distance: number } | null>(null)
  const current = found && found.key === shape?.key ? found : null

  useLayoutEffect(() => {
    if (!shape) return
    const onTrack = cars.filter((car) => car.status === 'running' && car.worldPos && car.lapDistPct >= 0)
    const [car] = onTrack.sort((a, b) => distanceToLine(a.lapDistPct) - distanceToLine(b.lapDistPct))
    if (!car?.worldPos) return
    const distance = Math.max(distanceToLine(car.lapDistPct), MIN_START_DISTANCE)
    if (current && distance > current.distance / 2) return
    const pct = startFromCar(outline, car.worldPos, car.lapDistPct)
    if (pct !== null) setFound({ key: shape.key, pct, distance })
  }, [cars, shape, outline, current])

  return current?.pct ?? null
}

function StartFinishMarker({ marker, arrows }: { marker: StartFinish; arrows: boolean }) {
  return (
    <g transform={`translate(${marker.x} ${marker.y}) rotate(${marker.angleDeg})`}>
      <rect
        className="bc-map-start-back"
        x={-CHECKER_WIDTH / 2 - CHECKER_BORDER}
        y={-CHECKER_HEIGHT / 2 - CHECKER_BORDER}
        width={CHECKER_WIDTH + 2 * CHECKER_BORDER}
        height={CHECKER_HEIGHT + 2 * CHECKER_BORDER}
      />
      <path className="bc-map-start-fields" d={CHECKER_FIELDS} />
      {arrows && (
        <g transform={`translate(${-DIRECTION_ARROWS_CENTER} ${marker.arrowSide * ARROW_DISTANCE})`}>
          <path className="bc-map-direction-back" d={DIRECTION_ARROWS} />
          <path className="bc-map-direction" d={DIRECTION_ARROWS} />
        </g>
      )}
    </g>
  )
}

interface TrackMapGraphicProps {
  frame: DirectorFrame
  // LMU outline. Without it the bundled map of the track ID is used (iRacing).
  trackShape: TrackShape | null
  // Battle pair and car on camera, drawn larger with their code.
  highlighted: number[]
  // Where the pit window car would rejoin. Drawn only on calibrated sim maps.
  ghost: DirectorPitWindow | null
  directionArrows: boolean
}

export function TrackMapGraphic({ frame, trackShape, highlighted, ghost, directionArrows }: TrackMapGraphicProps) {
  const pathRef = useRef<SVGPathElement>(null)
  const [dots, setDots] = useState<Dot[]>([])
  const [ghostDot, setGhostDot] = useState<{ x: number; y: number; code: string } | null>(null)
  const shape = TRACK_MAP_SHAPES[String(frame.session.trackId)]
  const world = useMemo(() => (trackShape ? worldLayout(trackShape) : null), [trackShape])
  const worldStart = useWorldStart(frame.cars, trackShape)
  const [startFinish, setStartFinish] = useState<StartFinish | null>(null)

  useLayoutEffect(() => {
    const pathEl = pathRef.current
    if (world) {
      if (!pathEl || worldStart === null) return setStartFinish(null)
      const length = pathEl.getTotalLength()
      const pointAt = (lapPct: number) => world.project(pathEl.getPointAtLength(wrap(worldStart + lapPct) * length))
      return setStartFinish(startFinishOf({ length: length / world.strokeScale, pointAt }, MAP_WIDTH, world.height))
    }
    if (!shape || !pathEl) return setStartFinish(startFinishOf(FALLBACK_LINE, MAP_WIDTH, MAP_HEIGHT))
    const length = pathEl.getTotalLength()
    const pointAt = (lapPct: number) => trackPoint(pathEl, length, shape, lapPct)
    setStartFinish(startFinishOf({ length: length * (shape.fit?.scale ?? 1), pointAt }, MAP_WIDTH, MAP_HEIGHT))
  }, [shape, world, worldStart])

  useLayoutEffect(() => {
    const cars = frame.cars.filter((car) => car.status !== 'out' && car.lapDistPct >= 0)
    setGhostDot(null)
    if (world) {
      setDots(cars.flatMap((car) => (car.worldPos ? [{ car, ...world.project(car.worldPos) }] : [])))
      return
    }
    const pathEl = pathRef.current
    if (shape && pathEl) {
      const totalLength = pathEl.getTotalLength()
      setDots(
        cars.map((car) => ({ car, ...trackPoint(pathEl, totalLength, shape, car.lapDistPct) }))
      )
      const ghostCar = ghost && frame.cars.find((car) => car.carIdx === ghost.carIdx)
      if (ghost && ghost.ghostLapDistPct !== null && ghostCar) {
        setGhostDot({ ...trackPoint(pathEl, totalLength, shape, ghost.ghostLapDistPct), code: ghostCar.code })
      }
      return
    }
    setDots(cars.map((car) => ({ car, ...FALLBACK_LINE.pointAt(car.lapDistPct) })))
  }, [frame, shape, world, ghost])

  // Highlighted cars last, so they are drawn on top.
  const sorted = [...dots].sort((a, b) => Number(highlighted.includes(a.car.carIdx)) - Number(highlighted.includes(b.car.carIdx)))

  let viewBox = FALLBACK_VIEW_BOX
  let outline = <circle cx={FALLBACK_CENTER.x} cy={FALLBACK_CENTER.y} r={FALLBACK_RADIUS} className="bc-map-outline" />
  if (world && trackShape) {
    viewBox = world.viewBox
    outline = (
      <g transform={world.pathTransform} style={{ '--bc-map-stroke-scale': world.strokeScale } as CSSProperties}>
        <path d={trackShape.trackPath} className="bc-map-outline-back" />
        <path ref={pathRef} d={trackShape.trackPath} className="bc-map-outline" />
      </g>
    )
  } else if (shape) {
    viewBox = TRACK_MAP_VIEW_BOX
    outline = (
      <g transform={fitTransform(shape)} style={{ '--bc-map-stroke-scale': 1 / (shape.fit?.scale ?? 1) } as CSSProperties}>
        <path d={shape.path} className="bc-map-outline-back" />
        <path ref={pathRef} d={shape.path} className="bc-map-outline" />
      </g>
    )
  }

  return (
    <div className="bc-map">
      <svg viewBox={viewBox} className="bc-map-svg">
        {outline}
        {startFinish && <StartFinishMarker marker={startFinish} arrows={directionArrows} />}
        {ghostDot && (
          <g className="bc-map-ghost" style={{ transform: `translate(${ghostDot.x}px, ${ghostDot.y}px)` }}>
            <circle r={HIGHLIGHT_RADIUS} />
            <text className="bc-map-label" y={-HIGHLIGHT_RADIUS - 14}>
              {ghostDot.code}
            </text>
          </g>
        )}
        {sorted.map(({ car, x, y }) => {
          const big = highlighted.includes(car.carIdx)
          return (
            <g
              key={car.carIdx}
              className={`bc-map-car ${car.status === 'pit' ? 'pit' : ''} ${big ? 'highlighted' : ''} ${
                car.incident ? 'incident' : ''
              }`}
              style={{ transform: `translate(${x}px, ${y}px)` }}
            >
              <circle r={big ? HIGHLIGHT_RADIUS : DOT_RADIUS} style={{ fill: car.classColorHex }} />
              {big && (
                <text className="bc-map-label" y={-HIGHLIGHT_RADIUS - 14}>
                  {car.code}
                </text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}
