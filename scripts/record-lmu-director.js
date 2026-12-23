// One-off local tool. Not part of the running app.
// Records the LMU values the TV director needs (dev-docs/plan-tv-director.md, section 14)
// as JSON lines to lmu-recordings/director-<time>.jsonl (not committed).
// Record types: "change" when a watched value changes, "sample" with all values every
// SAMPLE_EVERY_MS, "once" for slow REST answers, "marker" for notes typed into the console.
// Type a note and press Enter to add a marker (e.g. "car 7 enters pits"). Ctrl+C ends.
// Usage: node scripts/record-lmu-director.js (no npm script, rarely needed)
const fs = require('node:fs')
const path = require('node:path')
const readline = require('node:readline')
const { LMU_SIZES, LMU_OFFSETS: O } = require('../src/main/sim/lmu/lmuOffsets.ts')
const { openLmuSharedMemory, str, vec3, rest } = require('./lmu-shm.js')

const POLL_MS = 500
const REST_FAST_MS = 1000
const SAMPLE_EVERY_MS = 10000

const outDir = path.join(__dirname, '..', 'lmu-recordings')
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const outPath = path.join(outDir, `director-${stamp}.jsonl`)

const SESSION_WATCH = ['session', 'startET', 'maxLaps', 'numVehicles', 'gamePhase', 'yellowFlagState', 'sectorFlag', 'startLight',
  'numRedLights', 'inRealtime', 'gameMode', 'serverName', 'raining', 'darkCloud', 'cloudCoverage', 'avgPathWetness']
// Printed to the console. place and totalLaps are only written to the file.
const CAR_PRINT = ['inPits', 'pitState', 'control', 'individualPhase', 'finishStatus', 'serverScored', 'inGarageStall',
  'numPitstops', 'underYellow', 'flag', 'countLapFlag', 'frontCompound', 'rearCompound', 'pitGroup']
const CAR_WATCH = [...CAR_PRINT, 'place', 'totalLaps', 'qualification']
const REST_FAST = ['/rest/watch/focus', '/rest/replay/isActive', '/rest/sessions/GetGameState',
  '/rest/replay/CameraController/getCameraInfo']
const REST_SLOW = ['/rest/watch/sessionInfo', '/rest/watch/standings']
const REST_ONCE = ['/rest/sessions/getAllVehicles', '/rest/sessions/GetSessionsInfoForEvent', '/rest/sessions/weather']

const round = (v, digits = 2) => Math.round(v * 10 ** digits) / 10 ** digits

function parseSession(buf) {
  const b = O.root.scoring + O.scoring.scoringInfo
  const s = O.scoringInfo
  const wind = vec3(buf, b + s.mWind)
  return {
    trackName: str(buf, b + s.mTrackName, 64),
    session: buf.readInt32LE(b + s.mSession),
    startET: round(buf.readFloatLE(b + s.mStartET)),
    currentET: round(buf.readDoubleLE(b + s.mCurrentET)),
    endET: round(buf.readDoubleLE(b + s.mEndET)),
    maxLaps: buf.readInt32LE(b + s.mMaxLaps),
    numVehicles: buf.readInt32LE(b + s.mNumVehicles),
    gamePhase: buf.readUInt8(b + s.mGamePhase),
    yellowFlagState: buf.readInt8(b + s.mYellowFlagState),
    sectorFlag: [0, 1, 2].map((i) => buf.readInt8(b + s.mSectorFlag + i)).join(','),
    startLight: buf.readUInt8(b + s.mStartLight),
    numRedLights: buf.readUInt8(b + s.mNumRedLights),
    inRealtime: buf.readUInt8(b + s.mInRealtime) !== 0,
    gameMode: buf.readUInt8(b + s.mGameMode),
    serverName: str(buf, b + s.mServerName, 32),
    sessionTimeRemaining: round(buf.readFloatLE(b + s.mSessionTimeRemaining)),
    timeOfDay: round(buf.readFloatLE(b + s.mTimeOfDay)),
    darkCloud: round(buf.readDoubleLE(b + s.mDarkCloud)),
    raining: round(buf.readDoubleLE(b + s.mRaining)),
    cloudCoverage: buf.readUInt8(b + s.mCloudCoverage),
    ambientTemp: round(buf.readDoubleLE(b + s.mAmbientTemp), 1),
    trackTemp: round(buf.readDoubleLE(b + s.mTrackTemp), 1),
    wind: { x: round(wind.x), y: round(wind.y), z: round(wind.z) },
    minPathWetness: round(buf.readDoubleLE(b + s.mMinPathWetness)),
    maxPathWetness: round(buf.readDoubleLE(b + s.mMaxPathWetness)),
    avgPathWetness: round(buf.readDoubleLE(b + s.mAvgPathWetness))
  }
}

