import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowDown, ArrowUp, Star } from 'lucide-react'
import type {
  DirectorCar,
  DirectorClass,
  DirectorFrame,
  DirectorSession,
  DirectorSettings,
  DirectorSync,
  TowerMode
} from '../../../../shared/director'
import { SyncBadge } from '../SyncBadge'
import { energyLapsLeft, energyText, flagKind, formatClock, formatGap, formatIRating, formatLapTime, positionsGained, shortCompoundName, showsTeamNames } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { clamp01 } from '../../../../shared/utils'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { useFlip } from '../useFlip'
import { watchLap, type LapWatch } from '../lapFlyout'
import { isQualifying, sessionLabel, sessionProgress } from '../sessionFormat'
import { stagger } from '../anim'

const m = messages.broadcast

// Late rows (e.g. a car that joins the list) should not wait long for their slide-in.
const MAX_STAGGER_INDEX = 12

interface SessionHeadProps {
  session: DirectorSession
  lapsToGoFrom: number | null
  elapsed: boolean
  // Only for a single class. With more classes it is in each class header.
  sof: string | null
  sync: DirectorSync
  replayBadge: boolean
}

function SessionHead({ session, lapsToGoFrom, elapsed, sof, sync, replayBadge }: SessionHeadProps) {
  const main = sessionProgress(session, lapsToGoFrom)
  const flag = flagKind(session.flags)
  const lapRace = session.lapsTotal !== null && session.lapsTotal > 0
  const elapsedText = elapsed && lapRace && session.raceElapsedSec !== null ? formatClock(session.raceElapsedSec) : null
  return (
    <div className="bc-tower-head">
      <div className="bc-tower-head-main">
        <span className="bc-tower-head-type">
          {sessionLabel(session.type)}
          <SyncBadge sync={sync} showReplay={replayBadge} />
        </span>
        <span className="bc-tower-head-value">{main}</span>
      </div>
      {(elapsedText || sof) && (
        <div className="bc-tower-head-sub">
          <span>{sof && m.towerSof(sof)}</span>
          <span>{elapsedText}</span>
        </div>
      )}
      {/* Keyed so a flag change wipes in again. Green only shows as a thin bar. */}
      {flag && (
        <div key={flag} className={`bc-tower-flag bc-tower-flag-${flag}`}>
          {flag !== 'green' && <span className="bc-tower-flag-text">{m.towerFlags[flag]}</span>}
        </div>
      )}
    </div>
  )
}

interface CellValue {
  text: string
  className?: string
  // Arrow before the text, for positions gained or lost.
  icon?: 'up' | 'down'
  // Small muted text after the value.
  sub?: string
  // 0..1, thin bar below the value.
  bar?: number
}

function compoundText(name: string | null): string {
  return name ? shortCompoundName(name) : '–'
}

export function gainedValue(gained: number | null): CellValue {
  if (!gained) return { text: '–' }
  return gained > 0
    ? { text: String(gained), className: 'bc-tower-gained', icon: 'up' }
    : { text: String(-gained), className: 'bc-tower-lost', icon: 'down' }
}

export function CellText({ value }: { value: CellValue }) {
  const Icon = value.icon === 'up' ? ArrowUp : value.icon === 'down' ? ArrowDown : null
  return (
    <>
      {Icon && <Icon className="bc-gain-icon" strokeWidth={2.5} />}
      {value.text}
    </>
  )
}

