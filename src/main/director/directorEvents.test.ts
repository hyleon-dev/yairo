import { describe, expect, it } from 'vitest'
import type { DirectorCar, DirectorFrame, DirectorSession } from '../../shared/director'
import { FLAG_BITS } from '../../shared/types'
import { canJoin, EventDetector, joinEvent, lapsToGoWanted, mergeOvertake, OvertakeCooldown } from './directorEvents'

function car(carIdx: number, classPosition: number, extra: Partial<DirectorCar> = {}): DirectorCar {
  return {
    carIdx,
    driverId: carIdx,
    code: `C${carIdx}`,
    name: `Driver ${carIdx}`,
    teamName: '',
    carNumber: String(carIdx),
    carName: '',
    classId: 1,
    className: 'GT3',
    classColorHex: '#fff',
    manufacturerLogoKey: null,
    flagIsoCode: null,
    iRating: null,
    licString: null,
    licColorHex: null,
    position: classPosition,
    classPosition,
    startClassPosition: null,
    lapsCompleted: 5,
    lapDistPct: 0.5,
    gapToClassLeaderSec: null,
    intervalSec: null,
    intervalTrendPerLapSec: null,
    lastStallSec: null,
    incident: null,
    sectors: null,
    lapsDownToLeader: 0,
    lapsDownToAhead: 0,
    lastLapTime: 0,
    bestLapTime: 0,
    isClassFastestLap: false,
    avgLapTime: 0,
    stintLaps: 0,
    stintSec: null,
    stintCount: 0,
    driverChanges: 0,
    status: 'running',
    finished: false,
    pitStops: 0,
    tireCompound: -1,
    tireCompoundName: null,
    p2p: null,
    worldPos: null,
    energy: null,
    ...extra
  }
}

function frame(cars: DirectorCar[], session: Partial<DirectorSession> = {}): DirectorFrame {
  return {
    sim: 'iracing',
    session: {
      sessionNum: 1,
      sessionKey: '1',
      eventKey: '1',
      timeSec: 100,
      type: 'Race',
      isRace: true,
      isTeamRace: null,
      driverRules: null,
      trackId: -1,
      trackName: '',
      state: 'racing',
      leaderLap: 5,
      lapsTotal: 20,
      lapsToGo: null,
      raceElapsedSec: null,
      timeRemainSec: null,
      timeTotalSec: null,
      timeOfDaySec: null,
      sun: null,
      flags: 0,
      trackConfig: '',
      trackLocation: '',
      trackLengthKm: null,
      turns: null,
      airTemp: 20,
      trackTemp: 25,
      tempUnit: 'C',
      weather: null,
      ...session
    },
    classes: [{ classId: 1, className: 'GT3', simName: 'GT3', colorHex: '#fff', carCount: cars.length, strengthOfField: null, pitLossSec: null, pitLossSamples: 0, bestSectors: [], idealLapSec: null }],
    cars,
    camera: null,
    isDriving: false,
    isReplay: false,
    trackingEpoch: 0,
    radioCarIdx: -1,
    simUiHidden: null,
    battle: null,
    driverGaps: null,
    pairLaps: null,
    pitWindow: null,
    liveLap: null,
    onboard: null,
    historyCarIdxs: [],
    sync: { mode: 'live', pictureTimeSec: null },
    rivals: [],
    teamCar: null,
    pace: null
  }
}

function run(first: DirectorFrame, second: DirectorFrame) {
  const detector = new EventDetector()
  detector.update(first)
  return detector.update(second)
}

