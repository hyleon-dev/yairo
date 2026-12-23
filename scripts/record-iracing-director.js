// One-off local tool. Not part of the running app.
// Records the iRacing values the TV director plans need (dev-docs/tv-director-features/
// live-checks-iracing.md) as JSON lines to iracing-recordings/director-<time>.jsonl (not committed).
// Record types:
// - "vars": once per connection, which watched variables exist (unit, description).
// - "change": a watched value changed (scalar or per car).
// - "jump": ReplaySessionTime moved more than JUMP_SEC beyond what the play speed explains.
// - "fast": every second, replay state and the camera car (values that change all the time).
// - "sample": every 10 s, all watched values plus the slow ones (fuel, session times, gaps per car).
// - "yaml": a watched YAML block changed after a session update.
// - "marker": a note typed into the console.
// Every record has "t" (s since start) and "st" (SessionTime). Ctrl+C ends.
// Usage: npm run record:iracing (iRacing running, any session)
const fs = require('node:fs')
const path = require('node:path')
const readline = require('node:readline')
const { IrsdkClient } = require('../src/main/sim/iracing/irsdkClient')
const { consoleInput } = require('./console-input.js')

const TICK_MS = 100
const FAST_EVERY_MS = 1000
const SAMPLE_EVERY_MS = 10_000
const RECONNECT_MS = 2000
const JUMP_SEC = 1

// [name, rounding step]. Step 0 = exact value.
const SCALAR_WATCH = [
  ['IsReplayPlaying', 0], ['ReplayPlaySpeed', 0], ['ReplayPlaySlowMotion', 0], ['ReplaySessionNum', 0],
  ['SessionNum', 0], ['CamCarIdx', 0], ['CamGroupNumber', 0], ['CamCameraNumber', 0], ['CamCameraState', 0],
  ['SessionState', 0], ['SessionFlags', 0], ['PaceMode', 0], ['SessionLapsRemainEx', 0],
  ['PlayerCarIdx', 0], ['IsOnTrack', 0], ['PitSvFlags', 0], ['PitSvFuel', 0.1], ['PitSvTireCompound', 0],
  ['FastRepairAvailable', 0], ['FastRepairUsed', 0], ['TireSetsAvailable', 0], ['DCLapStatus', 0],
  ['DCDriversSoFar', 0], ['PlayerCarTowTime', 10],
  ['RadioTransmitCarIdx', 0], ['RadioTransmitRadioIdx', 0], ['RadioTransmitFrequencyIdx', 0],
  ['WeatherDeclaredWet', 0], ['TrackWetness', 0], ['Precipitation', 0.05], ['Skies', 0]
]
// Change constantly. Only in "fast" and "sample" records.
const SCALAR_FAST = ['ReplayFrameNum', 'ReplayFrameNumEnd', 'ReplaySessionTime']
const SCALAR_SLOW = ['SessionTimeOfDay', 'SessionTimeRemain', 'SessionTimeTotal', 'FuelLevel', 'FuelLevelPct']
const CAR_WATCH = [
  ['CarIdxSessionFlags', 0], ['CarIdxFastRepairsUsed', 0], ['CarIdxP2P_Count', 0], ['CarIdxP2P_Status', 0],
  ['CarIdxTireCompound', 0], ['CarIdxQualTireCompound', 0], ['CarIdxPaceLine', 0], ['CarIdxPaceRow', 0],
  ['CarIdxPaceFlags', 0], ['CarIdxTrackSurface', 0], ['CarIdxTrackSurfaceMaterial', 0], ['CarIdxOnPitRoad', 0]
]
// Only for the camera car, in "fast" records.
// Change all the time. Only in "sample" records, for every car.
const CAR_SLOW = [['CarIdxPosition', 0], ['CarIdxClassPosition', 0], ['CarIdxF2Time', 0.01], ['CarIdxEstTime', 0.01],
  ['CarIdxLapCompleted', 0], ['CarIdxLapDistPct', 0.001]]
const CAM_CAR_FAST = [['CarIdxLapDistPct', 0.001], ['CarIdxSteer', 0.05], ['CarIdxRPM', 10], ['CarIdxGear', 0]]
const YAML_BLOCKS = ['WeekendInfo', 'SessionInfo', 'DriverInfo', 'SplitTimeInfo', 'RadioInfo', 'QualifyResultsInfo',
  'CameraInfo']
// Not printed to the console (too many changes), still written to the file.
const QUIET = new Set(['CarIdxTrackSurface', 'CarIdxTrackSurfaceMaterial', 'CarIdxOnPitRoad', 'PlayerCarTowTime',
  'PitSvFuel'])