function rowValue(car: DirectorCar, mode: TowerMode, isRace: boolean, isLeader: boolean): CellValue {
  switch (mode) {
    case 'interval':
    case 'gap': {
      if (isLeader) return isRace ? { text: m.towerLeader } : { text: formatLapTime(car.bestLapTime) }
      const text =
        mode === 'interval'
          ? formatGap(car.intervalSec, car.lapsDownToAhead)
          : formatGap(car.gapToClassLeaderSec, car.lapsDownToLeader)
      return { text }
    }
    case 'last': {
      const fastest = car.isClassFastestLap && car.lastLapTime > 0 && car.lastLapTime === car.bestLapTime
      return { text: formatLapTime(car.lastLapTime), className: fastest ? 'bc-tower-fastest' : undefined }
    }
    case 'best':
      return {
        text: formatLapTime(car.bestLapTime),
        className: car.isClassFastestLap ? 'bc-tower-fastest' : undefined
      }
    case 'pits':
      return { text: String(car.pitStops) }
    case 'tires':
      return { text: compoundText(car.tireCompoundName) }
    case 'p2p':
      if (!car.p2p) return { text: '–' }
      return { text: `${car.p2p.remainingSec}s`, className: car.p2p.active ? 'bc-tower-p2p-active' : undefined }
    case 'positions':
      return gainedValue(positionsGained(car))
    case 'energy': {
      const laps = energyLapsLeft(car.energy)
      return {
        text: energyText(car.energy) ?? '–',
        sub: laps !== null ? `~${laps}` : undefined,
        bar: car.energy?.vePct != null ? car.energy.vePct / 100 : undefined
      }
    }
  }
}

function flyoutClass(car: DirectorCar, lapTime: number): string {
  if (lapTime !== car.bestLapTime) return ''
  return car.isClassFastestLap ? 'bc-tower-fastest' : 'bc-tower-personal-best'
}

interface LapFlyout {
  text: string
  className: string
  key: number
  // Slides back behind the row, removed at the end of that animation.
  leaving: boolean
}

// Lap time sliding out of the row after each lap. null flyoutSec = off.
const SYNC_JUMP_SEC = 5

// Counts jumps of the shown moment: live <-> replay, or seeking in the replay. Rows are new after
// a jump, so they do not flash or show lap times for all cars at once.
function useSyncJumps(sync: DirectorSync): number {
  const last = useRef({ mode: sync.mode, timeSec: sync.pictureTimeSec, jumps: 0 })
  const previous = last.current
  const seeked =
    previous.timeSec !== null && sync.pictureTimeSec !== null && Math.abs(sync.pictureTimeSec - previous.timeSec) > SYNC_JUMP_SEC
  const jumps = previous.mode !== sync.mode || seeked ? previous.jumps + 1 : previous.jumps
  last.current = { mode: sync.mode, timeSec: sync.pictureTimeSec, jumps }
  return jumps
}

function useLapFlyout(car: DirectorCar, flyoutSec: number | null): [LapFlyout | null, () => void] {
  const watch = useRef<LapWatch | null>(null)
  const [flyout, setFlyout] = useState<LapFlyout | null>(null)

  useEffect(() => {
    const result = watchLap(watch.current, car, Date.now())
    watch.current = result.watch
    if (result.show === null || flyoutSec === null) return
    setFlyout({ text: formatLapTime(result.show), className: flyoutClass(car, result.show), key: Date.now(), leaving: false })
  }, [car.lapsCompleted, car.lastLapTime, car.status])

  useEffect(() => {
    if (!flyout || flyout.leaving || flyoutSec === null) return
    const timer = setTimeout(() => setFlyout((current) => current && { ...current, leaving: true }), flyoutSec * 1000)
    return () => clearTimeout(timer)
  }, [flyout, flyoutSec])

  const onAnimationEnd = () => setFlyout((current) => (current?.leaving ? null : current))
  return [flyoutSec === null ? null : flyout, onAnimationEnd]
}

interface TowerRowProps {
  car: DirectorCar
  mode: TowerMode
  flyoutSec: number | null
  isRace: boolean
  // Off in qualifying: the times matter there, also of cars that are done.
  showStatus: boolean
  index: number
  onCamera: boolean
  favorite: boolean
  // Shown below the cut of its class, set apart from the rows above.
  detached: boolean
  teamName: boolean
}

