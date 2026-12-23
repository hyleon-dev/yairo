import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type { DirectorCar, DirectorFrame, DirectorPitWindow } from '../../../../shared/director'
import type { TrackShape } from '../../../../shared/types'
import { TRACK_MAP_SHAPES, TRACK_MAP_VIEW_BOX } from '../../../overlay/src/trackmaps/registry'

// Plain circle for tracks without bundled map, same as the trackmap overlay.
const FALLBACK_VIEW_BOX = '0 0 1920 1080'
const FALLBACK_CENTER = { x: 960, y: 540 }
const FALLBACK_RADIUS = 440
// Width of the bundled maps. Strokes, dots and labels are sized for it.
const MAP_WIDTH = 1920

const DOT_RADIUS = 18
const HIGHLIGHT_RADIUS = 30

interface Dot {
  car: DirectorCar
  x: number
  y: number
}

interface WorldLayout {
  viewBox: string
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
    viewBox: `0 0 ${MAP_WIDTH} ${(height * scale).toFixed(1)}`,
    pathTransform: `scale(${scale}) translate(${-minX} ${-minY}) ${shape.transform}`,
    strokeScale: 1 / scale,
    project: ({ x, y }) => ({ x: (x * cos - y * sin - minX) * scale, y: (x * sin + y * cos - minY) * scale })
  }
}

interface TrackMapGraphicProps {
  frame: DirectorFrame
  // LMU outline. Without it the bundled map of the track ID is used (iRacing).
  trackShape: TrackShape | null
  // Battle pair and car on camera, drawn larger with their code.
  highlighted: number[]
  // Where the pit window car would rejoin. Drawn only on calibrated sim maps.
  ghost: DirectorPitWindow | null
}

export function TrackMapGraphic({ frame, trackShape, highlighted, ghost }: TrackMapGraphicProps) {
  const pathRef = useRef<SVGPathElement>(null)
  const [dots, setDots] = useState<Dot[]>([])
  const [ghostDot, setGhostDot] = useState<{ x: number; y: number; code: string } | null>(null)
  const shape = TRACK_MAP_SHAPES[String(frame.session.trackId)]
  const world = useMemo(() => (trackShape ? worldLayout(trackShape) : null), [trackShape])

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
        cars.map((car) => {
          // Same calibration as TrackMapOverlay.tsx.
          const pct = (1 + shape.offset + shape.direction * car.lapDistPct) % 1
          const point = pathEl.getPointAtLength(pct * totalLength)
          return { car, x: point.x, y: point.y }
        })
      )
      const ghostCar = ghost && frame.cars.find((car) => car.carIdx === ghost.carIdx)
      if (ghost && ghost.ghostLapDistPct !== null && ghostCar) {
        const point = pathEl.getPointAtLength(((1 + shape.offset + shape.direction * ghost.ghostLapDistPct) % 1) * totalLength)
        setGhostDot({ x: point.x, y: point.y, code: ghostCar.code })
      }
      return
    }
    setDots(
      cars.map((car) => {
        const angle = car.lapDistPct * Math.PI * 2 - Math.PI / 2
        return {
          car,
          x: FALLBACK_CENTER.x + FALLBACK_RADIUS * Math.cos(angle),
          y: FALLBACK_CENTER.y + FALLBACK_RADIUS * Math.sin(angle)
        }
      })
    )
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
        <path d={trackShape.trackPath} className="bc-map-outline" />
      </g>
    )
  } else if (shape) {
    viewBox = TRACK_MAP_VIEW_BOX
    outline = (
      <>
        <path d={shape.path} className="bc-map-outline-back" />
        <path ref={pathRef} d={shape.path} className="bc-map-outline" />
      </>
    )
  }

  return (
    <div className="bc-map">
      <svg viewBox={viewBox} className="bc-map-svg">
        {outline}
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
