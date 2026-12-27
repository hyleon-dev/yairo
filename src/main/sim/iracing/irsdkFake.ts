import type {
  CameraGroup,
  CameraInfo,
  Driver,
  DriverInfo,
  SessionList,
  TelemetryVariable,
  TelemetryVarList,
  WeekendInfo
} from './irsdkTypes'
import { FLAG_BITS } from '../../../shared/types'
import { sleepSync } from '../../sleepSync'
import type { SimReplayCommand } from '../snapshot'
import { PACE_FLAG_END_OF_LINE, PACE_FLAG_FREE_PASS, PACE_FLAG_WAVED_AROUND } from '../core/pace'

// Simulated race session for local dev without iRacing running (see
// "npm run dev:mock", IRSDK_MOCK=1 in iracingSource.ts).
// Mirrors only the SDK fields that iracingSource.ts actually reads. Everything
// else on TelemetryVarList/DriverInfo/WeekendInfo/SessionList stays empty,
// hence the "as unknown as" casts below.
// Kept simple on purpose: no session changes, own car driven unless IRSDK_MOCK_SPECTATE=1.
// IRSDK_MOCK_TEAM=1 ("npm run dev:mock-team") simulates a team race with driver changes.
// IRSDK_MOCK_DOCUMENT=1 ("npm run dev:mock-document") uses real lap times, a green race and no test flags, for README images.
// For the TV director: two classes, a few cars with pit stops, a short parade
// before the green flag and a camera that moves through the field.

const TRACK_ID = 239 // Autodromo Nazionale Monza (GP layout), see trackmaps/data.json
const TRACK_LENGTH_M = 5793
const TEAM_RACE = process.env.IRSDK_MOCK_TEAM === '1'
const DOCUMENT = process.env.IRSDK_MOCK_DOCUMENT === '1'
// Document mode: the session runs this much faster than real time, so lap history fills up in minutes.
// All values stay in session seconds, so lap times, speeds and fuel use look real.
const TIME_SCALE = DOCUMENT ? 6 : 1
// Team mode: a 6 h race into the night, for the race clock.
const SESSION_DURATION_SEC = TEAM_RACE ? 6 * 3600 : DOCUMENT ? 60 * 60 : 30 * 60
const START_TIME_OF_DAY_SEC = TEAM_RACE ? 21 * 3600 + 5 * 60 : 15 * 3600
const PLAYER_CAR_IDX = 0

const AVG_SPEED_MPS = 45 // ~162 km/h avg, plausible for a GT3
// Document mode: top speed of the player car, about 270 km/h at Monza.
const DOCUMENT_TOP_SPEED_MPS = 75

const RPM_IDLE = 1000
const RPM_SL_FIRST = 5000
const RPM_SL_SHIFT = 6500
const RPM_SL_LAST = 7200
const RPM_SL_BLINK = 7500

const DRIVER_NAMES = [
  'Alex Nguyen',
  'Jonas Keller',
  'Elena Rossi',
  'Tom Bergström',
  "Liam O'Connor",
  'Nina Kowalski',
  'Marco Bianchi',
  'Sven Lindqvist',
  'Ana Ferreira',
  'Chris Wagner',
  'Yuki Tanaka',
  'Paul Dubois',
  'Erik Johansson',
  'Sofia Novak',
  'Ben Harris',
  'Mia Schulz'
]

// Matches DRIVER_NAMES by index. For testing the Standings "nation flag"
// setting (see nationFlags.ts).
// One driver has '' on purpose, so the "no flag data" fallback (empty spot)
// is also visible in dev mode.
const DRIVER_FLAIR_NAMES = [
  'Vietnam',
  'Germany',
  'Italy',
  'Sweden',
  'Ireland',
  'Poland',
  'Italy',
  'Sweden',
  'Portugal',
  'Germany',
  'Japan',
  'France',
  '',
  'Czech Republic',
  'United States of America',
  'Germany'
]

// Matches DRIVER_NAMES by index
// For testing the Standings "manufacturer logo" setting
const DRIVER_CAR_SCREEN_NAMES = [
  'Ferrari 296 GT3',
  'BMW M4 GT3',
  'Mercedes-AMG GT3',
  'Ford Mustang GT3',
  'Porsche 911 GT3 R (992)',
  'Audi R8 LMS EVO II GT3',
  'McLaren 720S GT3 EVO',
  'Chevrolet Corvette Z06 GT3.R',
  'Lamborghini Huracan GT3 EVO',
  'Aston Martin Vantage GT3',
  'Toyota GR86',
  'Mazda MX-5 Cup',
  'Fictional Concept Car',
  'Subaru WRX STI',
  'Hyundai Elantra N TCR',
  'Honda Civic Type R TCR'
]

