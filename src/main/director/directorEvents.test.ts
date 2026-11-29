import { describe, expect, it } from 'vitest'
import type { DirectorCar, DirectorFrame, DirectorSession } from '../../shared/director'
import { FLAG_BITS } from '../../shared/types'
import { EventDetector, mergeOvertake, OvertakeCooldown } from './directorEvents'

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
    lapsDownToLeader: 0,
    lapsDownToAhead: 0,
    lastLapTime: 0,
    bestLapTime: 0,
    isClassFastestLap: false,
    avgLapTime: 0,
    stintLaps: 0,
    status: 'running',
    pitStops: 0,
    tireCompound: -1,
    worldPos: null,
    ...extra
  }
}

function frame(cars: DirectorCar[], session: Partial<DirectorSession> = {}): DirectorFrame {
  return {
    sim: 'iracing',
    session: {
      sessionNum: 1,
      timeSec: 100,
      type: 'Race',
      isRace: true,
      trackId: -1,
      trackName: '',
      state: 'racing',
      leaderLap: 5,
      lapsTotal: 20,
      timeRemainSec: null,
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
    classes: [{ classId: 1, className: 'GT3', simName: 'GT3', colorHex: '#fff', carCount: cars.length, strengthOfField: null }],
    cars,
    camera: null,
    isDriving: false,
    isReplay: false,
    radioCarIdx: -1,
    battle: null,
    driverGaps: null,
    pairLaps: null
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

  it('reports the class winner once', () => {
    const detector = new EventDetector()
    detector.update(frame([car(1, 1, { lapsCompleted: 19 }), car(2, 2, { lapsCompleted: 19 })]))
    const chequered = { state: 'checkered', flags: FLAG_BITS.checkered }
    const first = detector.update(frame([car(1, 1, { lapsCompleted: 20 }), car(2, 2, { lapsCompleted: 19 })], chequered))
    expect(first.filter((event) => event.type === 'winner').map((event) => event.car?.carIdx)).toEqual([1])
    const later = detector.update(frame([car(1, 1, { lapsCompleted: 21 }), car(2, 2, { lapsCompleted: 20 })], chequered))
    expect(later.filter((event) => event.type === 'winner')).toEqual([])
  })

  it('starts fresh in a new session', () => {
    const events = run(frame([car(1, 1), car(2, 2)]), frame([car(2, 1), car(1, 2)], { sessionNum: 2 }))
    expect(events).toEqual([])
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