describe('EventDetector', () => {
  it('reports nothing for the first frame', () => {
    expect(new EventDetector().update(frame([car(1, 1, { bestLapTime: 90 })]))).toEqual([])
  })

  it('reports a driver change with the old and the new driver', () => {
    const events = run(
      frame([car(1, 1, { driverId: 100, name: 'Mueller' }), car(2, 2)]),
      frame([car(1, 1, { driverId: 200, name: 'Schmidt' }), car(2, 2)], { timeSec: 101 })
    ).filter((event) => event.type === 'driverChange')
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ fromDriverName: 'Mueller', car: { carIdx: 1, name: 'Schmidt' } })
  })

  it('reports an overtake with both cars', () => {
    const events = run(
      frame([car(1, 1), car(2, 2), car(3, 3)]),
      frame([car(1, 1), car(3, 2), car(2, 3)])
    )
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ type: 'overtake', fromPosition: 3, toPosition: 2 })
    expect(events[0].car?.carIdx).toBe(3)
    expect(events[0].otherCar?.carIdx).toBe(2)
  })

  it('reports a new leader instead of an overtake for P1', () => {
    const events = run(frame([car(1, 1), car(2, 2)]), frame([car(2, 1), car(1, 2)]))
    expect(events.map((event) => event.type)).toEqual(['leader'])
    expect(events[0].car?.carIdx).toBe(2)
  })

  it('reports no leader change between cars in the pits, only the next one on track', () => {
    const detector = new EventDetector()
    const pit = { status: 'pit' } as const
    detector.update(frame([car(1, 1, pit), car(2, 2, pit), car(3, 3)]))
    expect(detector.update(frame([car(2, 1, pit), car(1, 2, pit), car(3, 3)], { timeSec: 101 }))).toEqual([])
    const events = detector.update(frame([car(3, 1), car(2, 2, pit), car(1, 3, pit)], { timeSec: 102 }))
    const leader = events.filter((event) => event.type === 'leader')
    expect(leader).toHaveLength(1)
    expect(leader[0]).toMatchObject({ car: { carIdx: 3 }, otherCar: { carIdx: 1 } })
  })

  it('does not count a pit stop as an overtake', () => {
    const events = run(
      frame([car(1, 1), car(2, 2), car(3, 3)]),
      frame([car(1, 1), car(3, 2), car(2, 3, { status: 'pit' })])
    )
    expect(events.map((event) => event.type)).toEqual(['pit'])
  })

  it('measures the time in the pit lane', () => {
    const detector = new EventDetector()
    detector.update(frame([car(1, 1)], { timeSec: 100 }))
    detector.update(frame([car(1, 1, { status: 'pit' })], { timeSec: 101 }))
    const events = detector.update(frame([car(1, 1)], { timeSec: 131.5 }))
    expect(events[0]).toMatchObject({ type: 'pit', pit: 'out', pitLaneSec: 30.5 })
  })

  it('passes the stall time and marks a faster stop than the class best', () => {
    const detector = new EventDetector()
    const stop = (carIdx: number, inSec: number, outSec: number, stallSec: number) => {
      detector.update(frame([car(carIdx, 1, { status: 'pit' })], { timeSec: inSec }))
      return detector.update(frame([car(carIdx, 1, { lastStallSec: stallSec })], { timeSec: outSec }))[0]
    }
    detector.update(frame([car(1, 1)], { timeSec: 99 }))
    expect(stop(1, 100, 130, 20)).toMatchObject({ stallSec: 20, fastestStop: false })
    expect(stop(1, 200, 235, 25)).toMatchObject({ fastestStop: false })
    expect(stop(1, 300, 327, 18)).toMatchObject({ pitLaneSec: 27, fastestStop: true })
  })

  it('reports a new tire compound on pit out', () => {
    const detector = new EventDetector()
    const tires = (name: string | null) => ({ tireCompoundName: name, tireCompound: name ? 0 : -1 })
    detector.update(frame([car(1, 1, tires('Hard'))], { timeSec: 100 }))
    detector.update(frame([car(1, 1, { status: 'pit', ...tires('Hard') })], { timeSec: 101 }))
    detector.update(frame([car(1, 1, { status: 'pit', ...tires(null) })], { timeSec: 120 }))
    detector.update(frame([car(1, 1, { status: 'pit', ...tires('Wet') })], { timeSec: 121 }))
    expect(detector.update(frame([car(1, 1, tires('Wet'))], { timeSec: 130 }))[0]).toMatchObject({
      pit: 'out',
      newTireCompound: 'Wet'
    })
  })

  it('reports no new compound for the same tires or a short dropout', () => {
    const detector = new EventDetector()
    const tires = (name: string | null) => ({ tireCompoundName: name })
    detector.update(frame([car(1, 1, tires('Wet'))], { timeSec: 100 }))
    detector.update(frame([car(1, 1, { status: 'pit', ...tires(null) })], { timeSec: 101 }))
    expect(detector.update(frame([car(1, 1, tires('Wet'))], { timeSec: 130 }))[0]).toMatchObject({
      pit: 'out',
      newTireCompound: null
    })
  })

  it('reports no new compound when the old one is unknown', () => {
    const detector = new EventDetector()
    detector.update(frame([car(1, 1)], { timeSec: 100 }))
    detector.update(frame([car(1, 1, { status: 'pit' })], { timeSec: 101 }))
    const events = detector.update(frame([car(1, 1, { tireCompoundName: 'Wet' })], { timeSec: 130 }))
    expect(events[0]).toMatchObject({ pit: 'out', newTireCompound: null })
  })

  it('reports a faster class best lap with the gain', () => {
    const events = run(
      frame([car(1, 1, { bestLapTime: 90 }), car(2, 2, { bestLapTime: 91 })]),
      frame([car(1, 1, { bestLapTime: 90 }), car(2, 2, { bestLapTime: 89.5 })])
    )
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ type: 'fastestLap', lapTime: 89.5, improvementSec: 0.5 })
  })

  it('reports a caution, but no local yellow', () => {
    expect(run(frame([car(1, 1)]), frame([car(1, 1)], { flags: FLAG_BITS.yellow }))).toEqual([])
    const events = run(frame([car(1, 1)]), frame([car(1, 1)], { flags: FLAG_BITS.caution }))
    expect(events[0]).toMatchObject({ type: 'flag', flag: 'caution' })
  })

  it('reports green only at the start and on a restart', () => {
    const start = run(frame([car(1, 1)], { state: 'parade' }), frame([car(1, 1)], { flags: FLAG_BITS.green }))
    expect(start).toEqual([expect.objectContaining({ type: 'flag', flag: 'green' })])
    const restart = run(
      frame([car(1, 1)], { flags: FLAG_BITS.caution }),
      frame([car(1, 1)], { flags: FLAG_BITS.green })
    )
    expect(restart).toEqual([expect.objectContaining({ type: 'flag', flag: 'green' })])
  })

  describe('class winner', () => {
    const chequered = { state: 'checkered', flags: 0 } as const
    const done = (lapsCompleted: number, extra: Partial<DirectorCar> = {}) => ({ lapsCompleted, finished: true, ...extra })
    const winners = (...frames: DirectorCar[][]) => {
      const detector = new EventDetector()
      return frames
        .flatMap((cars) => detector.update(frame(cars, chequered)))
        .filter((event) => event.type === 'winner')
        .map((event) => event.car?.carIdx)
    }

    it('is reported once', () => {
      expect(
        winners(
          [car(1, 1, { lapsCompleted: 19 }), car(2, 2, { lapsCompleted: 19 })],
          [car(1, 1, done(20)), car(2, 2, { lapsCompleted: 19 })],
          [car(1, 1, done(20)), car(2, 2, done(20))],
          [car(1, 1, done(21)), car(2, 2, done(20))]
        )
      ).toEqual([1])
    })

    it('waits for the finish when a class leader crosses the line before the overall leader', () => {
      const gt = { classId: 2 }
      expect(
        winners(
          [car(1, 1, { lapsCompleted: 19 }), car(2, 1, { ...gt, lapsCompleted: 16 })],
          [car(1, 1, { lapsCompleted: 19 }), car(2, 1, { ...gt, lapsCompleted: 17 })]
        )
      ).toEqual([])
      expect(
        winners(
          [car(1, 1, { lapsCompleted: 19 }), car(2, 1, { ...gt, lapsCompleted: 17 }), car(3, 2, { ...gt, lapsCompleted: 16 })],
          [car(1, 1, done(20)), car(2, 1, { ...gt, lapsCompleted: 17 }), car(3, 2, { ...gt, lapsCompleted: 16 })],
          [car(1, 1, done(20)), car(2, 1, { ...gt, lapsCompleted: 17 }), car(3, 2, done(17, gt))],
          [car(1, 1, done(20)), car(2, 1, done(18, gt)), car(3, 2, done(17, gt))]
        )
      ).toEqual([1, 2])
    })

    it('is the first car at the line, also while the positions are still old', () => {
      expect(
        winners(
          [car(1, 1, { lapsCompleted: 19 }), car(2, 2, { lapsCompleted: 19 })],
          [car(1, 1, { lapsCompleted: 19 }), car(2, 2, done(20))],
          [car(1, 1, done(20)), car(2, 2, done(20))]
        )
      ).toEqual([2])
    })

    it('ignores the laps of a retired leader', () => {
      const retired = car(1, 1, { lapsCompleted: 20, status: 'out' })
      expect(winners([retired, car(2, 2, { lapsCompleted: 19 })], [retired, car(2, 2, done(20))])).toEqual([2])
    })
  })

  it('reports a retired car once, also when it drops out of the world again', () => {
    const detector = new EventDetector()
    const retires = (status: DirectorCar['status']) =>
      detector.update(frame([car(1, 1), car(2, 2, { status })])).filter((event) => event.type === 'retire')
    retires('running')
    expect(retires('out').map((event) => event.car?.carIdx)).toEqual([2])
    expect(retires('pit')).toEqual([])
    expect(retires('out')).toEqual([])
  })

  it('starts fresh in a new session', () => {
    const events = run(frame([car(1, 1), car(2, 2)]), frame([car(2, 1), car(1, 2)], { sessionNum: 2 }))
    expect(events).toEqual([])
  })

  it('reports an incident once when it starts, with the place on the lap', () => {
    const before = frame([car(1, 1), car(2, 2)])
    const during = frame([car(1, 1), car(2, 2, { incident: 'slow', lapDistPct: 0.4 })], { timeSec: 101 })
    const events = run(before, during)
    expect(events).toMatchObject([{ type: 'incident', incident: 'slow', lapDistPct: 0.4, car: { carIdx: 2 } }])
    const detector = new EventDetector()
    detector.update(during)
    expect(detector.update(frame([car(1, 1), car(2, 2, { incident: 'stopped' })], { timeSec: 102 }))).toEqual([])
  })

  it('reports no incident outside of racing', () => {
    const during = frame([car(2, 2, { incident: 'slow' })], { state: 'checkered', timeSec: 101 })
    expect(run(frame([car(2, 2)], { state: 'checkered' }), during)).toEqual([])
  })

  it('reports nothing across a jump in a replay file', () => {
    const jumped = { ...frame([car(2, 1), car(1, 2)], { timeSec: 400 }), trackingEpoch: 1 }
    expect(run(frame([car(1, 1), car(2, 2)]), jumped)).toEqual([])
  })
})

