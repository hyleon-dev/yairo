import {
  FLAG_BITS,
  type DriverStanding,
  type FlagsData,
  type RelativeData,
  type RelativeOverlaySettings,
  type SimulatorId,
  type StandingsData,
  type StandingsOverlaySettings,
  type TelemetryData,
  type TrackMapData
} from '../../../shared/types'

// Fixed sample data for the overlay preview. Works without a running sim.

const TRACK_ID = 163
const TRACK_NAME = 'Spa-Francorchamps'
const CLASS_COLOR = '#ffda59'
const PLAYER_INDEX = 11
const LAP = 14
const BEST_LAP_SEC = 137.412
const GAP_PER_CAR_SEC = 2.341

const FIELD = [
  ['Casey Pierce', '40', 'de', 'porsche'],
  ['Skyler Hayes', '5', 'gb', 'mclaren'],
  ['Robin Keller', '11', 'ch', 'bmw'],
  ['Jamie Reed', '7', 'us', 'ford'],
  ['Avery Foster', '22', 'ca', 'corvette'],
  ['Noa Lindqvist', '19', 'se', 'ferrari'],
  ['Alexis Moreau', '63', 'fr', 'lamborghini'],
  ['Kim de Vries', '33', 'nl', 'porsche'],
  ['Sam Okafor', '88', 'ie', 'mercedes'],
  ['Toni Ricci', '51', 'it', 'ferrari'],
  ['Charlie Novak', '17', 'cz', 'audi'],
  ['Jordan Blake', '36', 'de', 'bmw'],
  ['Riley Santos', '70', 'br', 'mclaren'],
  ['Morgan Laine', '44', 'fi', 'mercedes'],
  ['Taylor Quinn', '9', 'au', 'ford'],
  ['Sascha Vogel', '27', 'at', 'porsche'],
  ['Andrea Costa', '12', 'pt', 'audi'],
  ['Drew Nakamura', '3', 'jp', 'acura'],
  ['Eden Larsen', '61', 'dk', 'aston-martin'],
  ['Jules Martens', '95', 'be', 'bmw'],
  ['Sydney Walsh', '24', 'ie', 'corvette'],
  ['Nico Herrera', '80', 'es', 'lamborghini'],
  ['Parker Olsen', '15', 'no', 'aston-martin'],
  ['Micah Stone', '66', 'us', 'acura']
] as const

const DRIVERS: DriverStanding[] = FIELD.map(([driverName, carNumber, flagIsoCode, manufacturerLogoKey], index) => {
  const bestLapTime = BEST_LAP_SEC + index * 0.087
  const hasPitted = index % 5 === 3
  return {
    carIdx: index,
    position: index + 1,
    carNumber,
    driverName,
    lapsCompleted: LAP - 1,
    stintLaps: hasPitted ? 4 : LAP - 1,
    gapToLeaderSec: index * GAP_PER_CAR_SEC,
    bestLapTime,
    isClassFastestLap: index === 0,
    isPlayer: index === PLAYER_INDEX,
    iRating: 4210 - index * 93,
    iRatingChange: 62 - index * 5,
    licString: `A ${(4.71 - index * 0.11).toFixed(2)}`,
    licColorHex: '#0153db',
    classColorHex: CLASS_COLOR,
    avgLapTimeSec: bestLapTime + 0.934,
    flagIsoCode,
    manufacturerLogoKey,
    pitStops: hasPitted ? 1 : 0,
    penalties: index === PLAYER_INDEX + 1 ? 1 : 0,
    lastLapTime: bestLapTime + 0.218 + (index % 3) * 0.161,
    lapsDown: 0
  }
})

const isNearPlayer = (index: number, ahead: number, behind: number) =>
  index >= PLAYER_INDEX - ahead && index <= PLAYER_INDEX + behind

export function previewStandings(sim: SimulatorId, settings: StandingsOverlaySettings): StandingsData {
  return {
    sim,
    trackName: TRACK_NAME,
    sessionType: 'Race',
    remainingTimeSecs: 1694,
    lapsRemaining: 12,
    airTemp: 21,
    airTempUnit: 'C',
    trackTemp: 29,
    trackTempUnit: 'C',
    grip: 'moderate usage',
    classes: [
      {
        classId: 1,
        className: 'GT3',
        driverCount: DRIVERS.length,
        strengthOfField: sim === 'iracing' ? 3012 : null,
        drivers: DRIVERS.filter(
          (_, index) =>
            index < settings.topCount || isNearPlayer(index, settings.driversAhead, settings.driversBehind)
        )
      }
    ]
  }
}

