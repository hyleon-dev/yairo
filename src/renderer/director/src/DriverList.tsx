import { Crosshair, IdCard, Star, Video } from 'lucide-react'
import type { BattlePair, DirectorFrame } from '../../../shared/director'
import { formatGap, formatLapTime } from '../../../shared/directorFormat'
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
  onFavorite
}: DriverListProps) {
  if (!frame || frame.cars.length === 0) return <p className="hint">{m.noData}</p>

  const multiclass = frame.classes.length > 1
  return (
    <table className="director-drivers">
      <thead>
        <tr>
          <th>{m.colPos}</th>
          {multiclass && <th>{m.colClass}</th>}
          <th>{m.colNumber}</th>
          <th>{m.colCode}</th>
          <th className="director-col-name">{m.colName}</th>
          <th>{frame.session.isRace ? m.colGap : m.colGapBest}</th>
          <th>{m.colInterval}</th>
          <th>{m.colLast}</th>
          <th>{m.colBest}</th>
          <th>{m.colPits}</th>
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
            <td className="director-col-name">{car.name}</td>
            <td className="director-num">{formatGap(car.gapToClassLeaderSec, car.lapsDownToLeader)}</td>
            <td className="director-num">{formatGap(car.intervalSec, car.lapsDownToAhead)}</td>
            <td className="director-num">{formatLapTime(car.lastLapTime)}</td>
            <td className={`director-num ${car.isClassFastestLap ? 'director-fastest' : ''}`}>
              {formatLapTime(car.bestLapTime)}
            </td>
            <td className="director-num">{car.status === 'pit' ? m.inPit : car.status === 'out' ? m.out : car.pitStops}</td>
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
            </td>
            <td>{car.carIdx === frame.camera?.carIdx && <Video className="director-camera-icon" aria-label={m.camera} />}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}
