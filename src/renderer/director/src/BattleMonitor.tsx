import { ArrowDown, ArrowUp, X } from 'lucide-react'
import {
  DIRECTOR_SETTING_RANGES,
  type BattlePair,
  type DirectorFrame,
  type DirectorSettings
} from '../../../shared/director'
import { formatGap } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'
import { NumberInput } from '../../control/src/Elements'
import { CarLabel } from './CarLabel'
import { Field } from './Panel'

const m = messages.director

interface BattleMonitorProps {
  pair: BattlePair | null
  frame: DirectorFrame | null
  settings: DirectorSettings | null
  onClear: () => void
  onTrendLaps: (laps: number) => void
  onLapCount: (laps: number) => void
  trendVisible: boolean
  onTrendVisible: (visible: boolean) => void
}

function formatTrend(sec: number): string {
  return `${sec < 0 ? '-' : '+'}${Math.abs(sec).toFixed(3)}${m.perLap}`
}

// Always visible, also when the battle graphic is not on air.
export function BattleMonitor({
  pair,
  frame,
  settings,
  onClear,
  onTrendLaps,
  onLapCount,
  trendVisible,
  onTrendVisible
}: BattleMonitorProps) {
  const range = DIRECTOR_SETTING_RANGES.trendLaps
  const lapRange = DIRECTOR_SETTING_RANGES.lapCount
  const trendInput = settings && (
    <div className="director-fields director-fields-two">
      <Field label={m.trendLaps}>
        <NumberInput value={settings.battle.trendLaps} min={range?.min} max={range?.max} onChange={onTrendLaps} />
      </Field>
      <Field label={m.lapTimesCount}>
        <NumberInput value={settings.lapTimes.lapCount} min={lapRange?.min} max={lapRange?.max} onChange={onLapCount} />
      </Field>
    </div>
  )

  if (!pair) {
    return (
      <div className="director-monitor">
        <p className="hint">{m.battleHint}</p>
        {trendInput}
      </div>
    )
  }

  const battle = frame?.battle ?? null
  const car = (carIdx: number) => frame?.cars.find((entry) => entry.carIdx === carIdx)
  const ahead = car(battle?.aheadCarIdx ?? pair.aCarIdx)
  const behind = car(battle?.behindCarIdx ?? pair.bCarIdx)
  const trend = battle?.trendPerLapSec ?? null
  const gapText = battle ? formatGap(battle.gapSec, battle.lapsDown) : ''

  return (
    <div className="director-monitor">
      <div className="director-monitor-row">
        <CarLabel car={ahead} />
        <span className="director-monitor-gap">{gapText || m.measuring}</span>
        <CarLabel car={behind} />
        <button type="button" className="overlay-in-line-button" title={m.battleClear} onClick={onClear}>
          <X />
        </button>
      </div>
      <div className="director-monitor-details">
        <button
          type="button"
          className={`director-air-btn director-trend-btn ${trendVisible ? 'on-air' : ''}`}
          title={m.trendToggleHint}
          onClick={() => onTrendVisible(!trendVisible)}
        >
          {trendVisible ? m.trendShown : m.trendHidden}
        </button>
        {trend !== null && (
          <span className={trend < 0 ? 'director-closing' : 'director-pulling'}>
            {trend < 0 ? <ArrowDown /> : <ArrowUp />}
            {formatTrend(trend)}
          </span>
        )}
        {battle?.lapsToCatch != null && <span>{m.lapsToCatch(battle.lapsToCatch)}</span>}
        {battle && battle.history.length > 0 && (
          <span className="director-monitor-history">
            {m.history}: {battle.history.slice(-6).map((gap) => gap.toFixed(2)).join(' · ')}
          </span>
        )}
        {trendInput}
      </div>
    </div>
  )
}
