import { useState } from 'react'
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignStartHorizontal,
  AlignStartVertical,
  Check,
  Link,
  type LucideIcon
} from 'lucide-react'
import { OVERLAY_SERVER_PORT } from '../../../shared/types'
import {
  ALIGN_X,
  ALIGN_Y,
  BROADCAST_GRAPHICS,
  alignKeys,
  broadcastGraphicPath,
  graphicAlign,
  sourceScaleKey,
  type AlignX,
  type AlignY,
  type BroadcastGraphicId,
  type DirectorSettings,
  type DirectorState
} from '../../../shared/director'
import { SizeCalculator, scaledSize } from './SizeCalculator'
import { messages } from '../../../shared/messages'

const m = messages.director

const ALIGN_X_ICONS: Record<AlignX, LucideIcon> = {
  left: AlignStartVertical,
  center: AlignCenterVertical,
  right: AlignEndVertical
}
const ALIGN_Y_ICONS: Record<AlignY, LucideIcon> = {
  top: AlignStartHorizontal,
  middle: AlignCenterHorizontal,
  bottom: AlignEndHorizontal
}

interface SegmentedProps<T extends string> {
  values: readonly T[]
  value: T
  icons: Record<T, LucideIcon>
  labels: Record<T, string>
  groupLabel: string
  onChange: (value: T) => void
}

function Segmented<T extends string>({ values, value, icons, labels, groupLabel, onChange }: SegmentedProps<T>) {
  return (
    <span className="director-segmented" role="group" aria-label={groupLabel}>
      {values.map((entry) => {
        const Icon: LucideIcon = icons[entry]
        return (
          <button
            key={entry}
            type="button"
            title={labels[entry]}
            className={entry === value ? 'selected' : undefined}
            onClick={() => onChange(entry)}
          >
            <Icon />
          </button>
        )
      })}
    </span>
  )
}

function graphicUrl(id: BroadcastGraphicId): string {
  return `http://127.0.0.1:${OVERLAY_SERVER_PORT}${broadcastGraphicPath(id)}`
}

interface GraphicsGridProps {
  state: DirectorState
  settings: DirectorSettings | null
}

export function GraphicsGrid({ state, settings }: GraphicsGridProps) {
  const api = window.overlayApi
  const [copiedId, setCopiedId] = useState<BroadcastGraphicId | null>(null)

  const copyUrl = (id: BroadcastGraphicId) => {
    void api.copyToClipboard(graphicUrl(id))
    setCopiedId(id)
    setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1500)
  }

  return (
    <div className="director-graphics">
      {BROADCAST_GRAPHICS.map((graphic) => {
        const onAir = state.onAir[graphic.id]
        const align = graphicAlign(settings, graphic.id)
        const url = graphicUrl(graphic.id)
        const percent = settings?.sourceScale[sourceScaleKey(graphic.id, 'graphic')] ?? 100
        return (
          <div key={graphic.id} className={`director-graphic ${onAir ? 'on-air' : ''}`}>
            <div className="director-graphic-top">
              <span className="director-graphic-name">{graphic.name}</span>
              <button
                type="button"
                className={`director-air-btn ${onAir ? 'on-air' : ''}`}
                disabled={!state.active}
                onClick={() => api.director.setGraphicOnAir(graphic.id, !onAir)}
              >
                {onAir ? m.onAir : m.off}
              </button>
            </div>
            <div className="director-graphic-source">
              <span className="director-graphic-size" title={m.sizeHint}>
                {scaledSize(graphic.width, graphic.height, percent)}
                {percent !== 100 && <small> ({percent} %)</small>}
              </span>
              <SizeCalculator
                name={graphic.name}
                width={graphic.width}
                height={graphic.height}
                percent={percent}
                onPercent={(value) => api.director.setSettings('sourceScale', { [sourceScaleKey(graphic.id, 'graphic')]: value })}
              />
              <button
                type="button"
                className="overlay-in-line-button"
                title={`${m.copyUrl}: ${url}`}
                onClick={() => copyUrl(graphic.id)}
              >
                {copiedId === graphic.id ? <Check style={{ color: 'var(--color-success)' }} /> : <Link />}
              </button>
            </div>
            {settings && (
              <div className="director-graphic-options">
                <Segmented
                  values={ALIGN_X}
                  value={align.x}
                  icons={ALIGN_X_ICONS}
                  labels={m.alignXOptions}
                  groupLabel={m.alignX}
                  onChange={(value) =>
                    api.director.setSettings('align', {
                      [alignKeys(graphic.id).x]: value
                    })
                  }
                />
                <Segmented
                  values={ALIGN_Y}
                  value={align.y}
                  icons={ALIGN_Y_ICONS}
                  labels={m.alignYOptions}
                  groupLabel={m.alignY}
                  onChange={(value) =>
                    api.director.setSettings('align', {
                      [alignKeys(graphic.id).y]: value
                    })
                  }
                />
              </div>
            )}
          </div>
        )
      })}
    </div>
  )
}
