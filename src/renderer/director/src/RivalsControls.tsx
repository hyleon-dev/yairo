import { X } from 'lucide-react'
import type { DirectorFrame, DirectorRival, DirectorSettings } from '../../../shared/director'
import { formatGap } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'
import { ToggleSwitch } from '../../control/src/Elements'
import { CarLabel } from './CarLabel'

const m = messages.director

interface RivalsControlsProps {
  frame: DirectorFrame | null
  favoriteCarIdx: number | null
  rivalCarIdxs: number[]
  settings: DirectorSettings['rivals']
  onRival: (carIdx: number) => void
  onClear: () => void
  onChange: (patch: Partial<DirectorSettings['rivals']>) => void
}

function gapText(rival: DirectorRival | undefined): string {
  if (!rival) return '–'
  if (rival.battle.lapsDown > 0) return formatGap(null, rival.battle.lapsDown, rival.battle.aheadCarIdx === rival.carIdx)
  return rival.gapSec === null ? '–' : formatGap(rival.gapSec, 0)
}

export function RivalsControls({ frame, favoriteCarIdx, rivalCarIdxs, settings, onRival, onClear, onChange }: RivalsControlsProps) {
  const effOn = settings.effectiveGap
  return (
    <div className="director-fields">
      {favoriteCarIdx === null && <span className="hint">{m.rivalsNoFavorite}</span>}
      {favoriteCarIdx !== null && rivalCarIdxs.length === 0 && <span className="hint">{m.rivalsNone}</span>}
      {rivalCarIdxs.map((carIdx) => {
        const car = frame?.cars.find((entry) => entry.carIdx === carIdx)
        const rival = frame?.rivals.find((entry) => entry.carIdx === carIdx)
        return (
          <div key={carIdx} className="director-monitor-row">
            {car ? <CarLabel car={car} /> : <span className="hint">{m.rivalGone}</span>}
            <span className="director-num">{gapText(rival)}</span>
            {effOn && (
              <span className="director-num hint">
                {rival?.effectiveGapSec != null ? m.rivalEff(formatGap(rival.effectiveGapSec, 0)) : ''}
              </span>
            )}
            <button type="button" className="overlay-in-line-button" title={m.rivalRemove} onClick={() => onRival(carIdx)}>
              <X />
            </button>
          </div>
        )
      })}
      {rivalCarIdxs.length > 0 && (
        <button type="button" className="director-small-btn" onClick={onClear}>
          {m.rivalsClear}
        </button>
      )}
      <ToggleSwitch label={m.rivalsEffective} checked={effOn} onChange={(effectiveGap) => onChange({ effectiveGap })} />
    </div>
  )
}
