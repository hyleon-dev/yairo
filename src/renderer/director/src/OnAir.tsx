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
import { InfoHint } from '../../control/src/Elements'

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
            aria-label={labels[entry]}
            aria-pressed={entry === value}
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

interface OnAirListProps {
  state: DirectorState
}

// Tally list: one switch per graphic, the only red in the window means "on air".
export function OnAirList({ state }: OnAirListProps) {
  const api = window.overlayApi
  const count = BROADCAST_GRAPHICS.filter((graphic) => state.onAir[graphic.id]).length
  return (
    <section className="director-rail" aria-label={m.onAirHeading}>
      <div className="director-rail-head">
        <h2>{m.onAirHeading}</h2>
        <InfoHint text={m.onAirHint} />
        <span className={`director-rail-count${count > 0 ? ' live' : ''}`}>{m.onAirCount(count)}</span>
      </div>
      <ul className="director-rail-list">
        {BROADCAST_GRAPHICS.map((graphic) => {
          const onAir = state.onAir[graphic.id]
          return (
            <li key={graphic.id}>
              <button
                type="button"
                className={`director-tally${onAir ? ' on-air' : ''}`}
                aria-pressed={onAir}
                title={onAir ? m.onAir : m.off}
                disabled={!state.active}
                onClick={() => api.director.setGraphicOnAir(graphic.id, !onAir)}
              >
                <span className="director-tally-dot" />
                <span className="director-tally-name">{graphic.name}</span>
              </button>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// OBS source per graphic: size, size calculator, URL and alignment.
export function GraphicSources({ settings }: { settings: DirectorSettings | null }) {
  const api = window.overlayApi
  const [copiedId, setCopiedId] = useState<BroadcastGraphicId | null>(null)

  const copyUrl = (id: BroadcastGraphicId) => {
    void api.copyToClipboard(graphicUrl(id))
    setCopiedId(id)
    setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1500)
  }

  return (
    <ul className="director-sources">
      {BROADCAST_GRAPHICS.map((graphic) => {
        const align = graphicAlign(settings, graphic.id)
        const url = graphicUrl(graphic.id)
        const percent = settings?.sourceScale[sourceScaleKey(graphic.id, 'graphic')] ?? 100
        return (
          <li key={graphic.id} className="director-source">
            <span className="director-source-name">
              {graphic.name}
              <span className="director-graphic-size" title={m.sizeHint}>
                {scaledSize(graphic.width, graphic.height, percent)}
                {percent !== 100 && ` (${percent} %)`}
              </span>
            </span>
            {settings && (
              <>
                <Segmented
                  values={ALIGN_X}
                  value={align.x}
                  icons={ALIGN_X_ICONS}
                  labels={m.alignXOptions}
                  groupLabel={m.alignX}
                  onChange={(value) => api.director.setSettings('align', { [alignKeys(graphic.id).x]: value })}
                />
                <Segmented
                  values={ALIGN_Y}
                  value={align.y}
                  icons={ALIGN_Y_ICONS}
                  labels={m.alignYOptions}
                  groupLabel={m.alignY}
                  onChange={(value) => api.director.setSettings('align', { [alignKeys(graphic.id).y]: value })}
                />
              </>
            )}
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
              aria-label={m.copyUrl}
              onClick={() => copyUrl(graphic.id)}
            >
              {copiedId === graphic.id ? <Check /> : <Link />}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