// Real iRacing car folders (same order as the names), so the local render server draws them.
const DRIVER_CAR_PATHS = [
  'ferrari296gt3',
  'bmwm4gt3',
  'mercedesamgevogt3',
  'fordmustanggt3',
  'porsche992rgt3',
  'audir8lmsevo2gt3',
  'mclaren720sgt3',
  'chevyvettez06rgt3',
  'lamborghinievogt3',
  'amvantageevogt3',
  'toyotagr86',
  'mx52016',
  'rufrt12r track',
  'specracer',
  'hyundaielantracn7',
  'hondacivictyper'
]
const DESIGN_COLORS = ['e8401a', 'ffffff', '111111', '1e5bd6', 'f2c200', '1aa34a', '9b2fd0', 'ff7a00']

function designColors(seed: number): string {
  return [0, 3, 5].map((step) => DESIGN_COLORS[(seed + step) % DESIGN_COLORS.length]).join(',')
}

// Cycles through the flags every FLAG_CYCLE_INTERVAL_SEC seconds.
const FLAG_CYCLE = [
  0,
  FLAG_BITS.green,
  FLAG_BITS.yellow,
  FLAG_BITS.yellowWaving,
  FLAG_BITS.blue,
  FLAG_BITS.white,
  FLAG_BITS.checkered,
  FLAG_BITS.black,
  FLAG_BITS.repair,
  FLAG_BITS.caution,
  FLAG_BITS.cautionWaving
]
const FLAG_CYCLE_INTERVAL_SEC = 6

// IRSDK_MOCK_SPECTATE=1: watch instead of drive, e.g. to test the TV director camera.
const SPECTATING = process.env.IRSDK_MOCK_SPECTATE === '1'
const LIVE_PICTURE_DELAY_SEC = 1
// IRSDK_MOCK_TEAM=1: team race, every car pits regularly and changes the driver at each stop.
const TEAM_MATES = ['Max Weber', 'Sofia Lindqvist', 'Kenji Watanabe', 'Clara Dubois', 'Marco Bianchi', 'Hannah Fischer']
// Some cars report the new driver only this long after the stop, like iRacing sometimes does.
const LATE_DRIVER_CHANGE_SEC = 10
// Team race only: green flag with one caution, a rain shower and tire wear, for the history charts.
const TEAM_CAUTION_SEC: [number, number] = [360, 420]
// Seconds after the caution start: lucky dog, first wave around (one more car each second), end of line.
const PACE_FREE_PASS_SEC = 5
const PACE_WAVE_AROUND_SEC = 10
const PACE_END_OF_LINE_SEC = 20
const PACE_END_OF_LINE_CAR_IDX = 2
const ONE_TO_GO_SEC = 20
// irsdk_PaceFlags.
const TEAM_RAIN_SEC: [number, number] = [480, 720]
const TIRE_WEAR_SEC_PER_LAP = 0.06

const SECOND_CLASS_FROM_CAR_IDX = 10
const PARADE_SEC = 8
const RACE_LAPS = DOCUMENT ? 30 : 40
const CAMERA_SWITCH_SEC = 10
const PIT_STOP_SEC = DOCUMENT ? 28 : 5
const PIT_ROAD_PCT = 0.06
// Cars with this carIdx % 5 pit at the end of every 4th lap.
const PITTING_CAR_MOD = 2

const FAKE_SCENIC_GROUP = 10
const FAKE_CAMERA_GROUPS: CameraGroup[] = [
  { GroupNum: 11, GroupName: 'TV1' },
  { GroupNum: 12, GroupName: 'TV2' },
  { GroupNum: 9, GroupName: 'Cockpit' },
  { GroupNum: 20, GroupName: 'Chase' },
  { GroupNum: 18, GroupName: 'Blimp' },
  { GroupNum: FAKE_SCENIC_GROUP, GroupName: 'Scenic', IsScenic: true }
]

// irsdk_SessionState
const STATE_PARADE = 3
const STATE_RACING = 4

interface FakeDriverState {
  carIdx: number
  custId: number
  name: string
  carNumber: string
  flairName: string
  carScreenName: string
  iRating: number
  licString: string
  licColor: number
  basePaceSec: number
  currentLapPaceSec: number
  lapDistPct: number
  lapsCompleted: number
  lastLapTime: number
  bestLapTime: number
  pitStopRemainingSec: number
  tireCompound: number
  p2pRemainingSec: number
  teamName: string
  teamDrivers: string[]
  teamDriverIdx: number
  driverChangeInSec: number | null
  stintLaps: number
}

