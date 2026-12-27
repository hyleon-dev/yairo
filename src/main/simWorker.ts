import { parentPort, workerData } from 'worker_threads'
import type { SimulatorId, TrackShape } from '../shared/types'
import type { SimSnapshot, SimSource } from './sim/snapshot'
import { buildFrameMessages, type DisplayWindows } from './sim/core/frame'
import { anonymizeSnapshot } from './sim/core/driverNames'
import {
  buildDirectorFrame,
  buildDisplayFrame,
  discardDirectorTracking,
  exportDirectorTracking,
  importDirectorTracking,
  setBattles,
  setPitWindow,
  setLiveLap,
  setStintsCar,
  setHistoryCars,
  setSunCorrections,
  setTeamCar,
  takeHistoryUpdate,
  takeStintsUpdate,
  updateDirectorTracking,
  type DirectorTrackingExport
} from './sim/core/director'
import { IracingSource } from './sim/iracing/iracingSource'
import { FakeLmuSource } from './sim/lmu/lmuFake'
import { LmuSource } from './sim/lmu/lmuSource'
import type { CarAppearanceEntry, SimWorkerCommand, SimWorkerMessage } from './simWorkerMessages'

// Runs as its own worker thread (see simService.ts). Waiting for sim data is a
// blocking native call that's effectively busy almost constantly while
// the sim runs. In the Electron main process that would visibly
// stall the window.

const POLL_INTERVAL_MS = 1000 / 30 // 30 Hz
const RECONNECT_INTERVAL_MS = 2000
// The sim pauses its ticks while it loads a session. That is not a disconnect.
const DISCONNECT_GRACE_MS = 2000
// Time for the first data after the start, so a restart does not uncover an open setup.
const SETUP_UNKNOWN_MS = 5000
const SESSION_HEARTBEAT_INTERVAL_MS = 10_000 // enough to keep the driver-history expiry date fresh
// Director data covers the whole field, 10 Hz is enough for the graphics.
const DIRECTOR_FRAME_INTERVAL_MS = 100
const DIRECTOR_SAVE_INTERVAL_MS = 60_000

let stopRequested = false
// Director payloads and events are only built while the TV director mode runs.
let directorEnabled = false
let lastAppearance = ''
// Camera commands are ignored while the user drives, for every way in (UI, HTTP API).
let isDriving = false
// No saving in a replay or replay file, the data there is not the live state.
let isReplay = false
// Set after the first tracked tick since the director started. Before that the data is from an older run.
let trackedSinceEnable = false

// number of drivers to display around the driver in focus and for class leaders
const windows: DisplayWindows = {
  relative: { ahead: 3, behind: 3 },
  standings: { ahead: 3, behind: 3, topCount: 3 }
}

parentPort?.on('message', (command: SimWorkerCommand) => {
  switch (command.type) {
    case 'set-relative-window':
      windows.relative = { ahead: command.ahead, behind: command.behind }
      break
    case 'set-standings-window':
      windows.standings = { ahead: command.ahead, behind: command.behind, topCount: command.topCount }
      break
    case 'set-director-enabled':
      if (directorEnabled && !command.enabled) postTrackingState(exportDirectorTracking())
      directorEnabled = command.enabled
      lastAppearance = ''
      trackedSinceEnable = false
      log(`director ${directorEnabled ? 'enabled' : 'disabled'}`)
      break
    case 'restore-director-tracking':
      importDirectorTracking(command.data, command.cars)
      break
    case 'discard-director-tracking':
      discardDirectorTracking()
      break
    case 'set-battles':
      setBattles(command.pair, command.focusCarIdx, command.trendLaps)
      break
    case 'set-pit-window':
      setPitWindow(command.request)
      break
    case 'set-live-lap':
      setLiveLap(command.request)
      break
    case 'set-stints-car':
      setStintsCar(command.carIdx)
      break
    case 'set-sun-corrections':
      setSunCorrections(command.config)
      break
    case 'set-team-car':
      setTeamCar(command.request)
      break
    case 'set-history-cars':
      setHistoryCars(command.request)
      break
    case 'focus-camera':
      if (!isDriving) source.focusCamera?.(command.carIdx, command.groupId)
      break
    case 'focus-camera-target':
      if (!isDriving) source.focusCameraTarget?.(command.target, command.groupId)
      break
    case 'set-sim-ui-hidden':
      if (!isDriving) source.setSimUiHidden?.(command.hidden)
      break
    case 'replay':
      if (!isDriving) source.replay?.(command.command)
      break
    case 'stop':
      stopRequested = true
      break
  }
})

function post(message: SimWorkerMessage): void {
  parentPort?.postMessage(message)
}

function postTrackingState(state: DirectorTrackingExport | null): void {
  if (state && trackedSinceEnable && !isReplay) post({ type: 'director-tracking-state', sim: source.name, state })
}

