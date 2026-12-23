import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight, Crosshair, Swords } from 'lucide-react'
import { findBattles, tightestPair, type BattleGroup } from '../../../shared/battleFinder'
import {
  DIRECTOR_SETTING_RANGES,
  type BattlePair,
  type DirectorCar,
  type DirectorFrame,
  type DirectorSettings
} from '../../../shared/director'
import { formatGap } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'
import { NumberInput, ToggleSwitch } from '../../control/src/Elements'
import { Field } from './Panel'

const m = messages.director

type FinderSettings = DirectorSettings['battleFinder']

interface BattleFinderProps {
  frame: DirectorFrame | null
  settings: FinderSettings
  onChange: (patch: Partial<FinderSettings>) => void
  // Undefined if the camera can't be moved (no camera data, driving).
  onCamera?: (carIdx: number) => void
  battle: BattlePair | null
  onBattle: (pair: BattlePair) => void
  focusCarIdx: number | null
  onFocus: (carIdx: number) => void
}

function Trend({ sec }: { sec: number | null }) {
  if (sec === null) return <span className="director-finder-trend" />
  return (
    <span className={`director-finder-trend ${sec < 0 ? 'director-closing' : 'director-pulling'}`}>
      {sec < 0 ? <ArrowDown /> : <ArrowUp />}
      {`${sec < 0 ? '-' : '+'}${Math.abs(sec).toFixed(2)}${m.perLap}`}
    </span>
  )
}

export function BattleFinder({
  frame,
  settings,
  onChange,
  onCamera,
  battle,
  onBattle,
  focusCarIdx,
  onFocus
}: BattleFinderProps) {
  const [expanded, setExpanded] = useState<Set<string>>(new Set())
  const groups = findBattles(frame, settings)
  const cars = new Map((frame?.cars ?? []).map((car) => [car.carIdx, car]))
  const range = DIRECTOR_SETTING_RANGES.maxGapSec

  const toggleExpanded = (id: string) =>
    setExpanded((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const row = (group: BattleGroup) => {
    // Front car identifies the group, so a train stays open while cars join or leave at the back.
    const id = `${group.classId}-${group.carIdxs[0]}`
    const members = group.carIdxs.map((carIdx) => cars.get(carIdx)).filter((car): car is DirectorCar => !!car)
    const first = members[0]
    const last = members[members.length - 1]
    if (!first || !last) return null
    const pair = tightestPair(group)
    const isTrain = group.carIdxs.length > 2
    const isOpen = isTrain && expanded.has(id)
    const pairIndex = group.carIdxs.indexOf(pair.behindCarIdx) - 1
    const isPair = battle?.aCarIdx === pair.aheadCarIdx && battle?.bCarIdx === pair.behindCarIdx
    const code = (carIdx: number) => cars.get(carIdx)?.code ?? '???'

    return (
      <div key={id} className={`director-finder-group ${group.isLead ? 'director-finder-lead' : ''}`}>
        <div
          className={`director-finder-row ${onCamera ? 'director-driver-selectable' : ''}`}
          style={{ borderLeftColor: first.classColorHex }}
          title={onCamera ? m.finderCamera : undefined}
          onClick={onCamera ? () => onCamera(pair.behindCarIdx) : undefined}
        >
          {isTrain ? (
            <button
              type="button"
              className="director-finder-expand"
              title={m.finderExpand}
              onClick={(event) => {
                event.stopPropagation()
                toggleExpanded(id)
              }}
            >
              {isOpen ? <ChevronDown /> : <ChevronRight />}
            </button>
          ) : (
            <span className="director-finder-expand" />
          )}
          <span className="director-finder-text">
            <span className="director-finder-codes">
              {code(pair.aheadCarIdx)} · {code(pair.behindCarIdx)}
            </span>
            <span className="director-finder-pos">
              {isTrain
                ? m.finderTrain(first.classPosition, last.classPosition, members.length)
                : `P${first.classPosition} / P${last.classPosition}`}
              {group.isLead && <span className="director-finder-badge">{m.finderLead}</span>}
            </span>
          </span>
          <span className="director-finder-figures">
            <span className="director-num director-finder-gap">{formatGap(pair.gapSec, 0)}</span>
            <Trend sec={group.trends[pairIndex] ?? null} />
          </span>
          <span className="director-pick-cell">
            <button
              type="button"
              className={`director-pick-btn ${isPair ? 'selected' : ''}`}
              title={m.finderSetPair}
              onClick={(event) => {
                event.stopPropagation()
                onBattle({ aCarIdx: pair.aheadCarIdx, bCarIdx: pair.behindCarIdx })
              }}
            >
              <Swords />
            </button>
            <button
              type="button"
              className={`director-pick-btn ${focusCarIdx === pair.behindCarIdx ? 'selected' : ''}`}
              title={m.finderSetFocus}
              onClick={(event) => {
                event.stopPropagation()
                onFocus(pair.behindCarIdx)
              }}
            >
              <Crosshair />
            </button>
          </span>
        </div>
        {isOpen && (
          <div className="director-finder-details">
            {group.gaps.map((gap, i) => (
              <div key={group.carIdxs[i + 1]} className="director-finder-detail">
                <span className="director-finder-detail-cars">
                  P{cars.get(group.carIdxs[i])?.classPosition} {code(group.carIdxs[i])} · P
                  {cars.get(group.carIdxs[i + 1])?.classPosition} {code(group.carIdxs[i + 1])}
                </span>
                <span className="director-num director-finder-gap">{formatGap(gap, 0)}</span>
                <Trend sec={group.trends[i]} />
              </div>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="director-monitor">
      <div className="director-fields director-fields-two">
        <Field label={m.finderMaxGap}>
          <NumberInput
            value={settings.maxGapSec}
            min={range?.min}
            max={range?.max}
            step={0.1}
            onChange={(value) => onChange({ maxGapSec: Math.round(value * 10) / 10 })}
          />
        </Field>
        <ToggleSwitch
          checked={settings.includeLapped}
          label={m.finderLapped}
          onChange={(includeLapped) => onChange({ includeLapped })}
        />
        <ToggleSwitch
          checked={settings.sortByGap}
          label={m.finderSortByGap}
          onChange={(sortByGap) => onChange({ sortByGap })}
        />
      </div>
      {groups.length > 0 ? (
        <div className="director-finder-list">{groups.map(row)}</div>
      ) : (
        <p className="hint">{m.finderEmpty(settings.maxGapSec)}</p>
      )}
    </div>
  )
}