function licInfoFor(iRating: number): { licString: string; licColor: number } {
  if (iRating > 3000) return { licString: 'A 3.50', licColor: 0x1c4fd6 } // blue
  if (iRating > 2000) return { licString: 'B 2.80', licColor: 0x1fa62e } // green
  if (iRating > 1350) return { licString: 'C 2.10', licColor: 0xe6c229 } // yellow
  return { licString: 'D 1.50', licColor: 0xe6842a } // orange
}

const RADIO_CYCLE_SEC = 12
const RADIO_TALK_SEC = 5

function createDrivers(): FakeDriverState[] {
  return DRIVER_NAMES.map((name, carIdx) => {
    const iRating = 1500 + Math.round(Math.random() * 2500)
    const licInfo = licInfoFor(iRating)
    // Pace difference based on grid position. Short lap time for faster data changes,
    // real Monza GT3 lap time in document mode.
    const basePaceSec = DOCUMENT
      ? 107.4 + carIdx * 0.35 + (carIdx >= SECOND_CLASS_FROM_CAR_IDX ? 12 : 0)
      : 22 + carIdx * 0.35 + (carIdx >= SECOND_CLASS_FROM_CAR_IDX ? 3 : 0)
    return {
      carIdx,
      custId: 900000 + carIdx,
      name,
      carNumber: String(carIdx + 1),
      flairName: DRIVER_FLAIR_NAMES[carIdx] ?? '',
      carScreenName: DRIVER_CAR_SCREEN_NAMES[carIdx] ?? 'Fake GT3',
      iRating,
      licString: licInfo.licString,
      licColor: licInfo.licColor,
      basePaceSec,
      currentLapPaceSec: basePaceSec,
      lapDistPct: Math.random() * 0.05, // start offset instead of side-by-side
      lapsCompleted: 0,
      lastLapTime: -1,
      bestLapTime: -1,
      pitStopRemainingSec: 0,
      tireCompound: 0,
      p2pRemainingSec: 200,
      teamName: carIdx % 3 === 0 ? `${name.split(' ')[1]} Endurance Racing Motorsport` : `Team ${name.split(' ')[1]}`,
      // Two or three drivers per car.
      teamDrivers: [name, TEAM_MATES[carIdx % TEAM_MATES.length], ...(carIdx % 2 === 0 ? [TEAM_MATES[(carIdx + 3) % TEAM_MATES.length]] : [])],
      teamDriverIdx: 0,
      driverChangeInSec: null,
      stintLaps: 0
    }
  })
}

function scalarVar<T extends number | boolean>(value: T, unit = ''): TelemetryVariable<T> {
  return { name: '', description: '', unit, countAsTime: false, length: 1, varType: 4, value: [value] }
}

function arrayVar<T extends number | boolean>(value: T[], unit = ''): TelemetryVariable<T> {
  return { name: '', description: '', unit, countAsTime: false, length: value.length, varType: 4, value }
}

export class FakeIRacingSDK {
  private drivers = createDrivers()
  private simTimeSec = 0
  private lastTickAt = Date.now()
  private fuelLevel = 65 // L, typical GT3 tank
  private readonly fuelTankMaxL = 65
  private tireWearPct = 100 // simplified: same wear across all 3 zones per corner

  startSDK(): boolean {
    console.log('[irsdk-fake] fake SDK started - simulating a practice/race session at Monza')
    return true
  }

  // Timeouts keep the fake running at the same rate (~30Hz) as a real connect.
  // Otherwise the setImmediate() loop in simWorker.ts would spin unthrottled
  // and flood the main process with messages.
  waitForData(timeoutMs = 16): boolean {
    const elapsed = Date.now() - this.lastTickAt
    const remaining = timeoutMs - elapsed
    sleepSync(remaining)

    const now = Date.now()
    const dtSec = ((now - this.lastTickAt) / 1000) * TIME_SCALE
    this.lastTickAt = now
    this.advance(dtSec)
    return true
  }

  // Spectating: the picture runs through the replay system, 1 s behind the data like in iRacing.
  // Replay commands of the TV director move it. null = live.
  private replayTimeSec: number | null = null
  private replaySpeed = 1

  replay(command: SimReplayCommand): void {
    if (!SPECTATING) return
    if (command.action === 'live') {
      this.replayTimeSec = null
      this.replaySpeed = 1
    } else if (command.action === 'seek') {
      this.replayTimeSec = Math.max(0, Math.min(command.timeSec, this.simTimeSec - LIVE_PICTURE_DELAY_SEC))
    } else {
      this.replaySpeed = command.slowMotion ? 1 / Math.max(1, command.speed) : command.speed
    }
  }

  private pictureTimeSec(): number {
    return this.replayTimeSec ?? Math.max(0, this.simTimeSec - LIVE_PICTURE_DELAY_SEC)
  }

