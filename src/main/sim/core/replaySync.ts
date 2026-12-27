import type {
  DirectorBattle,
  DirectorCar,
  DirectorCarStatus,
  DirectorFrame,
  DirectorRival,
  DirectorSession
} from '../../../shared/director'
import { rivalEntry } from './teamCar'

// Shows the director graphics at the moment of the picture (race-history.md, section 4).
// The worker records the changing values of every car twice per second. For an older moment
// it puts these values into the live frame. Names, classes and camera stay live.

const STATUSES: DirectorCarStatus[] = ['running', 'pit', 'out']
const FASTEST_FLAG = 1
const FINISHED_FLAG = 2

// Values per car in one record row, in this order.
const CAR_FIELDS = [
  'carIdx',
  'position',
  'classPosition',
  'lapsCompleted',
  'lapDistPct',
  'gapToClassLeaderSec',
  'intervalSec',
  'lapsDownToLeader',
  'lapsDownToAhead',
  'lastLapTime',
  'bestLapTime',
  'status',
  'pitStops',
  'tireCompound',
  'flags'
] as const
const F = CAR_FIELDS.length
const FIELD = Object.fromEntries(CAR_FIELDS.map((name, index) => [name, index])) as Record<(typeof CAR_FIELDS)[number], number>

type RecordedSession = Pick<
  DirectorSession,
  'leaderLap' | 'lapsToGo' | 'timeRemainSec' | 'raceElapsedSec' | 'timeOfDaySec' | 'flags' | 'state'
>

interface RecordEntry {
  timeSec: number
  session: RecordedSession
  cars: Float32Array
  rowByCarIdx?: Map<number, number>
}

export interface ReplayRecordState {
  fields: number
  entries: { timeSec: number; session: RecordedSession; cars: string }[]
}

export const RECORD_INTERVAL_SEC = 0.5
// Older entries only every 10 s, to keep a long race small.
export const FINE_WINDOW_SEC = 30 * 60
export const COARSE_INTERVAL_SEC = 10
const MAX_COARSE = 24 * 360
// Picture this far behind the data counts as a replay. Watching live, it is about 1 s.
export const REPLAY_LAG_SEC = 3
// Positions between two entries further apart than this are not interpolated.
const MAX_INTERPOLATION_SEC = 1.5

function numberOrNaN(value: number | null): number {
  return value === null ? Number.NaN : value
}

function nullIfNaN(value: number): number | null {
  return Number.isNaN(value) ? null : value
}

export class ReplayRecorder {
  private fine: RecordEntry[] = []
  private coarse: RecordEntry[] = []
  // Coarse entries at the start of the list that are already saved.
  private savedCount = 0

  reset(): void {
    this.fine = []
    this.coarse = []
    this.savedCount = 0
  }

  record(frame: DirectorFrame): void {
    const timeSec = frame.session.timeSec
    const lastFine = this.fine[this.fine.length - 1]
    if (lastFine && timeSec - lastFine.timeSec < RECORD_INTERVAL_SEC) return
    const cars = new Float32Array(frame.cars.length * F)
    frame.cars.forEach((car, row) => {
      const at = row * F
      cars[at + FIELD.carIdx] = car.carIdx
      cars[at + FIELD.position] = car.position
      cars[at + FIELD.classPosition] = car.classPosition
      cars[at + FIELD.lapsCompleted] = car.lapsCompleted
      cars[at + FIELD.lapDistPct] = car.lapDistPct
      cars[at + FIELD.gapToClassLeaderSec] = numberOrNaN(car.gapToClassLeaderSec)
      cars[at + FIELD.intervalSec] = numberOrNaN(car.intervalSec)
      cars[at + FIELD.lapsDownToLeader] = car.lapsDownToLeader
      cars[at + FIELD.lapsDownToAhead] = car.lapsDownToAhead
      cars[at + FIELD.lastLapTime] = car.lastLapTime
      cars[at + FIELD.bestLapTime] = car.bestLapTime
      cars[at + FIELD.status] = STATUSES.indexOf(car.status)
      cars[at + FIELD.pitStops] = car.pitStops
      cars[at + FIELD.tireCompound] = car.tireCompound
      cars[at + FIELD.flags] = (car.isClassFastestLap ? FASTEST_FLAG : 0) | (car.finished ? FINISHED_FLAG : 0)
    })
    const { leaderLap, lapsToGo, timeRemainSec, raceElapsedSec, timeOfDaySec, flags, state } = frame.session
    const entry: RecordEntry = {
      timeSec,
      session: { leaderLap, lapsToGo, timeRemainSec, raceElapsedSec, timeOfDaySec, flags, state },
      cars
    }
    this.fine.push(entry)
    while (this.fine.length > 0 && timeSec - this.fine[0].timeSec > FINE_WINDOW_SEC) this.fine.shift()
    const lastCoarse = this.coarse[this.coarse.length - 1]
    if (!lastCoarse || timeSec - lastCoarse.timeSec >= COARSE_INTERVAL_SEC) {
      this.coarse.push(entry)
      if (this.coarse.length > MAX_COARSE) {
        this.coarse.shift()
        this.savedCount = Math.max(0, this.savedCount - 1)
      }
    }
  }

