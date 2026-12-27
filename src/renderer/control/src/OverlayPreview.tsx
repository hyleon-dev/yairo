import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import type {
  AnyOverlaySettings,
  OverlayId,
  RelativeOverlaySettings,
  SimulatorId,
  StandingsOverlaySettings
} from '../../../shared/types'
import { messages } from '../../../shared/messages'
import { renderOverlayContent } from '../../overlay/src/App'
import { PREVIEW_TRACKMAP, previewFlags, previewRelative, previewStandings, previewTelemetry } from './previewData'

const m = messages.control

interface Props {
  overlayId: OverlayId
  settings: AnyOverlaySettings
  simulator: SimulatorId
  targetLapTimeSec: number
  // Lower stage for dialogs.
  compact?: boolean
}

const STAGE_PADDING_PX = 16

// Track scene behind the preview, so transparency is visible.
export function PreviewScene() {
  return (
    <svg className="cc-preview-scene" viewBox="0 0 800 400" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
      <defs>
        <linearGradient id="cc-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5d6a75" />
          <stop offset="1" stopColor="#8d979e" />
        </linearGradient>
      </defs>
      <rect width="800" height="400" fill="url(#cc-sky)" />
      <path d="M0 170 L120 150 L260 162 L420 138 L560 156 L800 146 V400 H0 Z" fill="#3c4840" />
      <path d="M0 182 H800 V400 H0 Z" fill="#4a5747" />
      <path d="M378 182 H422 L780 400 H20 Z" fill="#505357" />
      <path d="M378 182 L20 400 H44 L381 182 Z M422 182 L780 400 H756 L419 182 Z" fill="#c4c7c9" />
      <path d="M398 190 H402 L404 214 H396 Z M396 236 H404 L408 286 H392 Z M391 318 H409 L414 400 H386 Z" fill="#d9dadb" opacity="0.6" />
    </svg>
  )
}

// The real overlay with sample data. Shown at its set scale, or smaller if it does not fit.
export function OverlayPreview({ overlayId, settings, simulator, targetLapTimeSec, compact = false }: Props) {
  const stageRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const [fitScale, setFitScale] = useState(1)

  const overlay = useMemo(
    () =>
      renderOverlayContent(
        overlayId,
        previewTelemetry(simulator, targetLapTimeSec),
        overlayId === 'standings' ? previewStandings(simulator, settings as StandingsOverlaySettings) : null,
        overlayId === 'relative' ? previewRelative(simulator, settings as RelativeOverlaySettings) : null,
        PREVIEW_TRACKMAP,
        null,
        previewFlags(simulator),
        settings,
        targetLapTimeSec,
        simulator
      ),
    [overlayId, settings, simulator, targetLapTimeSec]
  )

  // Measures again on every change. With only the ResizeObserver a new overlay kept the old size.
  useLayoutEffect(() => {
    const stage = stageRef.current
    const content = contentRef.current
    if (!stage || !content) return
    const measure = () => {
      if (!content.offsetWidth || !content.offsetHeight) return
      setFitScale(
        Math.min(
          (stage.clientWidth - 2 * STAGE_PADDING_PX) / content.offsetWidth,
          (stage.clientHeight - 2 * STAGE_PADDING_PX) / content.offsetHeight
        )
      )
    }
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(stage)
    observer.observe(content)
    return () => observer.disconnect()
  }, [overlay])

  const shownScale = Math.min(settings.scale, fitScale)
  const panelBackground = `rgba(var(--color-background-rgb), ${settings.opacity})`
  const contentStyle = {
    transform: `scale(${shownScale})`,
    '--panel-bg': panelBackground,
    '--panel-bg-light': panelBackground
  } as CSSProperties

  return (
    <figure ref={stageRef} className={`cc-preview${compact ? ' compact' : ''}`} aria-label={m.previewLabel}>
      <PreviewScene />
      <div ref={contentRef} className="cc-preview-content" style={contentStyle} aria-hidden="true">
        {overlay}
      </div>
      {shownScale < settings.scale - 0.005 && (
        <figcaption className="cc-preview-zoom">{m.previewZoom(Math.round(shownScale * 100))}</figcaption>
      )}
    </figure>
  )
}