  private advance(dtSec: number): void {
    this.simTimeSec += dtSec
    if (this.replayTimeSec !== null) {
      this.replayTimeSec += dtSec * this.replaySpeed
      // Caught up with live.
      if (this.replayTimeSec >= this.simTimeSec - LIVE_PICTURE_DELAY_SEC) this.replayTimeSec = null
    }

    const player = this.drivers[PLAYER_CAR_IDX]
    const fuelBurnPerSec = (DOCUMENT ? 3.3 : 2.6) / player.basePaceSec // L per lap
    this.fuelLevel = Math.max(0, this.fuelLevel - fuelBurnPerSec * dtSec)
    // Down to 0% (flat) within a few minutes, so the Tires overlay quickly cycles through
    // its whole color range (green -> yellow -> dark -> flat/black) while testing.
    const TIRE_WEAR_ZERO_AT_SEC = DOCUMENT ? 4 * 3600 : 240
    this.tireWearPct = Math.max(0, 100 - (this.simTimeSec / TIRE_WEAR_ZERO_AT_SEC) * 100)

    for (const driver of this.drivers) {
      if (this.isP2pActive(driver)) driver.p2pRemainingSec = Math.max(0, driver.p2pRemainingSec - dtSec)
      if (driver.driverChangeInSec !== null) {
        driver.driverChangeInSec -= dtSec
        if (driver.driverChangeInSec <= 0) {
          driver.driverChangeInSec = null
          driver.teamDriverIdx = (driver.teamDriverIdx + 1) % driver.teamDrivers.length
        }
      }
      if (driver.pitStopRemainingSec > 0) {
        driver.pitStopRemainingSec = Math.max(0, driver.pitStopRemainingSec - dtSec)
        continue
      }
      driver.lapDistPct += dtSec / driver.currentLapPaceSec
      if (driver.lapDistPct >= 1) {
        driver.lapDistPct -= 1
        if (this.isPitLap(driver)) {
          driver.lapDistPct = 0
          driver.pitStopRemainingSec = PIT_STOP_SEC
          driver.tireCompound = driver.tireCompound === 0 ? 1 : 0
          if (TEAM_RACE) driver.driverChangeInSec = driver.carIdx % 4 === 1 ? PIT_STOP_SEC + LATE_DRIVER_CHANGE_SEC : 1
          driver.stintLaps = 0
        }
        driver.lapsCompleted += 1
        driver.lastLapTime = driver.currentLapPaceSec
        if (driver.bestLapTime < 0 || driver.lastLapTime < driver.bestLapTime) {
          driver.bestLapTime = driver.lastLapTime
        }
        driver.stintLaps += 1
        driver.currentLapPaceSec = TEAM_RACE
          ? driver.basePaceSec + driver.stintLaps * TIRE_WEAR_SEC_PER_LAP + (Math.random() - 0.5) * 0.3 + this.teamExtraPaceSec()
          : driver.basePaceSec + (Math.random() - 0.5) * 0.8
      }
    }
  }

  // Camera and radio cycles run in real time, also in document mode.
  private realTimeSec(): number {
    return this.simTimeSec / TIME_SCALE
  }

  // Each car pushes for 6 s every 40 s, staggered by carIdx.
  private isP2pActive(driver: FakeDriverState): boolean {
    return driver.pitStopRemainingSec <= 0 && driver.p2pRemainingSec > 0 && (this.simTimeSec + driver.carIdx * 5) % 40 < 6
  }

  // Camera commands from the TV director land here (see cameraControl.ts). Until the first one,
  // the camera moves through the field on its own. After it, the camera stays on the chosen car.
  private cameraGroupNum = FAKE_CAMERA_GROUPS[0].GroupNum
  private cameraOverrideCarIdx: number | null = null

  switchCamera(carNumber: string, groupNum: number): void {
    const driver = this.drivers.find((d) => d.carNumber === carNumber)
    if (driver) this.cameraOverrideCarIdx = driver.carIdx
    if (FAKE_CAMERA_GROUPS.some((group) => group.GroupNum === groupNum)) this.cameraGroupNum = groupNum
  }

  // iRacing shows the scenic camera while the car is not in the world, here it is the pit stop.
  private activeCameraGroup(): number {
    const isStopped = this.drivers[this.cameraCarIdx()].pitStopRemainingSec > 0
    return isStopped && !DOCUMENT ? FAKE_SCENIC_GROUP : this.cameraGroupNum
  }

  private cameraCarIdx(): number {
    if (this.cameraOverrideCarIdx !== null) return this.cameraOverrideCarIdx
    return Math.floor(this.realTimeSec() / CAMERA_SWITCH_SEC) % this.drivers.length
  }