describe('OvertakeCooldown', () => {
  it('lets the same pair count once per cooldown, either way round', () => {
    const cooldown = new OvertakeCooldown()
    expect(cooldown.allow(1, 2, 100, 30)).toBe(true)
    expect(cooldown.allow(2, 1, 110, 30)).toBe(false)
    expect(cooldown.allow(1, 2, 129, 30)).toBe(false)
    expect(cooldown.allow(2, 1, 130, 30)).toBe(true)
  })

  it('does not block other pairs', () => {
    const cooldown = new OvertakeCooldown()
    expect(cooldown.allow(1, 2, 100, 30)).toBe(true)
    expect(cooldown.allow(1, 3, 101, 30)).toBe(true)
  })

  it('is off at 0 and starts over when the time goes back', () => {
    const cooldown = new OvertakeCooldown()
    expect(cooldown.allow(1, 2, 100, 0)).toBe(true)
    expect(cooldown.allow(1, 2, 101, 0)).toBe(true)
    expect(cooldown.allow(1, 2, 100, 30)).toBe(true)
    expect(cooldown.allow(1, 2, 20, 30)).toBe(true)
  })
})

describe('overtakes of several cars at once', () => {
  it('reports one event with all passed cars, best old position first', () => {
    const events = run(
      frame([car(1, 1), car(2, 2), car(3, 3), car(4, 4)]),
      frame([car(1, 1), car(4, 2), car(2, 3), car(3, 4)])
    )
    expect(events).toHaveLength(1)
    expect(events[0].car?.carIdx).toBe(4)
    expect(events[0].passedCars?.map((entry) => entry.carIdx)).toEqual([2, 3])
    expect(events[0].otherCar?.carIdx).toBe(2)
  })

  it('leaves out passed cars in the pits', () => {
    const events = run(
      frame([car(1, 1), car(2, 2), car(3, 3), car(4, 4)]),
      frame([car(1, 1), car(4, 2), car(2, 3, { status: 'pit' }), car(3, 4)])
    )
    expect(events[0].passedCars?.map((entry) => entry.carIdx)).toEqual([3])
  })

  it('joins a later overtake of the same car', () => {
    const detector = new EventDetector()
    detector.update(frame([car(1, 1), car(2, 2), car(3, 3), car(4, 4)]))
    const [first] = detector.update(frame([car(1, 1), car(2, 2), car(4, 3), car(3, 4)], { timeSec: 101 }))
    const [second] = detector.update(frame([car(1, 1), car(4, 2), car(2, 3), car(3, 4)], { timeSec: 102 }))
    const merged = mergeOvertake({ ...first, id: 1 }, second)
    expect(merged).toMatchObject({ id: 1, fromPosition: 4, toPosition: 2, sessionTimeSec: 101 })
    expect(merged.passedCars?.map((entry) => entry.carIdx)).toEqual([3, 2])
  })
})

