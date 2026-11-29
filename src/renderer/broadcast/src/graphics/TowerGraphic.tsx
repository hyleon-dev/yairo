import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { DirectorCar, DirectorClass, DirectorFrame, DirectorSession, DirectorSettings, TowerMode } from '../../../../shared/director'
import { flagKind, formatGap, formatLapTime } from '../../../../shared/directorFormat'
import { messages } from '../../../../shared/messages'
import { manufacturerLogoDataUri } from '../../../overlay/src/manufacturerLogos/registry'
import { useFlip } from '../useFlip'
import { sessionLabel, sessionProgress } from '../sessionFormat'
import { stagger } from '../anim'

const m = messages.broadcast

// Late rows (e.g. a car that joins the list) should not wait long for their slide-in.
const MAX_STAGGER_INDEX = 12

function SessionHead({ session }: { session: DirectorSession }) {
  const main = sessionProgress(session)
  const flag = flagKind(session.flags)
  return (
    <div className="bc-tower-head">
      <div className="bc-tower-head-main">
        <span className="bc-tower-head-type">{sessionLabel(session.type)}</span>
        <span className="bc-tower-head-value">{main}</span>
      </div>
      {/* Keyed so a flag change wipes in again. Green only shows as a thin bar. */}
      {flag && (
        <div key={flag} className={`bc-tower-flag bc-tower-flag-${flag}`}>
          {flag !== 'green' && m.towerFlags[flag]}
        </div>
      )}
    </div>
  )
}

interface CellValue {
  text: string
  className?: string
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
    case 'positions': {
      if (car.startClassPosition === null || car.classPosition <= 0) return { text: '–' }
      const gained = car.startClassPosition - car.classPosition
      if (gained === 0) return { text: '–' }
      return gained > 0
        ? { text: `▲ ${gained}`, className: 'bc-tower-gained' }
        : { text: `▼ ${-gained}`, className: 'bc-tower-lost' }
    }
  }
}

interface TowerRowProps {
  car: DirectorCar
  mode: TowerMode
  isRace: boolean
  index: number
  onCamera: boolean
  favorite: boolean
  // Shown below the cut of its class, set apart from the rows above.
  detached: boolean
}

function TowerRow({ car, mode, isRace, index, onCamera, favorite, detached }: TowerRowProps) {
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
  const badge = car.status === 'pit' ? m.towerPit : car.status === 'out' ? m.towerOut : null
  return (
    <div
      className={`bc-tower-row bc-tower-row-in ${car.status === 'out' ? 'bc-tower-row-out' : ''} ${
        onCamera ? 'bc-tower-row-camera' : ''
      } ${favorite ? 'bc-tower-row-favorite' : ''} ${detached ? 'bc-tower-row-detached' : ''}`}
      data-flip-key={car.carIdx}
      style={stagger(index, MAX_STAGGER_INDEX)}
    >
      {flash && <span key={flash.count} className={`bc-tower-flash ${flash.up ? 'up' : 'down'}`} />}
      <span className="bc-tower-pos">{car.classPosition || '–'}</span>
      <span className="bc-tower-color" style={{ background: car.classColorHex }} />
      <span className="bc-tower-logo">{logo && <img src={logo} alt="" />}</span>
      <span className="bc-tower-code">
        {car.code}
        {favorite && <span className="bc-tower-star">★</span>}
      </span>
      <span className="bc-tower-value">
        {badge ? (
          <span key={badge} className={`bc-tower-badge bc-value-in bc-tower-badge-${car.status}`}>
            {badge}
          </span>
        ) : (
          // Outer key: mode switch, rows change one after another. Inner key: new lap time slides in.
          <span key={mode} className="bc-tower-mode-in" style={stagger(index, MAX_STAGGER_INDEX)}>
            <span key={mode === 'last' || mode === 'best' ? value.text : undefined} className={`bc-value-in ${value.className ?? ''}`}>
              {value.text}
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
  // null = strongest class.
  mainClassId: number | null
  // null = no favorite or highlight off.
  favoriteCarIdx: number | null
}

export function TowerGraphic({ frame, settings, mainClassId, favoriteCarIdx }: TowerGraphicProps) {
  const listRef = useRef<HTMLDivElement>(null)
  useFlip(listRef)

  const { classes, session } = frame
  const main = classes.find((entry) => entry.classId === mainClassId) ?? classes[0]
  const shownClassId = useRotation(classes, main?.classId, settings)
  const shown = classes.find((entry) => entry.classId === shownClassId) ?? main
  if (!shown) return null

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

  let index = 0
  const section = (info: DirectorClass, cars: DirectorCar[], isMain: boolean) => (
    // Keyed by class, so a class switch wipes the header and lets the rows slide in again.
    <div key={`${isMain ? 'main' : 'other'}-${info.classId}`} className={`bc-tower-section ${isMain ? 'main' : 'other'}`}>
      {multiclass && (
        <div className="bc-tower-class" style={{ '--class-color': info.colorHex } as CSSProperties}>
          {info.className}
        </div>
      )}
      {cars.map((car, i) => (
        <TowerRow
          key={car.carIdx}
          car={car}
          mode={settings.mode}
          isRace={session.isRace}
          index={index++}
          onCamera={car.carIdx === cameraCarIdx}
          favorite={car.carIdx === favoriteCarIdx}
          detached={i > 0 && car.classPosition - cars[i - 1].classPosition > 1}
        />
      ))}
    </div>
  )

  return (
    <div className="bc-tower">
      <SessionHead session={session} />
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