  // Every RADIO_CYCLE_SEC another car speaks for RADIO_TALK_SEC, with two short breaks inside.
  private radioCarIdx(): number {
    const cycle = Math.floor(this.realTimeSec() / RADIO_CYCLE_SEC)
    const inCycle = this.realTimeSec() - cycle * RADIO_CYCLE_SEC
    const talking = inCycle < RADIO_TALK_SEC && !(inCycle > 1.5 && inCycle < 1.8) && !(inCycle > 3 && inCycle < 3.2)
    return talking ? (cycle * 3) % this.drivers.length : -1
  }

  getCameraInfo(): CameraInfo {
    return { Groups: FAKE_CAMERA_GROUPS }
  }

  // Normal mode: a few cars, every 4th lap. Team race: all cars every 5th lap, spread over the field.
  private pitPlan(driver: FakeDriverState): { period: number; phase: number } | null {
    if (TEAM_RACE) return { period: 5, phase: 1 + (driver.carIdx % 4) }
    return driver.carIdx % 5 === PITTING_CAR_MOD ? { period: 4, phase: 3 } : null
  }

  private sessionFlags(): number {
    if (DOCUMENT) return FLAG_BITS.green
    if (!TEAM_RACE) return FLAG_CYCLE[Math.floor(this.simTimeSec / FLAG_CYCLE_INTERVAL_SEC) % FLAG_CYCLE.length]
    const [from, to] = TEAM_CAUTION_SEC
    if (this.simTimeSec < from || this.simTimeSec >= to) return FLAG_BITS.green
    return this.simTimeSec >= to - ONE_TO_GO_SEC ? FLAG_BITS.caution | FLAG_BITS.oneLapToGreen : FLAG_BITS.caution
  }

  // Double file grid in the parade lap, single file behind the pace car under the team race caution.
  // Like iRacing: rows from 0 at the start and from 1 under caution, -1 in the pits.
  private paceValues(positions: number[]): { rows: number[]; lines: number[]; flags: number[] } {
    const none = { rows: this.drivers.map(() => -1), lines: this.drivers.map(() => -1), flags: this.drivers.map(() => 0) }
    if (this.simTimeSec < PARADE_SEC) {
      return {
        rows: positions.map((pos) => Math.floor((pos - 1) / 2)),
        lines: positions.map((pos) => (pos - 1) % 2),
        flags: none.flags
      }
    }
    const [from, to] = TEAM_CAUTION_SEC
    if (!TEAM_RACE || this.simTimeSec < from || this.simTimeSec >= to) return none
    const since = this.simTimeSec - from
    const progress = (d: FakeDriverState) => d.lapsCompleted + d.lapDistPct
    const leaderProgress = Math.max(...this.drivers.map(progress))
    const lapped = this.drivers
      .filter((d) => leaderProgress - progress(d) >= 1)
      .sort((a, b) => positions[a.carIdx] - positions[b.carIdx])
    const order = this.drivers
      .filter((d) => !this.isOnPitRoad(d))
      .sort((a, b) => positions[a.carIdx] - positions[b.carIdx])
    for (const [rank, d] of order.entries()) {
      none.rows[d.carIdx] = rank + 1
      none.lines[d.carIdx] = 0
    }
    lapped.forEach((d, index) => {
      if (index === 0 && since >= PACE_FREE_PASS_SEC) none.flags[d.carIdx] |= PACE_FLAG_FREE_PASS
      if (index > 0 && since >= PACE_WAVE_AROUND_SEC + index - 1) none.flags[d.carIdx] |= PACE_FLAG_WAVED_AROUND
    })
    if (since >= PACE_END_OF_LINE_SEC) none.flags[PACE_END_OF_LINE_CAR_IDX] |= PACE_FLAG_END_OF_LINE
    return none
  }

  // 0..1, a shower that comes and goes.
  private teamRain(): number {
    const [from, to] = TEAM_RAIN_SEC
    if (!TEAM_RACE || this.simTimeSec < from || this.simTimeSec >= to) return 0
    return Math.sin(((this.simTimeSec - from) / (to - from)) * Math.PI)
  }

  private teamExtraPaceSec(): number {
    const [from, to] = TEAM_CAUTION_SEC
    const caution = this.simTimeSec >= from && this.simTimeSec < to ? 8 : 0
    return caution + this.teamRain() * 3
  }

  private isPitLap(driver: FakeDriverState): boolean {
    const plan = this.pitPlan(driver)
    return plan !== null && driver.lapsCompleted % plan.period === plan.phase
  }

  // Pit entry at the end of the lap, the stop itself, pit exit at the start of the next lap.
  private isOnPitRoad(driver: FakeDriverState): boolean {
    if (driver.pitStopRemainingSec > 0) return true
    if (this.isPitLap(driver) && driver.lapDistPct > 1 - PIT_ROAD_PCT) return true
    const plan = this.pitPlan(driver)
    return plan !== null && driver.lapsCompleted % plan.period === (plan.phase + 1) % plan.period &&
      driver.lapsCompleted > 0 && driver.lapDistPct < PIT_ROAD_PCT
  }