// Tire compounds come from telemetry, which has its own car order.
function parseCompounds(buf) {
  const tb = O.root.telemetry
  const n = Math.min(buf.readUInt8(tb + O.telemetry.activeVehicles), 104)
  const t = O.telemInfo
  const byId = new Map()
  for (let i = 0; i < n; i++) {
    const b = tb + O.telemetry.telemInfo + i * LMU_SIZES.telemInfo
    byId.set(buf.readInt32LE(b + t.mID), {
      frontCompound: `${str(buf, b + t.mFrontTireCompoundName, 18)} (${buf.readUInt8(b + t.mFrontTireCompoundIndex)})`,
      rearCompound: `${str(buf, b + t.mRearTireCompoundName, 18)} (${buf.readUInt8(b + t.mRearTireCompoundIndex)})`
    })
  }
  return byId
}

function parseCars(buf, count) {
  const compounds = parseCompounds(buf)
  const v = O.vehScoring
  const cars = []
  for (let i = 0; i < Math.max(0, Math.min(count, 104)); i++) {
    const b = O.root.scoring + O.scoring.vehScoringInfo + i * LMU_SIZES.vehScoring
    const id = buf.readInt32LE(b + v.mID)
    cars.push({
      id,
      driver: str(buf, b + v.mDriverName, 32),
      vehicle: str(buf, b + v.mVehicleName, 64),
      vehicleClass: str(buf, b + v.mVehicleClass, 32),
      pitGroup: str(buf, b + v.mPitGroup, 24),
      isPlayer: buf.readUInt8(b + v.mIsPlayer) !== 0,
      place: buf.readUInt8(b + v.mPlace),
      qualification: buf.readInt32LE(b + v.mQualification),
      totalLaps: buf.readInt16LE(b + v.mTotalLaps),
      lapDist: round(buf.readDoubleLE(b + v.mLapDist), 0),
      pitLapDist: round(buf.readFloatLE(b + v.mPitLapDist), 0),
      inPits: buf.readUInt8(b + v.mInPits) !== 0,
      pitState: buf.readUInt8(b + v.mPitState),
      inGarageStall: buf.readUInt8(b + v.mInGarageStall) !== 0,
      numPitstops: buf.readInt16LE(b + v.mNumPitstops),
      control: buf.readInt8(b + v.mControl),
      individualPhase: buf.readUInt8(b + v.mIndividualPhase),
      finishStatus: buf.readInt8(b + v.mFinishStatus),
      serverScored: buf.readUInt8(b + v.mServerScored),
      underYellow: buf.readUInt8(b + v.mUnderYellow) !== 0,
      flag: buf.readUInt8(b + v.mFlag),
      countLapFlag: buf.readUInt8(b + v.mCountLapFlag),
      ...(compounds.get(id) ?? { frontCompound: null, rearCompound: null })
    })
  }
  return cars
}

const show = (v) => (typeof v === 'string' ? v : JSON.stringify(v))
const carLabel = (c) => `#${c.id} ${show(c.driver)} (P${c.place}, ${show(c.vehicleClass)})`