function createSource(simulator: SimulatorId): SimSource {
  switch (simulator) {
    case 'iracing':
      return new IracingSource()
    case 'lmu':
      return process.env.IRSDK_MOCK === '1' ? new FakeLmuSource() : new LmuSource()
  }
}

const source = createSource((workerData as { simulator?: SimulatorId } | undefined)?.simulator ?? 'iracing')
const log = (text: string): void => console.log(`[${source.name}] ${text}`)

let wasConnected = false
let lastFrameAt = 0
const startedAt = Date.now()
let lastAttachAttempt = startedAt
let loggedFirstAttempt = false
let lastSessionHeartbeatAt = 0
let lastNeedsSetup = false
let lastSetupVisible: boolean | null = null // null = not known yet
let lastTrackShape: TrackShape | null | undefined
let lastDirectorFrameAt = 0
let lastTrackingSaveAt = 0

function loop(): void {
  // Nothing left to schedule after this, so the worker thread ends on its own.
  if (stopRequested) {
    source.close()
    parentPort?.close()
    return
  }

  const hasData = source.waitForFrame(POLL_INTERVAL_MS)

  if (hasData) {
    lastFrameAt = Date.now()
    if (!wasConnected) {
      wasConnected = true
      log('connected, receiving telemetry')
      post({ type: 'connected' })
    }
    publishFrame()
  } else {
    if (wasConnected && Date.now() - lastFrameAt > DISCONNECT_GRACE_MS) {
      wasConnected = false
      log('connection lost')
      post({ type: 'disconnected' })
      lastTrackShape = undefined
      lastSetupVisible = false
    }

    const now = Date.now()
    if (lastSetupVisible === null && now - startedAt > SETUP_UNKNOWN_MS) postSetupVisible(false)
    if (now - lastAttachAttempt > RECONNECT_INTERVAL_MS) {
      lastAttachAttempt = now
      if (!loggedFirstAttempt) {
        loggedFirstAttempt = true
        log('no data yet, retrying attach...')
      }
      source.attach()
    }
  }

  const needsSetup = !wasConnected && (source.needsSetup ?? false)
  if (needsSetup !== lastNeedsSetup) {
    lastNeedsSetup = needsSetup
    post({ type: 'needs-setup', value: needsSetup })
  }

  setImmediate(loop)
}

// Sent only when it changes (new driver, driver change, new session).
function postAppearance(snap: SimSnapshot): void {
  const entries: CarAppearanceEntry[] = snap.cars.flatMap((car) =>
    car.isLive && car.appearance ? [{ carIdx: car.carIdx, ...car.appearance }] : []
  )
  const key = JSON.stringify(entries)
  if (key === lastAppearance) return
  lastAppearance = key
  post({ type: 'car-appearance', data: entries })
}

function postSetupVisible(value: boolean): void {
  if (value === lastSetupVisible) return
  lastSetupVisible = value
  post({ type: 'setup-visible', value })
}

function publishFrame(): void {
  const raw = source.read()
  if (!raw) return
  const snap = anonymizeSnapshot(raw)
  isDriving = snap.isDriving

  postSetupVisible(snap.isSetupVisible)

  for (const message of buildFrameMessages(snap, windows)) post(message)

  if (directorEnabled) {
    isReplay = snap.isReplay === true || snap.isReplayFile === true
    const now = Date.now()
    const endedSession = updateDirectorTracking(snap)
    postTrackingState(endedSession)
    // Saving at once would overwrite the file of this session before the main process can restore it.
    if (endedSession || !trackedSinceEnable) lastTrackingSaveAt = now
    trackedSinceEnable = true
    if (now - lastTrackingSaveAt >= DIRECTOR_SAVE_INTERVAL_MS) {
      lastTrackingSaveAt = now
      postTrackingState(exportDirectorTracking())
    }
    if (now - lastDirectorFrameAt >= DIRECTOR_FRAME_INTERVAL_MS) {
      lastDirectorFrameAt = now
      const frame = buildDirectorFrame(snap)
      const display = buildDisplayFrame(frame, snap)
      post({ type: 'director-frame', data: frame, display: display === frame ? null : display })
      const stints = takeStintsUpdate()
      if (stints !== undefined) post({ type: 'director-stints', data: stints })
      const history = takeHistoryUpdate(now)
      if (history !== undefined) post({ type: 'director-history', data: history })
      postAppearance(snap)
    }
  }

  if (snap.trackShape !== undefined && snap.trackShape !== lastTrackShape) {
    lastTrackShape = snap.trackShape
    post({ type: 'track-shape', data: snap.trackShape })
  }

  // Sends the remaining session time to the main process (not every tick).
  // This lets driverStatsStore.ts keep pushing back the driver-history expiry
  // date, as long as telemetry keeps coming in.
  const now = Date.now()
  if (now - lastSessionHeartbeatAt >= SESSION_HEARTBEAT_INTERVAL_MS) {
    lastSessionHeartbeatAt = now
    post({ type: 'session-heartbeat', sessionTimeRemainSec: snap.session.timeRemainSec ?? 0 })
  }
}

loop()