function TowerRow({ car, mode, flyoutSec, isRace, showStatus, index, onCamera, favorite, detached, teamName }: TowerRowProps) {
  const [flyout, onFlyoutEnd] = useLapFlyout(car, flyoutSec)
  const lastPosition = useRef(car.classPosition)
  const [flash, setFlash] = useState<{ up: boolean; count: number } | null>(null)

  useEffect(() => {
    const last = lastPosition.current
    lastPosition.current = car.classPosition
    if (last > 0 && car.classPosition > 0 && last !== car.classPosition) {
      setFlash((current) => ({ up: car.classPosition < last, count: (current?.count ?? 0) + 1 }))
    }
  }, [car.classPosition])

  const logo = manufacturerLogoDataUri(car.manufacturerLogoKey)
  const value = rowValue(car, mode, isRace, car.classPosition === 1)
  // Cars park or leave right after the finish, so finished comes before pit and out.
  const status = showStatus && !car.finished ? car.status : 'running'
  const out = status === 'out'
  const badge = status === 'pit' ? m.towerPit : out ? m.towerOut : null
  return (
    <div
      className={`bc-tower-row bc-tower-row-in ${out ? 'bc-tower-row-out' : ''} ${
        onCamera ? 'bc-tower-row-camera' : ''
      } ${favorite ? 'bc-tower-row-favorite' : ''} ${detached ? 'bc-tower-row-detached' : ''}`}
      data-flip-key={car.carIdx}
      style={stagger(index, MAX_STAGGER_INDEX)}
    >
      {flash && <span key={flash.count} className={`bc-tower-flash ${flash.up ? 'up' : 'down'}`} />}
      {flyout && (
        <span className="bc-tower-flyout">
          <span
            key={flyout.key}
            className={`bc-tower-flyout-time ${flyout.leaving ? 'leaving' : ''} ${flyout.className}`}
            onAnimationEnd={onFlyoutEnd}
          >
            {flyout.text}
          </span>
        </span>
      )}
      <span className="bc-tower-pos">{car.classPosition || '–'}</span>
      <span className="bc-tower-color" style={{ background: car.classColorHex }} />
      <span className="bc-tower-logo">{logo && <img src={logo} alt="" />}</span>
      <span className="bc-tower-code">
        {teamName ? <span className="bc-tower-team">{car.teamName || car.code}</span> : car.code}
        {favorite && <Star className="bc-tower-star" strokeWidth={2} />}
      </span>
      <span className="bc-tower-value">
        {car.finished ? (
          <span className="bc-tower-finished bc-value-in" role="img" aria-label={m.towerCarFinished} />
        ) : badge ? (
          <span key={badge} className={`bc-tower-badge bc-value-in bc-tower-badge-${status}`}>
            {badge}
          </span>
        ) : (
          // Outer key: mode switch, rows change one after another. Inner key: new lap time slides in.
          <span key={mode} className="bc-tower-mode-in" style={stagger(index, MAX_STAGGER_INDEX)}>
            <span key={mode === 'last' || mode === 'best' ? value.text : undefined} className={`bc-value-in ${value.className ?? ''}`}>
              <CellText value={value} />
              {value.sub && <small className="bc-tower-sub">{value.sub}</small>}
              {value.bar !== undefined && (
                <span className="bc-tower-bar">
                  <span style={{ transform: `scaleX(${clamp01(value.bar)})` }} />
                </span>
              )}
            </span>
          </span>
        )}
      </span>
    </div>
  )
}

function classCars(cars: DirectorCar[], classId: number): DirectorCar[] {
  return cars
    .filter((car) => car.classId === classId)
    .sort((a, b) => (a.classPosition || Infinity) - (b.classPosition || Infinity))
}

// Top `limit` cars of the class. Pinned cars below the cut (camera car, favorite) take the last rows.
// The class leader always stays. With only one row they come on top of it.
function visibleCars(cars: DirectorCar[], classId: number, limit: number, pinned: number[]): DirectorCar[] {
  const all = classCars(cars, classId)
  const top = all.slice(0, limit)
  const extra = all.filter((car) => pinned.includes(car.carIdx) && !top.includes(car))
  if (extra.length === 0) return top
  const keep = limit >= 2 ? Math.max(1, limit - extra.length) : limit
  return [...top.slice(0, keep), ...extra]
}

// Rotation goes through all classes, starting at the main class.
function useRotation(classes: DirectorClass[], mainClassId: number | undefined, settings: DirectorSettings['tower']): number | undefined {
  const [step, setStep] = useState(0)
  const enabled = settings.classRotation && classes.length > 1

  useEffect(() => {
    setStep(0)
    if (!enabled) return
    const timer = setInterval(() => setStep((current) => current + 1), settings.classRotationSec * 1000)
    return () => clearInterval(timer)
  }, [enabled, mainClassId, settings.classRotationSec])

  if (!enabled || mainClassId === undefined) return mainClassId
  const start = Math.max(0, classes.findIndex((entry) => entry.classId === mainClassId))
  return classes[(start + step) % classes.length]?.classId
}