async function main() {
  const shm = openLmuSharedMemory()
  fs.mkdirSync(outDir, { recursive: true })
  const out = fs.createWriteStream(outPath, { flags: 'a' })
  const startMs = Date.now()
  let records = 0
  let lastET = 0
  const write = (rec) => {
    out.write(JSON.stringify({ t: round((Date.now() - startMs) / 1000, 1), et: lastET, ...rec }) + '\n')
    records++
  }

  let prevSession = null
  const prevCars = new Map()
  const prevRest = new Map()
  let lastSample = 0

  const pollShm = () => {
    const buf = shm.snapshot()
    if (!buf) return
    const session = parseSession(buf)
    const cars = parseCars(buf, session.numVehicles)
    lastET = session.currentET

    if (prevSession) {
      for (const key of SESSION_WATCH) {
        if (prevSession[key] === session[key]) continue
        write({ type: 'change', scope: 'session', field: key, from: prevSession[key], to: session[key] })
        console.log(`[session] ${key}: ${show(prevSession[key])} -> ${show(session[key])}`)
      }
      if (prevSession.session !== session.session) prevCars.clear()
    } else {
      console.log(`track ${show(session.trackName)}, session ${session.session}, startET ${session.startET}, phase ${session.gamePhase}, ${session.numVehicles} cars`)
    }
    prevSession = session

    for (const car of cars) {
      const prev = prevCars.get(car.id)
      if (!prev) write({ type: 'change', scope: 'car', id: car.id, field: 'added', to: car })
      else {
        for (const key of CAR_WATCH) {
          if (prev[key] === car[key]) continue
          write({ type: 'change', scope: 'car', id: car.id, driver: car.driver, field: key, from: prev[key], to: car[key] })
          if (CAR_PRINT.includes(key)) console.log(`[car] ${carLabel(car)} ${key}: ${show(prev[key])} -> ${show(car[key])}`)
        }
      }
      prevCars.set(car.id, car)
    }

    if (Date.now() - lastSample >= SAMPLE_EVERY_MS) {
      lastSample = Date.now()
      write({ type: 'sample', session, cars })
    }
  }

  const pollRest = async (routes, alwaysWrite) => {
    for (const route of routes) {
      const value = await rest('GET', route)
      const text = JSON.stringify(value)
      if (!alwaysWrite && prevRest.get(route) === text) continue
      write({ type: alwaysWrite ? 'sample' : 'change', scope: 'rest', route, value })
      if (!alwaysWrite) console.log(`[rest] ${route}: ${text.length > 160 ? text.slice(0, 160) + '...' : text}`)
      prevRest.set(route, text)
    }
  }

  const pollOnce = async () => {
    for (const route of REST_ONCE) write({ type: 'once', scope: 'rest', route, value: await rest('GET', route, 10000) })
  }

  // Each loop waits for its own last run, so slow REST answers never pile up.
  const loop = (fn, ms) => {
    let stopped = false
    const run = async () => {
      if (stopped) return
      try {
        await fn()
      } catch (err) {
        console.error(`error: ${err.message}`)
      }
      setTimeout(run, ms)
    }
    run()
    return () => (stopped = true)
  }

  console.log(`recording to ${outPath}`)
  console.log('type a note + Enter for a marker, Ctrl+C to stop')
  const stops = [
    loop(pollShm, POLL_MS),
    loop(() => pollRest(REST_FAST, false), REST_FAST_MS),
    loop(() => pollRest(REST_SLOW, true), SAMPLE_EVERY_MS)
  ]
  await pollOnce()

  // Slow REST answers again after a session change (other cars, other event info).
  let onceSession = prevSession?.session
  stops.push(loop(async () => {
    if (prevSession && prevSession.session !== onceSession) {
      onceSession = prevSession.session
      await pollOnce()
    }
  }, 2000))

  const rl = readline.createInterface({ input: process.stdin })
  rl.on('line', (line) => {
    const note = line.trim()
    if (!note) return
    write({ type: 'marker', note })
    console.log(`marker saved: ${note}`)
  })

  const status = setInterval(() => {
    const s = prevSession
    if (s) console.log(`-- et ${s.currentET}s, startET ${s.startET}, session ${s.session}, phase ${s.gamePhase}, ${records} records`)
  }, 30000)

  process.on('SIGINT', () => {
    stops.forEach((stop) => stop())
    clearInterval(status)
    rl.close()
    out.end(() => {
      console.log(`\nsaved ${records} records to ${outPath}`)
      process.exit(0)
    })
  })
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
