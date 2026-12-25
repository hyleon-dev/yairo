import type {
  DirectorCar,
  DirectorEvent,
  DirectorEventCar,
  DirectorEventType,
  DirectorFrame,
  DirectorSession,
  DirectorSettings,
  EventFlag
} from '../../shared/director'
import { LAPS_TO_GO_MAX, PACE_MARKS } from '../../shared/director'
import { FLAG_BITS } from '../../shared/types'
import { flagKind, involvedCarsOf, passedCarsOf } from '../../shared/directorFormat'

export type DetectedEvent = Omit<DirectorEvent, 'id' | 'type'> & { type: DirectorEventType }

export function eventCar(car: DirectorCar): DirectorEventCar {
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
// iRacing sets no white flag, so the final lap also comes from laps or time left.
function finalLapStarts(prev: DirectorSession, now: DirectorSession): boolean {
  if (!now.isRace || now.state !== 'racing') return false
  if (now.lapsToGo !== null) return now.lapsToGo === 1 && prev.lapsToGo !== 1
  // At the start, iRacing still reports 0 or -1 for a moment. Only a clock that ran down counts.
  return prev.state === 'racing' && (prev.timeRemainSec ?? 0) > 0 && now.timeRemainSec !== null && now.timeRemainSec <= 0
}

function isOneToGo(flags: number): boolean {
  return (flags & FLAG_BITS.oneLapToGreen) !== 0 && flagKind(flags) === 'caution'
}

function eventFlag(flags: number): EventFlag | null {
  const kind = flagKind(flags)
  return kind === 'yellow' ? null : kind
}

export function lapsToGoWanted(lapsToGo: number, settings: Pick<DirectorSettings['events'], 'lapsToGoAt' | 'lapsToGoEachLap'>): boolean {
  return lapsToGo === settings.lapsToGoAt || (settings.lapsToGoEachLap && lapsToGo < settings.lapsToGoAt)
}

// Seconds in which further overtakes of the same car join its last overtake event.
export const OVERTAKE_MERGE_SEC = 3

// Joins a later overtake of the same car into the earlier event, e.g. two crashed cars passed one by one.
export function mergeOvertake(earlier: DirectorEvent, later: DetectedEvent): DirectorEvent {
  const passed = [...passedCarsOf(earlier)]
  for (const car of passedCarsOf(later)) if (!passed.some((entry) => entry.carIdx === car.carIdx)) passed.push(car)
  return { ...earlier, passedCars: passed, toPosition: later.toPosition, car: later.car }
}

// Incidents of more cars at nearly the same place and time are one event.
export const INCIDENT_MERGE_SEC = 5
// iRacing hands out the wave arounds one car after another.
export const PACE_MERGE_SEC = 10
const INCIDENT_MERGE_LAPS = 0.02

function lapDistance(a: number, b: number): number {
  const diff = Math.abs(a - b) % 1
  return Math.min(diff, 1 - diff)
}

export function mergeIncident(earlier: DirectorEvent, later: DetectedEvent): DirectorEvent {
  const involved = [...involvedCarsOf(earlier)]
  for (const car of involvedCarsOf(later)) if (!involved.some((entry) => entry.carIdx === car.carIdx)) involved.push(car)
  return { ...earlier, involvedCars: involved }
}

// The later event joins the earlier log entry: more passes of the same car, more cars in one incident.
export function canJoin(earlier: DirectorEvent, later: DetectedEvent): boolean {
  if (earlier.type !== later.type || later.sessionTimeSec < earlier.sessionTimeSec) return false
  const sinceSec = later.sessionTimeSec - earlier.sessionTimeSec
  if (later.type === 'overtake') return earlier.car?.carIdx === later.car?.carIdx && sinceSec <= OVERTAKE_MERGE_SEC
  if (later.type === 'pace') return earlier.pace === later.pace && sinceSec <= PACE_MERGE_SEC
  if (later.type === 'incident') {
    return sinceSec <= INCIDENT_MERGE_SEC && lapDistance(earlier.lapDistPct ?? 0, later.lapDistPct ?? 0) < INCIDENT_MERGE_LAPS
  }
  return false
}

export function joinEvent(earlier: DirectorEvent, later: DetectedEvent): DirectorEvent {
  return later.type === 'incident' || later.type === 'pace' ? mergeIncident(earlier, later) : mergeOvertake(earlier, later)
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

// Without retired cars, a leader that dropped out can have more laps than the winner.
function highestClassLap(cars: DirectorCar[], classId: number): number {
  const laps = cars.filter((car) => car.classId === classId && (car.status !== 'out' || car.finished)).map((car) => car.lapsCompleted)
  return Math.max(...laps)
}

// Finds events by comparing two director frames. Starts fresh with each session.
export class EventDetector {
  private last: DirectorFrame | null = null
  private pitEntryTimeByCarIdx = new Map<number, number>()
  // Last known compound name. iRacing drops to -1 for a moment now and then.
  private tireByCarIdx = new Map<number, string>()
  private pitEntryTireByCarIdx = new Map<number, string>()
  private wonClassIds = new Set<number>()
  // Last reported leader. Cars that swap P1 while they stand in the pits are no news.
  private leaderByClassId = new Map<number, number>()
  private fastestPitLaneSecByClassId = new Map<number, number>()
  // Each count once, the leader can cross the line again after a jump in the replay.
  private lapsToGoSeen = new Set<number>()
  private finalLapShown = false
  // "mark:carIdx" of this caution. A car leaves the pace line for the pits and comes back with the same mark.
  private paceSeen = new Set<string>()
  // A car that is out can drop out of the world and come back a few times. Report it once.
  private retiredCarIdxs = new Set<number>()

  reset(): void {
    this.last = null
    this.pitEntryTimeByCarIdx.clear()
    this.tireByCarIdx.clear()
    this.pitEntryTireByCarIdx.clear()
    this.wonClassIds.clear()
    this.leaderByClassId.clear()
    this.fastestPitLaneSecByClassId.clear()
    this.lapsToGoSeen.clear()
    this.finalLapShown = false
    this.paceSeen.clear()
    this.retiredCarIdxs.clear()
  }

  // The first stop of a class sets the mark, it is not yet "fastest".
  private isFastestStop(classId: number, pitLaneSec: number | null): boolean {
    if (pitLaneSec === null) return false
    const best = this.fastestPitLaneSecByClassId.get(classId)
    if (best !== undefined && pitLaneSec >= best) return false
    this.fastestPitLaneSecByClassId.set(classId, pitLaneSec)
    return best !== undefined
  }

  update(frame: DirectorFrame): DetectedEvent[] {
    const last = this.last
    if (
      last &&
      (last.session.sessionNum !== frame.session.sessionNum ||
        frame.session.timeSec < last.session.timeSec ||
        last.trackingEpoch !== frame.trackingEpoch)
    ) {
      this.reset()
    }
    const prev = this.last
    this.last = frame
    if (!prev) return []

    const time = frame.session.timeSec
    const base = { sessionTimeSec: time, sessionNum: frame.session.sessionNum, car: null, otherCar: null }
    const events: DetectedEvent[] = []
    const prevByIdx = new Map(prev.cars.map((car) => [car.carIdx, car]))
    const racing = frame.session.isRace && frame.session.state === 'racing'
    for (const car of frame.cars) if (car.tireCompoundName) this.tireByCarIdx.set(car.carIdx, car.tireCompoundName)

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
        const leaderBefore = prev.cars.find((car) => car.classId === info.classId && car.classPosition === 1)
        const oldLeader = prevByIdx.get(this.leaderByClassId.get(info.classId) ?? -1) ?? leaderBefore
        const newLeader = frame.cars.find((car) => car.classId === info.classId && car.classPosition === 1)
        if (!oldLeader || !newLeader) continue
        if (newLeader.status === 'pit' && newLeader.carIdx !== oldLeader.carIdx) {
          this.leaderByClassId.set(info.classId, oldLeader.carIdx)
          continue
        }
        this.leaderByClassId.set(info.classId, newLeader.carIdx)
        if (oldLeader.carIdx !== newLeader.carIdx) {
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
          const tire = this.tireByCarIdx.get(car.carIdx)
          if (tire) this.pitEntryTireByCarIdx.set(car.carIdx, tire)
          else this.pitEntryTireByCarIdx.delete(car.carIdx)
          events.push({ ...base, type: 'pit', car: eventCar(car), pit: 'in' })
        } else if (before.status === 'pit' && car.status === 'running') {
          const entry = this.pitEntryTimeByCarIdx.get(car.carIdx)
          this.pitEntryTimeByCarIdx.delete(car.carIdx)
          const pitLaneSec = entry === undefined ? null : time - entry
          // iRacing changes the compound in the stall, before the pit exit (live, Spa 30.11.2026).
          const tireBefore = this.pitEntryTireByCarIdx.get(car.carIdx)
          this.pitEntryTireByCarIdx.delete(car.carIdx)
          const tireNow = this.tireByCarIdx.get(car.carIdx)
          events.push({
            ...base,
            type: 'pit',
            car: eventCar(car),
            pit: 'out',
            pitLaneSec,
            stallSec: car.lastStallSec,
            fastestStop: this.isFastestStop(car.classId, pitLaneSec),
            newTireCompound: tireBefore && tireNow && tireNow !== tireBefore ? tireNow : null
          })
        } else if (before.status !== 'out' && car.status === 'out' && !this.retiredCarIdxs.has(car.carIdx)) {
          this.retiredCarIdxs.add(car.carIdx)
          events.push({ ...base, type: 'retire', car: eventCar(car) })
        }
        if (car.incident && !before.incident) {
          events.push({
            ...base,
            type: 'incident',
            car: eventCar(car),
            incident: car.incident,
            involvedCars: [eventCar(car)],
            lapDistPct: car.lapDistPct
          })
        }
      }
    }

    if (frame.session.isRace) {
      for (const car of frame.cars) {
        const before = prevByIdx.get(car.carIdx)
        if (!before || before.driverId === null || car.driverId === null || before.driverId === car.driverId) continue
        events.push({ ...base, type: 'driverChange', car: eventCar(car), fromDriverName: before.name })
      }
    }

    // Only on a lap change seen live, so a director started late reports no old counts.
    const toGo = frame.session.lapsToGo
    const toGoBefore = prev.session.lapsToGo
    if (toGo !== null && toGoBefore !== null && toGo === toGoBefore - 1 && toGo >= 2 && toGo <= LAPS_TO_GO_MAX) {
      if (!this.lapsToGoSeen.has(toGo)) {
        this.lapsToGoSeen.add(toGo)
        events.push({ ...base, type: 'lapsToGo', lapsToGo: toGo })
      }
    }

    const flagBefore = eventFlag(prev.session.flags)
    const flagNow = eventFlag(frame.session.flags)
    if (flagNow !== flagBefore && flagNow !== null) {
      // Green only counts as a restart. The race start comes from the session state below.
      const restart = flagBefore === 'caution' || flagBefore === 'red'
      const show = flagNow !== 'green' ? flagNow !== 'white' || (frame.session.isRace && !this.finalLapShown) : restart
      if (show) events.push({ ...base, type: 'flag', flag: flagNow })
      if (show && flagNow === 'white') this.finalLapShown = true
    }
    if (!this.finalLapShown && finalLapStarts(prev.session, frame.session)) {
      this.finalLapShown = true
      events.push({ ...base, type: 'flag', flag: 'white' })
    }
    if (frame.session.isRace && frame.session.state === 'racing' && prev.session.state !== 'racing' && prev.session.state !== null) {
      events.push({ ...base, type: 'flag', flag: 'green' })
    }
    // iRacing also sets the bit before the start, there it is no news.
    if (isOneToGo(frame.session.flags) && !isOneToGo(prev.session.flags)) events.push({ ...base, type: 'flag', flag: 'oneToGo' })

    if (!frame.pace) this.paceSeen.clear()
    else if (frame.pace.restart) {
      const carsByIdx = new Map(frame.cars.map((car) => [car.carIdx, car]))
      for (const mark of PACE_MARKS) {
        const cars = frame.pace.cars.flatMap((entry) => {
          const car = carsByIdx.get(entry.carIdx)
          const key = `${mark}:${entry.carIdx}`
          if (entry.mark !== mark || !car || this.paceSeen.has(key)) return []
          this.paceSeen.add(key)
          return [eventCar(car)]
        })
        if (cars.length > 0) events.push({ ...base, type: 'pace', pace: mark, car: cars[0], involvedCars: cars })
      }
    }

    // Class winner: the first finisher with more laps than its class had before.
    for (const car of frame.cars) {
      const before = prevByIdx.get(car.carIdx)
      if (!before || !car.finished || car.lapsCompleted <= before.lapsCompleted) continue
      if (this.wonClassIds.has(car.classId) || car.lapsCompleted <= highestClassLap(prev.cars, car.classId)) continue
      this.wonClassIds.add(car.classId)
      events.push({ ...base, type: 'winner', car: eventCar({ ...car, classPosition: 1 }) })
    }

    return events
  }
}
