import type {
  DirectorCar,
  DirectorEvent,
  DirectorEventCar,
  DirectorFrame,
  EventFlag
} from '../../shared/director'
import { flagKind, passedCarsOf } from '../../shared/directorFormat'

export type DetectedEvent = Omit<DirectorEvent, 'id'>

function eventCar(car: DirectorCar): DirectorEventCar {
  return {
    carIdx: car.carIdx,
    code: car.code,
    name: car.name,
    classPosition: car.classPosition,
    className: car.className,
    classColorHex: car.classColorHex,
    manufacturerLogoKey: car.manufacturerLogoKey
  }
}

function classBest(cars: DirectorCar[], classId: number): DirectorCar | null {
  let best: DirectorCar | null = null
  for (const car of cars) {
    if (car.classId !== classId || !(car.bestLapTime > 0)) continue
    if (!best || car.bestLapTime < best.bestLapTime) best = car
  }
  return best
}

// Local yellows come and go all the time, they are no event.
function eventFlag(flags: number): EventFlag | null {
  const kind = flagKind(flags)
  return kind === 'yellow' ? null : kind
}

// Seconds in which further overtakes of the same car join its last overtake event.
export const OVERTAKE_MERGE_SEC = 3

// Joins a later overtake of the same car into the earlier event, e.g. two crashed cars passed one by one.
export function mergeOvertake(earlier: DirectorEvent, later: DetectedEvent): DirectorEvent {
  const passed = [...passedCarsOf(earlier)]
  for (const car of passedCarsOf(later)) if (!passed.some((entry) => entry.carIdx === car.carIdx)) passed.push(car)
  return { ...earlier, passedCars: passed, toPosition: later.toPosition, car: later.car }
}

// Overtakes of the same two cars, either way round, count once per cooldown. Keeps a
// side-by-side fight from filling the log and the banner.
export class OvertakeCooldown {
  private lastTimeByPair = new Map<string, number>()

  reset(): void {
    this.lastTimeByPair.clear()
  }

  allow(aCarIdx: number, bCarIdx: number, timeSec: number, cooldownSec: number): boolean {
    if (cooldownSec <= 0) return true
    const key = aCarIdx < bCarIdx ? `${aCarIdx}-${bCarIdx}` : `${bCarIdx}-${aCarIdx}`
    const last = this.lastTimeByPair.get(key)
    // Earlier time = new session or replay.
    if (last !== undefined && timeSec >= last && timeSec - last < cooldownSec) return false
    this.lastTimeByPair.set(key, timeSec)
    return true
  }
}

// Finds events by comparing two director frames. Starts fresh with each session.
export class EventDetector {
  private last: DirectorFrame | null = null
  private pitEntryTimeByCarIdx = new Map<number, number>()
  private wonClassIds = new Set<number>()

  reset(): void {
    this.last = null
    this.pitEntryTimeByCarIdx.clear()
    this.wonClassIds.clear()
  }