const HEX = new Set(['SessionFlags', 'CarIdxSessionFlags', 'CamCameraState', 'PitSvFlags', 'CarIdxPaceFlags',
  'PaceMode'])

const outDir = path.join(__dirname, '..', 'iracing-recordings')
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const outPath = path.join(outDir, `director-${stamp}.jsonl`)

const roundTo = (v, step) => {
  if (typeof v !== 'number' || !step) return v
  return Math.round(Math.round(v / step) * step * 1e6) / 1e6
}
const show = (name, v) => (HEX.has(name) && typeof v === 'number' ? `0x${v.toString(16)}` : JSON.stringify(v))

function main() {
  fs.mkdirSync(outDir, { recursive: true })
  const out = fs.createWriteStream(outPath, { flags: 'a' })
  const startMs = Date.now()
  let records = 0
  let sessionTime = null
  const write = (rec) => {
    out.write(JSON.stringify({ t: roundTo((Date.now() - startMs) / 1000, 0.1), st: sessionTime, ...rec }) + '\n')
    records++
  }

  const sdk = new IrsdkClient()
  let connected = false
  let lastStart = 0
  let lastFast = 0
  let lastSample = 0
  let prevScalars = new Map()
  let prevTimes = null
  let prevCars = new Map()
  const prevYaml = new Map()
  let roster = new Map()
  let driverInfoRef = null

  const tel = () => sdk.getTelemetry()
  const value = (name, i = 0) => {
    const v = tel()[name]?.value
    return v && v.length > i ? v[i] : null
  }
  const carLabel = (idx) => {
    const d = roster.get(idx)
    return d ? `#${d.CarNumber} ${d.UserName} (idx ${idx})` : `idx ${idx}`
  }

  const updateRoster = () => {
    const info = sdk.getDriverInfo()
    if (info === driverInfoRef) return
    driverInfoRef = info
    roster = new Map()
    for (const d of info?.Drivers ?? []) {
      if (d.IsSpectator || d.CarIsPaceCar) continue
      roster.set(d.CarIdx, d)
    }
  }

  const writeVars = () => {
    const names = [...SCALAR_WATCH.map(([n]) => n), ...SCALAR_FAST, ...SCALAR_SLOW, ...CAR_WATCH.map(([n]) => n), ...CAR_SLOW.map(([n]) => n),
      ...CAM_CAR_FAST.map(([n]) => n), 'SessionTime']
    const vars = {}
    const missing = []
    for (const name of new Set(names)) {
      const v = tel()[name]
      if (v) vars[name] = { unit: v.unit, desc: v.description, length: v.length }
      else missing.push(name)
    }
    write({ type: 'vars', vars, missing })
    if (missing.length) console.log(`missing variables: ${missing.join(', ')}`)
  }

  const readScalars = () => new Map(SCALAR_WATCH.map(([name, step]) => [name, roundTo(value(name), step)]))

  const readCars = () => {
    const cars = new Map()
    for (const idx of roster.keys()) {
      cars.set(idx, Object.fromEntries(CAR_WATCH.map(([name, step]) => [name, roundTo(value(name, idx), step)])))
    }
    return cars
  }

  const checkYaml = () => {
    for (const name of YAML_BLOCKS) {
      const block = sdk.getSessionBlock(name)
      const prev = prevYaml.get(name)
      if (prev && prev.ref === block) continue
      const text = JSON.stringify(block)
      if (prev && prev.text === text) {
        prev.ref = block
        continue
      }
      prevYaml.set(name, { ref: block, text })
      write({ type: 'yaml', block: name, value: block })
      if (prev) console.log(`[yaml] ${name} updated`)
    }
  }

  const tick = () => {
    if (!connected && Date.now() - lastStart > RECONNECT_MS) {
      lastStart = Date.now()
      sdk.startSDK()
    }
    const hasData = sdk.waitForData(TICK_MS / 2)
    if (!hasData) {
      if (connected && !sdk.startSDK()) {
        connected = false
        write({ type: 'change', scope: 'connection', field: 'connected', from: true, to: false })
        console.log('[iracing] disconnected')
      }
      return
    }
    if (!connected) {
      connected = true
      prevScalars = new Map()
      prevTimes = null
      prevCars = new Map()
      prevYaml.clear()
      driverInfoRef = null
      write({ type: 'change', scope: 'connection', field: 'connected', from: false, to: true })
      console.log('[iracing] connected')
      writeVars()
    }

    sessionTime = roundTo(value('SessionTime'), 0.01)
    updateRoster()
    checkYaml()

    const scalars = readScalars()
    for (const [name, v] of scalars) {
      if (!prevScalars.has(name) || prevScalars.get(name) === v) continue
      write({ type: 'change', scope: 'session', field: name, from: prevScalars.get(name), to: v })
      if (!QUIET.has(name)) console.log(`[session] ${name}: ${show(name, prevScalars.get(name))} -> ${show(name, v)}`)
    }
    prevScalars = scalars

    const cars = readCars()
    for (const [idx, car] of cars) {
      const prev = prevCars.get(idx)
      if (!prev) continue
      for (const [name] of CAR_WATCH) {
        if (prev[name] === car[name]) continue
        write({ type: 'change', scope: 'car', carIdx: idx, car: carLabel(idx), field: name, from: prev[name], to: car[name] })
        if (!QUIET.has(name)) console.log(`[car] ${carLabel(idx)} ${name}: ${show(name, prev[name])} -> ${show(name, car[name])}`)
      }
    }
    prevCars = cars

    // Expected replay movement from play speed (slow motion: 1/(speed+1)). More than that is a jump.
    // Wall clock, not SessionTime: in an offline replay SessionTime follows the replay.
    const replayTime = value('ReplaySessionTime')
    const wallSec = Date.now() / 1000
    if (typeof replayTime === 'number') {
      if (prevTimes) {
        const speed = value('ReplayPlaySpeed') ?? 1
        const rate = value('ReplayPlaySlowMotion') ? 1 / (Math.abs(speed) + 1) * Math.sign(speed) : speed
        const moved = replayTime - prevTimes.replay - (wallSec - prevTimes.wall) * rate
        if (Math.abs(moved) > JUMP_SEC) {
          write({ type: 'jump', from: roundTo(prevTimes.replay, 0.01), to: roundTo(replayTime, 0.01), sec: roundTo(moved, 0.01),
            frameNumEnd: value('ReplayFrameNumEnd'), camCarIdx: value('CamCarIdx') })
          console.log(`[replay] jump ${roundTo(moved, 0.1)} s to ${roundTo(replayTime, 0.1)}`)
        }
      }
      prevTimes = { replay: replayTime, wall: wallSec }
    }

    if (Date.now() - lastFast >= FAST_EVERY_MS) {
      lastFast = Date.now()
      const camIdx = value('CamCarIdx')
      write({
        type: 'fast',
        replay: Object.fromEntries(SCALAR_FAST.map((n) => [n, roundTo(value(n), n === 'ReplaySessionTime' ? 0.01 : 0)])),
        camCar: camIdx === null ? null : {
          carIdx: camIdx,
          ...Object.fromEntries(CAM_CAR_FAST.map(([n, step]) => [n, roundTo(value(n, camIdx), step)]))
        }
      })
    }

    if (Date.now() - lastSample >= SAMPLE_EVERY_MS) {
      lastSample = Date.now()
      write({
        type: 'sample',
        scalars: Object.fromEntries(scalars),
        slow: Object.fromEntries([...SCALAR_FAST, ...SCALAR_SLOW].map((n) => [n, roundTo(value(n), 0.01)])),
        cars: Object.fromEntries(cars),
        carsSlow: Object.fromEntries([...roster.keys()].map((idx) => [idx,
          Object.fromEntries(CAR_SLOW.map(([name, step]) => [name, roundTo(value(name, idx), step)]))]))
      })
    }
  }

  const loop = setInterval(() => {
    try {
      tick()
    } catch (err) {
      console.error(`error: ${err.message}`)
    }
  }, TICK_MS)

  console.log(`recording to ${outPath}`)
  console.log('waiting for iRacing... type a note + Enter for a marker, Ctrl+C to stop')

  const rl = readline.createInterface({ input: consoleInput() })
  rl.on('line', (line) => {
    const note = line.trim()
    if (!note) return
    write({ type: 'marker', note })
    console.log(`marker saved: ${note}`)
  })

  const status = setInterval(() => {
    if (connected) console.log(`-- session time ${sessionTime}s, ${roster.size} cars, ${records} records`)
  }, 30_000)

  process.on('SIGINT', () => {
    clearInterval(loop)
    clearInterval(status)
    rl.close()
    sdk.stopSDK()
    out.end(() => {
      console.log(`\nsaved ${records} records to ${outPath}`)
      process.exit(0)
    })
  })
}

main()