  // Session time of the oldest recorded moment, null without records.
  oldestSec(): number | null {
    return this.coarse[0]?.timeSec ?? this.fine[0]?.timeSec ?? null
  }

  // The entry at or before timeSec and the one after it, null if timeSec is before the record.
  private around(timeSec: number): { before: RecordEntry; after: RecordEntry | null } | null {
    const list = this.fine.length > 0 && timeSec >= this.fine[0].timeSec ? this.fine : this.coarse
    if (list.length === 0 || timeSec < list[0].timeSec) return null
    let low = 0
    let high = list.length - 1
    while (low < high) {
      const mid = Math.ceil((low + high) / 2)
      if (list[mid].timeSec <= timeSec) low = mid
      else high = mid - 1
    }
    // A gap in the record, e.g. while the director was closed.
    if (timeSec - list[low].timeSec > COARSE_INTERVAL_SEC + 1) return null
    return { before: list[low], after: list[low + 1] ?? null }
  }

  // The frame for the graphics at the picture time. undefined: the sim does not report a picture time.
  // null: the picture is from another session, so it cannot be matched.
  displayFrame(live: DirectorFrame, pictureTimeSec: number | null | undefined): DirectorFrame {
    if (pictureTimeSec === undefined) return live
    if (pictureTimeSec === null) return { ...live, sync: { mode: 'unrecorded', pictureTimeSec: null } }
    const replay = live.session.timeSec - pictureTimeSec > REPLAY_LAG_SEC
    const found = pictureTimeSec >= live.session.timeSec ? null : this.around(pictureTimeSec)
    if (!found) {
      return replay ? { ...live, sync: { mode: 'unrecorded', pictureTimeSec } } : live
    }
    const cars = this.recordedCars(live.cars, found.before, found.after, pictureTimeSec)
    const frame: DirectorFrame = {
      ...live,
      session: { ...live.session, ...found.before.session },
      cars,
      sync: { mode: replay ? 'replay' : 'live', pictureTimeSec }
    }
    if (!replay) return frame
    // These depend on data of the live moment that is not recorded.
    return {
      ...frame,
      battle: live.battle ? recordedBattle(live.battle, cars) : null,
      rivals: recordedRivals(live, cars),
      driverGaps: null,
      pairLaps: null,
      pitWindow: null,
      liveLap: null,
      onboard: null
    }
  }

  private recordedCars(live: DirectorCar[], before: RecordEntry, after: RecordEntry | null, timeSec: number): DirectorCar[] {
    const rows = rowIndex(before)
    const afterRows = after && after.timeSec - before.timeSec <= MAX_INTERPOLATION_SEC ? rowIndex(after) : null
    const share = after ? (timeSec - before.timeSec) / Math.max(1e-6, after.timeSec - before.timeSec) : 0
    const cars = live.map((car) => {
      const row = rows.get(car.carIdx)
      if (row === undefined) return car
      const v = (field: number) => before.cars[row * F + field]
      let lapDistPct = v(FIELD.lapDistPct)
      const afterRow = afterRows?.get(car.carIdx)
      if (after && afterRow !== undefined) {
        let next = after.cars[afterRow * F + FIELD.lapDistPct]
        if (next < lapDistPct - 0.5) next += 1
        lapDistPct = (lapDistPct + (next - lapDistPct) * share) % 1
      }
      return {
        ...car,
        position: v(FIELD.position),
        classPosition: v(FIELD.classPosition),
        lapsCompleted: v(FIELD.lapsCompleted),
        lapDistPct,
        gapToClassLeaderSec: nullIfNaN(v(FIELD.gapToClassLeaderSec)),
        intervalSec: nullIfNaN(v(FIELD.intervalSec)),
        lapsDownToLeader: v(FIELD.lapsDownToLeader),
        lapsDownToAhead: v(FIELD.lapsDownToAhead),
        lastLapTime: v(FIELD.lastLapTime),
        bestLapTime: v(FIELD.bestLapTime),
        status: STATUSES[v(FIELD.status)] ?? car.status,
        pitStops: v(FIELD.pitStops),
        tireCompound: v(FIELD.tireCompound),
        isClassFastestLap: (v(FIELD.flags) & FASTEST_FLAG) !== 0,
        finished: (v(FIELD.flags) & FINISHED_FLAG) !== 0,
        // Values of the live moment that would be wrong in the past.
        intervalTrendPerLapSec: null,
        incident: null,
        sectors: null
      }
    })
    const key = (car: DirectorCar) => (car.position > 0 ? car.position : Infinity)
    return cars.sort((a, b) => key(a) - key(b))
  }

