import { Crosshair, IdCard, Star, Swords, TriangleAlert, Video } from 'lucide-react'
import type { BattlePair, DirectorFrame } from '../../../shared/director'
import { formatGap, formatIRating, formatLapTime, formatPositionsGained, positionsGained } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'

const m = messages.director

interface DriverListProps {
  frame: DirectorFrame | null
  // Points the sim camera at the car. Undefined if the sim has no camera control.
  onSelect?: (carIdx: number) => void
  // -1 = slot not picked yet
  battle: BattlePair | null
  onBattle: (slot: 'a' | 'b', carIdx: number) => void
  focusCarIdx: number | null
  onFocus: (carIdx: number) => void
  lowerThirdCarIdx: number | null
  onLowerThird: (carIdx: number) => void
  favoriteCarIdx: number | null
  onFavorite: (carIdx: number) => void
  rivalCarIdxs: number[]
  onRival: (carIdx: number) => void
}

function GainedCell({ gained }: { gained: number | null }) {
  const className = gained ? (gained > 0 ? 'director-gained' : 'director-lost') : ''
  return <td className={`director-num ${className}`}>{formatPositionsGained(gained)}</td>
}

export function DriverList({
  frame,
  onSelect,
  battle,
  onBattle,
  focusCarIdx,
  onFocus,
  lowerThirdCarIdx,
  onLowerThird,
  favoriteCarIdx,
  onFavorite,
  rivalCarIdxs,
  onRival
}: DriverListProps) {
  if (!frame || frame.cars.length === 0) return <p className="hint">{m.noData}</p>

  const multiclass = frame.classes.length > 1
  const { isRace } = frame.session
  const hasRatings = frame.cars.some((car) => formatIRating(car.iRating) !== null || car.licString)
  return (
    <table className="director-drivers">
      <thead>
        <tr>
          <th>{m.colPos}</th>
          {multiclass && <th>{m.colClass}</th>}
          <th>{m.colNumber}</th>
          <th>{m.colCode}</th>
          <th className="director-col-name">{m.colName}</th>
          {hasRatings && <th>{m.colIRating}</th>}
          {hasRatings && <th>{m.colSafetyRating}</th>}
          <th>{frame.session.isRace ? m.colGap : m.colGapBest}</th>
          <th>{m.colInterval}</th>
          <th>{m.colLast}</th>
          <th>{m.colBest}</th>
          <th>{m.colPits}</th>
          {isRace && <th>{m.colGained}</th>}
          <th>{m.colBattle}</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {frame.cars.map((car) => (
          <tr
            key={car.carIdx}
            className={`director-driver-${car.status} ${onSelect ? 'director-driver-selectable' : ''} ${
              car.carIdx === frame.camera?.carIdx ? 'director-driver-on-camera' : ''
            }`}
            title={onSelect ? m.cameraToCar : undefined}
            onClick={onSelect ? () => onSelect(car.carIdx) : undefined}
          >
            <td className="director-num">{car.position || '–'}</td>
            {multiclass && (
              <td>
                <span className="director-class" style={{ borderLeftColor: car.classColorHex }}>
                  {car.className} {car.classPosition || '–'}
                </span>
              </td>
            )}
            <td className="director-num">{car.carNumber}</td>
            <td
              className="director-code"
              style={multiclass ? { borderLeftColor: car.classColorHex } : undefined}
            >
              {car.code}
            </td>
            <td className="director-col-name">
              {car.incident && (
                <span className="director-incident" title={m.incidentHint[car.incident]}>
                  <TriangleAlert />
                </span>
              )}
              {car.name}
            </td>
            {hasRatings && <td className="director-num">{formatIRating(car.iRating) ?? '–'}</td>}
            {hasRatings && (
              <td>
                {car.licString && (
                  <span className="director-license" style={{ borderColor: car.licColorHex ?? undefined }}>
                    {car.licString}
                  </span>
                )}
              </td>
            )}
            <td className="director-num">{formatGap(car.gapToClassLeaderSec, car.lapsDownToLeader)}</td>
            <td className="director-num">{formatGap(car.intervalSec, car.lapsDownToAhead)}</td>
            <td className="director-num">{formatLapTime(car.lastLapTime)}</td>
            <td className={`director-num ${car.isClassFastestLap ? 'director-fastest' : ''}`}>
              {formatLapTime(car.bestLapTime)}
            </td>
            <td className="director-num">{car.status === 'pit' ? m.inPit : car.status === 'out' ? m.out : car.pitStops}</td>
            {isRace && <GainedCell gained={positionsGained(car)} />}
            <td className="director-pick-cell">
              {(['a', 'b'] as const).map((slot) => {
                const selected = (slot === 'a' ? battle?.aCarIdx : battle?.bCarIdx) === car.carIdx
                return (
                  <button
                    key={slot}
                    type="button"
                    className={`director-pick-btn ${selected ? 'selected' : ''}`}
                    title={slot === 'a' ? m.battleA : m.battleB}
                    onClick={(event) => {
                      event.stopPropagation()
                      onBattle(slot, car.carIdx)
                    }}
                  >
                    {slot.toUpperCase()}
                  </button>
                )
              })}
              <button
                type="button"
                className={`director-pick-btn ${car.carIdx === focusCarIdx ? 'selected' : ''}`}
                title={m.gapsFocus}
                onClick={(event) => {
                  event.stopPropagation()
                  onFocus(car.carIdx)
                }}
              >
                <Crosshair />
              </button>
              <button
                type="button"
                className={`director-pick-btn ${car.carIdx === lowerThirdCarIdx ? 'selected' : ''}`}
                title={m.lowerThirdPick}
                onClick={(event) => {
                  event.stopPropagation()
                  onLowerThird(car.carIdx)
                }}
              >
                <IdCard />
              </button>
              <button
                type="button"
                className={`director-pick-btn director-pick-favorite ${car.carIdx === favoriteCarIdx ? 'selected' : ''}`}
                title={m.favoritePick}
                onClick={(event) => {
                  event.stopPropagation()
                  onFavorite(car.carIdx)
                }}
              >
                <Star />
              </button>
              <button
                type="button"
                className={`director-pick-btn ${rivalCarIdxs.includes(car.carIdx) ? 'selected' : ''}`}
                title={m.rivalPick}
                disabled={favoriteCarIdx === null || car.carIdx === favoriteCarIdx}
                onClick={(event) => {
                  event.stopPropagation()
                  onRival(car.carIdx)
                }}
              >
                <Swords />
              </button>
            </td>
            <td>{car.carIdx === frame.camera?.carIdx && <Video className="director-camera-icon" aria-label={m.camera} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