describe('final lap', () => {
  const white = (detector: EventDetector, session: Partial<DirectorSession>) =>
    detector.update(frame([car(1, 1)], session)).filter((event) => event.type === 'flag' && event.flag === 'white')

  it('derives it from the laps left without a white flag', () => {
    const detector = new EventDetector()
    white(detector, { lapsToGo: 2, timeSec: 100 })
    expect(white(detector, { lapsToGo: 1, timeSec: 190 })).toHaveLength(1)
    expect(white(detector, { lapsToGo: 1, timeSec: 191 })).toEqual([])
  })

  it('derives it from the time running out in a timed race', () => {
    const detector = new EventDetector()
    white(detector, { timeRemainSec: 1, timeSec: 100 })
    expect(white(detector, { timeRemainSec: 0, timeSec: 101 })).toHaveLength(1)
  })

  it('ignores the time left from before the start', () => {
    const detector = new EventDetector()
    white(detector, { state: 'parade', timeRemainSec: -1, timeSec: 149 })
    // iRacing sets the time left one tick after the state.
    expect(white(detector, { timeRemainSec: -1, timeSec: 150 })).toEqual([])
    expect(white(detector, { timeRemainSec: 900, timeSec: 151 })).toEqual([])
    expect(white(detector, { timeRemainSec: 0, timeSec: 1051 })).toHaveLength(1)
  })

  it('reports it once with a white flag from the sim', () => {
    const detector = new EventDetector()
    white(detector, { lapsToGo: 2, timeSec: 100 })
    expect(white(detector, { lapsToGo: 1, flags: FLAG_BITS.white, timeSec: 190 })).toHaveLength(1)
  })
})