interface TowerGraphicProps {
  frame: DirectorFrame
  settings: DirectorSettings['tower']
  lapsToGoFrom: number | null
  // null = strongest class.
  mainClassId: number | null
  // null = no favorite or highlight off.
  favoriteCarIdx: number | null
}

export function TowerGraphic({ frame, settings, lapsToGoFrom, mainClassId, favoriteCarIdx }: TowerGraphicProps) {
  const listRef = useRef<HTMLDivElement>(null)
  useFlip(listRef)
  const syncJumps = useSyncJumps(frame.sync)

  const { classes, session } = frame
  const main = classes.find((entry) => entry.classId === mainClassId) ?? classes[0]
  const shownClassId = useRotation(classes, main?.classId, settings)
  const shown = classes.find((entry) => entry.classId === shownClassId) ?? main
  if (!shown) return null

  const teamNames = showsTeamNames(frame, settings.towerTeamNames)
  const multiclass = classes.length > 1
  const mixed = settings.classView === 'mixed'
  const others = multiclass && mixed && settings.otherClassCars > 0 ? classes.filter((entry) => entry !== shown) : []
  const cameraCarIdx = frame.camera?.carIdx ?? null
  const pinned = [cameraCarIdx, favoriteCarIdx].filter((carIdx): carIdx is number => carIdx !== null)
  const otherRows = others.map((entry) => ({
    info: entry,
    cars: visibleCars(frame.cars, entry.classId, settings.otherClassCars, pinned)
  }))
  const otherRowCount = otherRows.reduce((sum, entry) => sum + entry.cars.length, 0)
  const mainCars = visibleCars(frame.cars, shown.classId, Math.max(1, settings.maxRows - otherRowCount), pinned)

  const sofText = (info: DirectorClass) => (settings.towerSof ? formatIRating(info.strengthOfField) : null)
  let index = 0
  const section = (info: DirectorClass, cars: DirectorCar[], isMain: boolean) => (
    // Keyed by class, so a class switch wipes the header and lets the rows slide in again.
    <div key={`${isMain ? 'main' : 'other'}-${info.classId}`} className={`bc-tower-section ${isMain ? 'main' : 'other'}`}>
      {multiclass && (
        <div className="bc-tower-class" style={{ '--class-color': info.colorHex } as CSSProperties}>
          {info.className}
          {sofText(info) && <span className="bc-tower-class-sof">{m.towerSof(sofText(info)!)}</span>}
        </div>
      )}
      {cars.map((car, i) => (
        <TowerRow
          key={`${car.carIdx}:${syncJumps}`}
          car={car}
          mode={settings.mode}
          flyoutSec={settings.lapFlyout ? settings.lapFlyoutSec : null}
          isRace={session.isRace}
          showStatus={!isQualifying(session.type)}
          index={index++}
          onCamera={car.carIdx === cameraCarIdx}
          favorite={car.carIdx === favoriteCarIdx}
          detached={i > 0 && car.classPosition - cars[i - 1].classPosition > 1}
          teamName={teamNames}
        />
      ))}
    </div>
  )

  return (
    <div className={`bc-tower ${teamNames ? 'teams' : ''}`}>
      {settings.towerHeader && (
        <SessionHead
          session={session}
          lapsToGoFrom={lapsToGoFrom}
          elapsed={settings.towerElapsed}
          sof={multiclass ? null : sofText(shown)}
          sync={frame.sync}
          replayBadge={settings.towerReplayBadge}
        />
      )}
      {/* Only the text is keyed, so the background stays while the mode changes. */}
      <div className="bc-tower-mode">
        <span key={settings.mode} className="bc-tower-mode-text">
          {m.towerModes[settings.mode]}
        </span>
      </div>
      <div ref={listRef} className="bc-tower-list">
        {section(shown, mainCars, true)}
        {otherRows.filter((entry) => entry.cars.length > 0).map((entry) => section(entry.info, entry.cars, false))}
      </div>
    </div>
  )
}