  // Entries since the last call. The saved file only grows (director/sessionFileStore.ts).
  takeNewEntries(): ReplayRecordState {
    const entries = this.coarse.slice(this.savedCount)
    this.savedCount = this.coarse.length
    return {
      fields: F,
      entries: entries.map((entry) => ({
        timeSec: entry.timeSec,
        session: { ...entry.session },
        cars: Buffer.from(entry.cars.buffer, entry.cars.byteOffset, entry.cars.byteLength).toString('base64')
      }))
    }
  }

  // Saved entries go before the recorded ones. Rows of cars that changed their car number are dropped.
  importState(state: ReplayRecordState, keep: (carIdx: number) => boolean): void {
    if (state.fields !== F || !Array.isArray(state.entries)) return
    const firstLive = this.oldestSec() ?? Infinity
    const saved: RecordEntry[] = []
    for (const entry of state.entries) {
      if (typeof entry.timeSec !== 'number' || entry.timeSec >= firstLive || typeof entry.cars !== 'string') continue
      // An entry can be saved twice.
      if (saved.length > 0 && entry.timeSec <= saved[saved.length - 1].timeSec) continue
      const bytes = Buffer.from(entry.cars, 'base64')
      const all = new Float32Array(bytes.buffer, bytes.byteOffset, Math.floor(bytes.byteLength / 4))
      const rows: number[] = []
      for (let row = 0; row * F < all.length; row++) if (keep(all[row * F + FIELD.carIdx])) rows.push(row)
      const cars = new Float32Array(rows.length * F)
      rows.forEach((row, i) => cars.set(all.subarray(row * F, row * F + F), i * F))
      saved.push({ timeSec: entry.timeSec, session: entry.session, cars })
    }
    const all = [...saved, ...this.coarse]
    const dropped = Math.max(0, all.length - MAX_COARSE)
    this.coarse = all.slice(dropped)
    this.savedCount = Math.max(0, this.savedCount + saved.length - dropped)
  }
}

function rowIndex(entry: RecordEntry): Map<number, number> {
  if (!entry.rowByCarIdx) {
    entry.rowByCarIdx = new Map()
    for (let row = 0; row * F < entry.cars.length; row++) entry.rowByCarIdx.set(entry.cars[row * F + FIELD.carIdx], row)
  }
  return entry.rowByCarIdx
}

// Gap of the battle pair from the recorded gaps to the class leader. Trend and history are of the live moment.
function recordedRivals(live: DirectorFrame, cars: DirectorCar[]): DirectorRival[] {
  const favorite = cars.find((car) => car.carIdx === live.teamCar?.carIdx)
  if (!favorite) return []
  return live.rivals.flatMap((entry) => {
    const rival = cars.find((car) => car.carIdx === entry.carIdx)
    const battle = recordedBattle(entry.battle, cars)
    return rival && battle ? [rivalEntry(rival.carIdx, battle, rival.pitStops, favorite.pitStops, entry.pitLossSec)] : []
  })
}

function recordedBattle(live: DirectorBattle, cars: DirectorCar[]): DirectorBattle | null {
  const a = cars.find((car) => car.carIdx === live.aheadCarIdx)
  const b = cars.find((car) => car.carIdx === live.behindCarIdx)
  if (!a || !b || a.classId !== b.classId) return null
  const [ahead, behind] = a.classPosition <= b.classPosition ? [a, b] : [b, a]
  const gapSec =
    ahead.gapToClassLeaderSec !== null && behind.gapToClassLeaderSec !== null
      ? Math.max(0, behind.gapToClassLeaderSec - ahead.gapToClassLeaderSec)
      : null
  return {
    aheadCarIdx: ahead.carIdx,
    behindCarIdx: behind.carIdx,
    gapSec,
    lapsDown: Math.max(0, behind.lapsDownToLeader - ahead.lapsDownToLeader),
    trendPerLapSec: null,
    history: [],
    lapsToCatch: null
  }
}