  private trackSurface(driver: FakeDriverState): number {
    if (driver.pitStopRemainingSec > 0) return 1 // in pit stall
    return this.isOnPitRoad(driver) ? 2 : 3 // approaching pits / on track
  }

  private computePositions(): number[] {
    const order = this.drivers
      .map((d) => ({ carIdx: d.carIdx, progress: d.lapsCompleted + d.lapDistPct }))
      .sort((a, b) => b.progress - a.progress)

    const positions = new Array<number>(this.drivers.length)
    order.forEach((entry, i) => {
      positions[entry.carIdx] = i + 1
    })
    return positions
  }

  private computeGapsToLeader(): number[] {
    const leaderProgress = Math.max(...this.drivers.map((d) => d.lapsCompleted + d.lapDistPct))
    return this.drivers.map((d) => (leaderProgress - (d.lapsCompleted + d.lapDistPct)) * d.basePaceSec)
  }

  getTelemetry(): TelemetryVarList {
    const player = this.drivers[PLAYER_CAR_IDX]

    // variations for speed, RPM and gear so it doesn't look constant, but like corners/straights
    const wave = Math.sin(player.lapDistPct * Math.PI * 10)
    const speedMps = DOCUMENT
      ? DOCUMENT_TOP_SPEED_MPS * (0.6 + 0.4 * wave)
      : Math.max(15, AVG_SPEED_MPS * (0.55 + 0.45 * wave))
    const gear = Math.min(6, Math.max(1, Math.floor(speedMps / 12) + 1))
    const revPhase = (player.lapDistPct * 10) % 1
    const rpm = RPM_IDLE + revPhase * (RPM_SL_BLINK + 500 - RPM_IDLE)
    const accelerating = Math.cos(player.lapDistPct * Math.PI * 10) > 0
    const clutchEngaged = revPhase < 0.06 ? 0.1 : 1

    const positions = this.computePositions()
    const pace = this.paceValues(positions)
    const currentLapTime = player.lapDistPct * player.currentLapPaceSec

    const tireWearFrac = this.tireWearPct / 100 // SDK gives 0..1 despite its "%" unit label
    // Front tires run a bit hotter than rear. This varies slightly with track
    // position, just for visual variety.
    const baseTireTemp = 75 + 15 * Math.sin(player.lapDistPct * Math.PI * 4)

    return {
      SessionTime: scalarVar(this.simTimeSec, 's'),
      SessionTimeRemain: scalarVar(Math.max(0, SESSION_DURATION_SEC - this.simTimeSec), 's'),
      SessionTimeTotal: scalarVar(SESSION_DURATION_SEC, 's'),
      SessionTimeOfDay: scalarVar((START_TIME_OF_DAY_SEC + this.simTimeSec) % 86400, 's'),
      SessionNum: scalarVar(0),
      AirTemp: scalarVar(TEAM_RACE ? 21 + 2 * Math.sin(this.simTimeSec / 600) : 21, 'C'),
      TrackTempCrew: scalarVar(TEAM_RACE ? 28 + 6 * Math.sin(this.simTimeSec / 900) - 4 * this.teamRain() : 28, 'C'),
      Precipitation: scalarVar(this.teamRain()),
      TrackWetness: scalarVar(TEAM_RACE ? 1 + Math.round(this.teamRain() * 4) : 0),

      IsOnTrack: scalarVar(!SPECTATING),
      // Switches every 10 s to test the setup cover.
      IsGarageVisible: scalarVar(Math.floor(this.simTimeSec / 10) % 2 === 1),
      IsReplayPlaying: scalarVar(SPECTATING),
      ReplayFrameNumEnd: scalarVar(Math.round((this.simTimeSec - this.pictureTimeSec()) * 60) - 59),
      ReplaySessionTime: scalarVar(this.pictureTimeSec(), 's'),
      ReplaySessionNum: scalarVar(0),
      // Fake driver never pits. This matches CarIdxTrackSurface's own
      // "always on track" simplification below.
      OnPitRoad: scalarVar(false),
      PlayerCarIdx: scalarVar(PLAYER_CAR_IDX),
      CamCarIdx: scalarVar(this.cameraCarIdx()),
      RadioTransmitCarIdx: scalarVar(this.radioCarIdx()),
      CamGroupNumber: scalarVar(this.activeCameraGroup()),
      SessionState: scalarVar(this.simTimeSec < PARADE_SEC ? STATE_PARADE : STATE_RACING),
      // Team mode is a timed race, 32767 = no lap limit.
      SessionLapsTotal: scalarVar(TEAM_RACE ? 32767 : RACE_LAPS),
      PlayerCarPosition: scalarVar(positions[PLAYER_CAR_IDX]),
      PlayerCarMyIncidentCount: scalarVar(2),
      PlayerCarDriverIncidentCount: scalarVar(2),
      PlayerCarTeamIncidentCount: scalarVar(TEAM_RACE ? 6 : 2),

      Speed: scalarVar(speedMps),
      RPM: scalarVar(rpm),
      Gear: scalarVar(gear),
      Throttle: scalarVar(accelerating ? 0.85 : 0.1),
      Brake: scalarVar(accelerating ? 0 : 0.5),
      Clutch: scalarVar(clutchEngaged),
      FuelLevel: scalarVar(this.fuelLevel),
      FuelLevelPct: scalarVar(this.fuelLevel / this.fuelTankMaxL),
      // Fake driver never engages the limiter. This matches OnPitRoad always being false above.
      EngineWarnings: scalarVar(0),
      // Fixed "top off to full" plan, so the Fuel overlay's next-fill display
      // has a non-empty value to show in dev mode.
      PitSvFuel: scalarVar(Math.max(0, this.fuelTankMaxL - this.fuelLevel)),
      Lap: scalarVar(player.lapsCompleted + 1),
      LapDistPct: scalarVar(player.lapDistPct),
      LapCurrentLapTime: scalarVar(currentLapTime),
      LapLastLapTime: scalarVar(player.lastLapTime),
      LapBestLapTime: scalarVar(player.bestLapTime),
      LapDeltaToSessionBestLap: scalarVar(player.bestLapTime > 0 ? player.lastLapTime - player.bestLapTime : 0),
      // Real iRacing only flags this valid once a reference lap exists AND
      // at least one lap has been driven against it.
      // Mocked here as "a best lap exists and this isn't the lap that just set it".
      LapDeltaToSessionBestLap_OK: scalarVar(player.bestLapTime > 0 && player.lapsCompleted > 0),

      CarIdxLapDistPct: arrayVar(this.drivers.map((d) => d.lapDistPct)),
      CarIdxLap: arrayVar(this.drivers.map((d) => d.lapsCompleted + 1)),
      CarIdxLapCompleted: arrayVar(this.drivers.map((d) => d.lapsCompleted)),
      CarIdxLastLapTime: arrayVar(this.drivers.map((d) => d.lastLapTime)),
      CarIdxBestLapTime: arrayVar(this.drivers.map((d) => d.bestLapTime)),
      CarIdxEstTime: arrayVar(this.drivers.map((d) => d.lapDistPct * d.currentLapPaceSec)),
      CarIdxTrackSurface: arrayVar(this.drivers.map((d) => this.trackSurface(d))),
      CarIdxOnPitRoad: arrayVar(this.drivers.map((d) => this.isOnPitRoad(d))),
      CarIdxTireCompound: arrayVar(this.drivers.map((d) => d.tireCompound)),
      CarIdxP2P_Count: arrayVar(this.drivers.map((d) => Math.ceil(d.p2pRemainingSec))),
      CarIdxP2P_Status: arrayVar(this.drivers.map((d) => this.isP2pActive(d))),
      // One driver gets a drive-through every other 10 s, for the Standings penalty flag.
      CarIdxSessionFlags: arrayVar(
        this.drivers.map((_, i) => (!DOCUMENT && i === 3 && Math.floor(this.simTimeSec / 10) % 2 === 1 ? FLAG_BITS.black : 0))
      ),
      CarIdxRPM: arrayVar(this.drivers.map((d, i) => (i === PLAYER_CAR_IDX ? rpm : 6000))),
      CarIdxGear: arrayVar(this.drivers.map((d, i) => (i === PLAYER_CAR_IDX ? gear : 4))),
      CarIdxSteer: arrayVar(this.drivers.map(() => 0)),
      CarIdxPosition: arrayVar(positions),
      CarIdxF2Time: arrayVar(this.computeGapsToLeader()),
      SessionFlags: scalarVar(this.sessionFlags()),
      PaceMode: scalarVar(this.simTimeSec < PARADE_SEC ? 1 : 2),
      CarIdxPaceRow: arrayVar(pace.rows),
      CarIdxPaceLine: arrayVar(pace.lines),
      CarIdxPaceFlags: arrayVar(pace.flags),

      LFwearL: scalarVar(tireWearFrac),
      LFwearM: scalarVar(tireWearFrac),
      LFwearR: scalarVar(tireWearFrac),
      RFwearL: scalarVar(tireWearFrac),
      RFwearM: scalarVar(tireWearFrac),
      RFwearR: scalarVar(tireWearFrac),
      LRwearL: scalarVar(tireWearFrac),
      LRwearM: scalarVar(tireWearFrac),
      LRwearR: scalarVar(tireWearFrac),
      RRwearL: scalarVar(tireWearFrac),
      RRwearM: scalarVar(tireWearFrac),
      RRwearR: scalarVar(tireWearFrac),

      LFtempCL: scalarVar(baseTireTemp + 4),
      LFtempCM: scalarVar(baseTireTemp + 6),
      LFtempCR: scalarVar(baseTireTemp + 5),
      RFtempCL: scalarVar(baseTireTemp + 7),
      RFtempCM: scalarVar(baseTireTemp + 9),
      RFtempCR: scalarVar(baseTireTemp + 8),
      LRtempCL: scalarVar(baseTireTemp - 6),
      LRtempCM: scalarVar(baseTireTemp - 4),
      LRtempCR: scalarVar(baseTireTemp - 5),
      RRtempCL: scalarVar(baseTireTemp - 3),
      RRtempCM: scalarVar(baseTireTemp - 1),
      RRtempCR: scalarVar(baseTireTemp - 2)
    }
  }