describe('laps to go', () => {
  const at = (detector: EventDetector, lapsToGo: number | null, timeSec: number) =>
    detector.update(frame([car(1, 1)], { lapsToGo, timeSec })).filter((event) => event.type === 'lapsToGo')

  it('reports each count once when the leader starts a new lap', () => {
    const detector = new EventDetector()
    at(detector, 7, 100)
    expect(at(detector, 6, 190)).toMatchObject([{ lapsToGo: 6 }])
    expect(at(detector, 6, 191)).toEqual([])
    expect(at(detector, 5, 280)).toMatchObject([{ lapsToGo: 5 }])
  })

  it('reports nothing for counts seen before the director ran or on jumps', () => {
    const detector = new EventDetector()
    expect(at(detector, 5, 100)).toEqual([])
    expect(at(detector, 3, 280)).toEqual([])
    expect(at(detector, 1, 370)).toEqual([])
  })

  it('filters by the settings', () => {
    const settings = { lapsToGoAt: 5, lapsToGoEachLap: false }
    expect([6, 5, 4].map((laps) => lapsToGoWanted(laps, settings))).toEqual([false, true, false])
    expect([6, 5, 4, 2].map((laps) => lapsToGoWanted(laps, { ...settings, lapsToGoEachLap: true }))).toEqual([
      false,
      true,
      true,
      true
    ])
  })
})


