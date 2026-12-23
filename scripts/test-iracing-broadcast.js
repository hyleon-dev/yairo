// One-off local tool. Not part of the running app.
// Sends the broadcast commands planned for the TV director one by one and asks after each
// step whether it worked (dev-docs/tv-director-features/live-checks-iracing.md, section 2).
// Before and after each step it reads the replay and camera values from the SDK.
// Results go to the console and to iracing-recordings/broadcast-test-<time>.json.
// Never sends ReplaySetState (mode 0 erases the replay), sendBroadcast() blocks it too.
// Usage: npm run test:iracing-broadcast (iRacing running, watching a session, not driving)
const fs = require('node:fs')
const path = require('node:path')
const readline = require('node:readline/promises')
const { IrsdkClient } = require('../src/main/sim/iracing/irsdkClient')
const { BROADCAST_MSG: M, sendBroadcast } = require('../src/main/sim/iracing/irsdkBroadcast')
const { consoleInput } = require('./console-input.js')

const SETTLE_MS = 1500
const UI_HIDDEN = 0x08
const SEARCH = { toEnd: 1, prevIncident: 8, nextIncident: 9 }
const WATCH = ['IsReplayPlaying', 'ReplayFrameNum', 'ReplayFrameNumEnd', 'ReplaySessionTime', 'ReplaySessionNum',
  'ReplayPlaySpeed', 'ReplayPlaySlowMotion', 'SessionNum', 'SessionTime', 'CamCarIdx', 'CamGroupNumber',
  'CamCameraNumber', 'CamCameraState']

const outDir = path.join(__dirname, '..', 'iracing-recordings')
const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const outPath = path.join(outDir, `broadcast-test-${stamp}.json`)

const sdk = new IrsdkClient()
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

// A few frames, so the values are fresh.
function read() {
  for (let i = 0; i < 5; i++) sdk.waitForData(50)
  const tel = sdk.getTelemetry()
  return Object.fromEntries(WATCH.map((name) => [name, tel[name]?.value?.[0] ?? null]))
}

async function connect() {
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline) {
    if (sdk.startSDK() && sdk.waitForData(100) && sdk.getDriverInfo()) return true
    await sleep(500)
  }
  return false
}

const backToLive = () => sendBroadcast(M.replaySearch, SEARCH.toEnd) && sendBroadcast(M.replaySetPlaySpeed, 1, 0, 0)

// "group" is read when the step runs, so the camera group stays as the user set it.
const steps = [
  { name: 'CamSwitchPos -3 (FocusAtIncident)', send: (v) => sendBroadcast(M.camSwitchPos, -3, v.CamGroupNumber, 0) },
  { name: 'CamSwitchPos -2 (FocusAtLeader)', send: (v) => sendBroadcast(M.camSwitchPos, -2, v.CamGroupNumber, 0) },
  { name: 'CamSwitchPos -1 (FocusAtExiting)', send: (v) => sendBroadcast(M.camSwitchPos, -1, v.CamGroupNumber, 0) },
  {
    name: 'ReplaySearchSessionTime: now - 30 s',
    send: (v) => sendBroadcast(M.replaySearchSessionTime, v.SessionNum, Math.max(0, Math.round((v.SessionTime - 30) * 1000)))
  },
  { name: 'ReplaySetPlaySpeed 1, slowMotion 1', send: () => sendBroadcast(M.replaySetPlaySpeed, 1, 1, 0), askSpeed: true },
  { name: 'ReplaySetPlaySpeed 2, slowMotion 1', send: () => sendBroadcast(M.replaySetPlaySpeed, 2, 1, 0), askSpeed: true },
  { name: 'ReplaySetPlaySpeed 4, slowMotion 1', send: () => sendBroadcast(M.replaySetPlaySpeed, 4, 1, 0), askSpeed: true },
  { name: 'Back to live: ReplaySearch ToEnd + ReplaySetPlaySpeed 1, 0', send: backToLive },
  { name: 'ReplaySearch PrevIncident', send: () => sendBroadcast(M.replaySearch, SEARCH.prevIncident) },
  { name: 'ReplaySearch NextIncident', send: () => sendBroadcast(M.replaySearch, SEARCH.nextIncident) },
  { name: 'Back to live again', send: backToLive },
  {
    name: 'CamSetState with UIHidden bit',
    send: (v) => sendBroadcast(M.camSetState, (v.CamCameraState ?? 0) | UI_HIDDEN)
  },
  {
    name: 'CamSetState: restore the state from the start of this test',
    send: (_v, startState) => sendBroadcast(M.camSetState, startState)
  }
]

async function main() {
  const rl = readline.createInterface({ input: consoleInput(), output: process.stdout })
  console.log('waiting for iRacing...')
  if (!(await connect())) {
    console.error('no iRacing session found')
    process.exit(1)
  }
  if (sdk.getTelemetry().IsOnTrack?.value?.[0]) {
    console.error('you are driving. Camera and replay commands are only for watching. Get out of the car first.')
    process.exit(1)
  }

  const startState = read().CamCameraState ?? 0
  console.log('Each step: Enter = send, "s" = skip, "q" = quit.')
  console.log('After sending: answer y/n and an optional note, e.g. "n camera did not move".\n')
  const results = []
  for (const step of steps) {
    const go = (await rl.question(`> ${step.name}? `)).trim().toLowerCase()
    if (go === 'q') break
    if (go === 's') {
      results.push({ step: step.name, skipped: true })
      continue
    }
    const before = read()
    let sent
    try {
      sent = step.send(before, startState)
    } catch (err) {
      sent = `error: ${err.message}`
    }
    await sleep(SETTLE_MS)
    const after = read()
    const changed = Object.keys(after).filter((k) => k !== 'SessionTime' && after[k] !== before[k])
    console.log(`  sent: ${sent}, changed: ${changed.map((k) => `${k} ${before[k]} -> ${after[k]}`).join(', ') || 'nothing'}`)
    const answer = (await rl.question('  worked? (y/n + note) ')).trim()
    const result = { step: step.name, sent, worked: answer.startsWith('y'), note: answer.replace(/^[yn]\s*/i, ''), before, after }
    if (step.askSpeed) result.speedSeen = (await rl.question('  speed you saw (e.g. 1/2, 1/4)? ')).trim()
    results.push(result)
  }
  rl.close()

  fs.mkdirSync(outDir, { recursive: true })
  fs.writeFileSync(outPath, JSON.stringify({ date: new Date().toISOString(), results }, null, 2), 'utf-8')
  console.log('\nresults:')
  for (const r of results) console.log(`  ${r.skipped ? 'skip' : r.worked ? 'ok  ' : 'FAIL'} ${r.step}${r.note ? ` (${r.note})` : ''}`)
  console.log(`saved to ${outPath}`)
  sdk.stopSDK()
}

main().catch((err) => {
  console.error(err.message)
  process.exit(1)
})