  update(frame: DirectorFrame): DetectedEvent[] {
    const last = this.last
    if (last && (last.session.sessionNum !== frame.session.sessionNum || frame.session.timeSec < last.session.timeSec)) {
      this.reset()
    }
    const prev = this.last
    this.last = frame
    if (!prev) return []

    const time = frame.session.timeSec
    const base = { sessionTimeSec: time, car: null, otherCar: null }
    const events: DetectedEvent[] = []
    const prevByIdx = new Map(prev.cars.map((car) => [car.carIdx, car]))
    const racing = frame.session.isRace && frame.session.state === 'racing'

    for (const info of frame.classes) {
      const before = classBest(prev.cars, info.classId)
      const now = classBest(frame.cars, info.classId)
      if (now && (!before || now.bestLapTime < before.bestLapTime)) {
        events.push({
          ...base,
          type: 'fastestLap',
          car: eventCar(now),
          lapTime: now.bestLapTime,
          improvementSec: before ? before.bestLapTime - now.bestLapTime : null
        })
      }
    }

    if (racing) {
      for (const info of frame.classes) {
        const oldLeader = prev.cars.find((car) => car.classId === info.classId && car.classPosition === 1)
        const newLeader = frame.cars.find((car) => car.classId === info.classId && car.classPosition === 1)
        if (oldLeader && newLeader && oldLeader.carIdx !== newLeader.carIdx) {
          events.push({ ...base, type: 'leader', car: eventCar(newLeader), otherCar: eventCar(oldLeader) })
        }
      }

      for (const car of frame.cars) {
        const before = prevByIdx.get(car.carIdx)
        if (!before || before.classPosition <= 0 || car.classPosition <= 0) continue
        if (car.classPosition >= before.classPosition || car.classPosition === 1) continue
        if (before.status !== 'running' || car.status !== 'running') continue
        // Cars between the old and the new position that are behind now. Moves around a pit stop are no overtake.
        const passed = prev.cars
          .filter(
            (other) =>
              other.classId === car.classId &&
              other.classPosition >= car.classPosition &&
              other.classPosition < before.classPosition &&
              other.status === 'running'
          )
          .sort((a, b) => a.classPosition - b.classPosition)
          .flatMap((other) => {
            const now = frame.cars.find((entry) => entry.carIdx === other.carIdx)
            return now && now.status === 'running' && now.classPosition > car.classPosition ? [now] : []
          })
        if (passed.length === 0) continue
        events.push({
          ...base,
          type: 'overtake',
          car: eventCar(car),
          otherCar: eventCar(passed[0]),
          passedCars: passed.map(eventCar),
          fromPosition: before.classPosition,
          toPosition: car.classPosition
        })
      }

      for (const car of frame.cars) {
        const before = prevByIdx.get(car.carIdx)
        if (!before) continue
        if (before.status === 'running' && car.status === 'pit') {
          this.pitEntryTimeByCarIdx.set(car.carIdx, time)
          events.push({ ...base, type: 'pit', car: eventCar(car), pit: 'in' })
        } else if (before.status === 'pit' && car.status === 'running') {
          const entry = this.pitEntryTimeByCarIdx.get(car.carIdx)
          this.pitEntryTimeByCarIdx.delete(car.carIdx)
          events.push({
            ...base,
            type: 'pit',
            car: eventCar(car),
            pit: 'out',
            pitLaneSec: entry === undefined ? null : time - entry
          })
        } else if (before.status !== 'out' && car.status === 'out') {
          events.push({ ...base, type: 'retire', car: eventCar(car) })
        }
      }
    }

    const flagBefore = eventFlag(prev.session.flags)
    const flagNow = eventFlag(frame.session.flags)
    if (flagNow !== flagBefore && flagNow !== null) {
      // Green only counts as a restart. The race start comes from the session state below.
      const restart = flagBefore === 'caution' || flagBefore === 'red'
      const show = flagNow !== 'green' ? flagNow !== 'white' || frame.session.isRace : restart
      if (show) events.push({ ...base, type: 'flag', flag: flagNow })
    }
    if (frame.session.isRace && frame.session.state === 'racing' && prev.session.state !== 'racing' && prev.session.state !== null) {
      events.push({ ...base, type: 'flag', flag: 'green' })
    }

    // Class winner: the class leader completes a lap under the chequered flag.
    const chequered = frame.session.state === 'checkered' || flagNow === 'checkered'
    if (frame.session.isRace && chequered) {
      for (const car of frame.cars) {
        const before = prevByIdx.get(car.carIdx)
        if (!before || car.classPosition !== 1 || this.wonClassIds.has(car.classId)) continue
        if (car.lapsCompleted <= before.lapsCompleted) continue
        this.wonClassIds.add(car.classId)
        events.push({ ...base, type: 'winner', car: eventCar(car) })
      }
    }

    return events
  }
}