describe('joining incidents', () => {
  const incident = (carIdx: number, timeSec: number, lapDistPct: number) => ({
    type: 'incident' as const,
    sessionTimeSec: timeSec,
    car: { carIdx, code: `C${carIdx}`, name: '', classPosition: 1, className: '', classColorHex: '', manufacturerLogoKey: null },
    otherCar: null,
    incident: 'slow' as const,
    lapDistPct
  })

  it('joins cars at the same place within a few seconds, also across the line', () => {
    const first = { ...incident(1, 100, 0.995), id: 1 }
    expect(canJoin(first, incident(2, 103, 0.005))).toBe(true)
    expect(joinEvent(first, incident(2, 103, 0.005)).involvedCars?.map((car) => car.carIdx)).toEqual([1, 2])
  })

  it('keeps other places and later times apart', () => {
    const first = { ...incident(1, 100, 0.5), id: 1 }
    expect(canJoin(first, incident(2, 101, 0.6))).toBe(false)
    expect(canJoin(first, incident(2, 110, 0.5))).toBe(false)
  })
})

describe('pace events', () => {
  const pace = (marks: Record<number, 'freePass' | 'waveAround' | 'endOfLine' | null>, restart = true): DirectorFrame['pace'] => ({
    restart,
    doubleFile: false,
    cars: Object.entries(marks).map(([carIdx, mark], index) => ({ carIdx: Number(carIdx), row: index + 1, line: 0, mark }))
  })
  const cars = [car(1, 1), car(2, 2), car(3, 3)]
  const at = (detector: EventDetector, marks: Parameters<typeof pace>[0] | null, timeSec: number, restart = true) =>
    detector
      .update({ ...frame(cars, { timeSec, flags: FLAG_BITS.caution }), pace: marks ? pace(marks, restart) : null })
      .filter((event) => event.type === 'pace')

  it('reports a new mark once per caution, cars of the same mark together', () => {
    const detector = new EventDetector()
    at(detector, { 1: null, 2: null, 3: null }, 100)
    const events = at(detector, { 1: null, 2: 'waveAround', 3: 'waveAround' }, 101)
    expect(events).toHaveLength(1)
    expect(events[0]).toMatchObject({ pace: 'waveAround', car: { carIdx: 2 } })
    expect(events[0].involvedCars?.map((entry) => entry.carIdx)).toEqual([2, 3])
    // Car 3 goes to the pits and comes back with the same mark.
    at(detector, { 1: null, 2: 'waveAround' }, 102)
    expect(at(detector, { 1: null, 2: 'waveAround', 3: 'waveAround' }, 103)).toEqual([])
    // Next caution.
    at(detector, null, 200)
    expect(at(detector, { 1: null, 2: null, 3: 'waveAround' }, 300)).toHaveLength(1)
  })

  it('reports nothing at the start', () => {
    const detector = new EventDetector()
    at(detector, { 1: null }, 100, false)
    expect(at(detector, { 1: 'endOfLine' }, 101, false)).toEqual([])
  })

  it('joins later cars with the same mark into one entry', () => {
    const detector = new EventDetector()
    at(detector, { 1: null, 2: null }, 100)
    const earlier = { ...at(detector, { 1: 'waveAround', 2: null }, 101)[0], id: 1 }
    const later = at(detector, { 1: 'waveAround', 2: 'waveAround' }, 105)[0]
    expect(canJoin(earlier, later)).toBe(true)
    expect(joinEvent(earlier, later).involvedCars?.map((entry) => entry.carIdx)).toEqual([1, 2])
    expect(canJoin(earlier, { ...later, pace: 'freePass' })).toBe(false)
  })
})

describe('one to go', () => {
  const at = (detector: EventDetector, flags: number, timeSec: number) =>
    detector.update(frame([car(1, 1)], { flags, timeSec })).filter((event) => event.flag === 'oneToGo')

  it('reports it under caution only', () => {
    const detector = new EventDetector()
    at(detector, FLAG_BITS.caution, 100)
    expect(at(detector, FLAG_BITS.caution | FLAG_BITS.oneLapToGreen, 101)).toHaveLength(1)
    expect(at(detector, FLAG_BITS.caution | FLAG_BITS.oneLapToGreen, 102)).toEqual([])
    const start = new EventDetector()
    at(start, 0, 0)
    expect(at(start, FLAG_BITS.oneLapToGreen, 1)).toEqual([])
  })
})