export function previewRelative(sim: SimulatorId, settings: RelativeOverlaySettings): RelativeData {
  return {
    sim,
    drivers: DRIVERS.filter((_, index) => isNearPlayer(index, settings.driversAhead, settings.driversBehind)).map(
      (driver) => ({
        ...driver,
        lap: LAP,
        gapToPlayerSec: (driver.carIdx - PLAYER_INDEX) * GAP_PER_CAR_SEC,
        lapsDifference: 0,
        isInPit: false
      })
    )
  }
}

// Always the iRacing variant. The LMU outline only exists while LMU runs.
export const PREVIEW_TRACKMAP: TrackMapData = {
  sim: 'iracing',
  trackId: TRACK_ID,
  trackName: TRACK_NAME,
  drivers: DRIVERS.map((driver) => ({
    carIdx: driver.carIdx,
    carNumber: driver.carNumber,
    driverName: driver.driverName,
    classColorHex: driver.classColorHex,
    lapDistPct: (1.62 - (driver.carIdx - PLAYER_INDEX) * 0.024) % 1,
    surface: 'on-track',
    isPlayer: driver.isPlayer
  }))
}

export function previewFlags(sim: SimulatorId): FlagsData {
  return { sim, flags: FLAG_BITS.blue }
}

export function previewTelemetry(sim: SimulatorId, targetLapTimeSec: number): TelemetryData {
  const isLmu = sim === 'lmu'
  const lapDistPct = 0.62
  const referenceLap = targetLapTimeSec > 0 ? targetLapTimeSec : BEST_LAP_SEC
  const wheel = (wearPct: number, tempC: number) => ({ wearPct, tempC, tempUnit: 'C' })

  return {
    sim,
    speedKph: 214,
    rpm: 6870,
    rpmIdle: 1200,
    rpmSLFirst: 5800,
    rpmSLShift: 7200,
    rpmSLLast: 7300,
    rpmSLBlink: 7500,
    gear: 5,
    throttlePct: 0.86,
    brakePct: 0,
    clutchPct: 0,
    fuelLevelL: 38.4,
    virtualEnergyPct: null,
    lap: LAP,
    lapDistPct,
    isOnTrack: true,
    lapCurrentTime: referenceLap * lapDistPct - 0.214,
    lapLastTime: referenceLap + 0.486,
    lapBestTime: referenceLap + 0.063,
    lapDeltaToBest: -0.214,
    lapDeltaToBestValid: true,
    // iRacing tires are only shown on pit road.
    isOnPitRoad: true,
    pitLimiterActive: false,
    lowFuelWarning: false,
    isSpectatingOther: false,
    fuelEstimate: {
      lastLap: { consumptionPerLap: 3.12, lapsRemaining: 12.3, margin: 0.9, pitByLap: 26 },
      avgLast5: { consumptionPerLap: 3.08, lapsRemaining: 12.5, margin: 1.4, pitByLap: 26 },
      lapHistory: [3.04, 3.1, 3.07, 3.06, 3.12].map((consumption, index) => ({ lap: LAP - 5 + index, consumption })),
      nextPitFill: 24,
      pitStopTimeSec: isLmu ? 31 : null,
      stopsRemaining: 1
    },
    incidentCount: 4,
    currentDriverIncidentCount: 4,
    teamIncidentCount: 4,
    incidentLimit: '17x',
    tires: { lf: wheel(91, 84), rf: wheel(94, 79), lr: wheel(89, 88), rr: wheel(93, 82) },
    hasTireData: true,
    damage: isLmu
      ? {
          body: { front: 1, frontRight: 2, right: 0, rearRight: 0, rear: 0, rearLeft: 0, left: 0, frontLeft: 0 },
          wheels: { lf: 'ok', rf: 'flat', lr: 'ok', rr: 'ok' },
          overheating: false,
          partsDetached: false
        }
      : null,
    trackLimits: isLmu ? { points: 1.5, penaltyAtPoints: 4 } : null
  }
}