  getDriverInfo(): DriverInfo | null {
    const drivers: Driver[] = this.drivers.map((d) => ({
      CarIdx: d.carIdx,
      CarPath: DRIVER_CAR_PATHS[d.carIdx % DRIVER_CAR_PATHS.length],
      CarDesignStr: `${(d.carIdx * 7) % 24},${designColors(d.carIdx)}`,
      CarNumberDesignStr: '0,0,ffffff,777777,000000',
      // Each team driver has an own helmet.
      HelmetDesignStr: `${(d.carIdx * 5 + d.teamDriverIdx * 3) % 40},${designColors(d.carIdx + d.teamDriverIdx * 2 + 1)}`,
      CarNumberRaw: d.carIdx + 1,
      UserName: TEAM_RACE ? d.teamDrivers[d.teamDriverIdx] : d.name,
      UserID: TEAM_RACE ? d.custId * 10 + d.teamDriverIdx : d.custId,
      TeamName: TEAM_RACE ? d.teamName : d.name,
      CarNumber: d.carNumber,
      FlairName: d.flairName,
      CarClassID: d.carIdx >= SECOND_CLASS_FROM_CAR_IDX ? 2 : 1,
      CarClassColor: d.carIdx >= SECOND_CLASS_FROM_CAR_IDX ? 0xe6c229 : 0x8e44ad,
      CarID: 1,
      CarIsPaceCar: 0,
      CarScreenName: d.carScreenName,
      CarClassShortName: d.carIdx >= SECOND_CLASS_FROM_CAR_IDX ? 'TCR' : 'GT3',
      CarClassEstLapTime: d.basePaceSec,
      IRating: d.iRating,
      LicString: d.licString,
      LicColor: d.licColor,
      IsSpectator: 0,
      CurDriverIncidentCount: 0
    }))

    return {
      DriverCarIdx: PLAYER_CAR_IDX,
      DriverCarIdleRPM: RPM_IDLE,
      DriverCarSLFirstRPM: RPM_SL_FIRST,
      DriverCarSLShiftRPM: RPM_SL_SHIFT,
      DriverCarSLLastRPM: RPM_SL_LAST,
      DriverCarSLBlinkRPM: RPM_SL_BLINK,
      DriverCarFuelMaxLtr: this.fuelTankMaxL,
      DriverCarMaxFuelPct: 0, // unrestricted, matches "no event fuel-load rule"
      DriverTires: [
        { TireIndex: 0, TireCompoundType: 'Hard' },
        { TireIndex: 1, TireCompoundType: 'Wet' }
      ],
      Drivers: drivers
    }
  }

  getWeekendInfo(): WeekendInfo | null {
    return {
      TrackID: TRACK_ID,
      TrackName: 'monza full',
      TrackDisplayName: 'Autodromo Nazionale Monza (Fake)',
      TrackLength: `${(TRACK_LENGTH_M / 1000).toFixed(2)} km`,
      TrackLatitude: '45.620 m',
      TrackLongitude: '9.289 m',
      WeekendOptions: { Date: '2026-06-20T00:00:00.000Z', IncidentLimit: '17x' },
      ...(TEAM_RACE ? { TeamRacing: 1, DCRuleSet: 'DriveFairShare_AllMustDrive', MinDrivers: 2, MaxDrivers: 3 } : {})
    }
  }

  getSessionInfo(): SessionList | null {
    return {
      Sessions: [
        {
          SessionNum: 0,
          SessionType: 'Race',
          SessionTrackRubberState: 'Optimum Dry',
          ResultsPositions: []
        }
      ]
    }
  }
}
