import { EventEmitter } from 'events'
import { join } from 'path'
import { Worker } from 'worker_threads'
import type {
  CameraTarget,
  DriverLapCompletedEvent,
  FlagsData,
  RelativeData,
  SimulatorId,
  StandingsData,
  TelemetryData,
  TrackMapData,
  TrackShape
} from '../shared/types'
import type { CarAppearanceEntry, SimWorkerCommand, SimWorkerMessage } from './simWorkerMessages'
import type {
  BattlePair,
  DirectorCarStints,
  DirectorFrame,
  DirectorHistory,
  HistoryCarsRequest,
  SunCorrectionConfig,
  TeamCarRequest,
  LiveLapRequest,
  PitWindowRequest
} from '../shared/director'
import type { DirectorTrackingData, DirectorTrackingExport } from './sim/core/director'
import type { SimReplayCommand } from './sim/snapshot'

// The worker checks for 'stop' once per loop iteration, well below this.
const STOP_TIMEOUT_MS = 3000

interface SimServiceEvents {
  telemetry: (data: TelemetryData) => void
  standings: (data: StandingsData) => void
  relative: (data: RelativeData) => void
  trackmap: (data: TrackMapData) => void
  trackShape: (data: TrackShape | null) => void
  flags: (data: FlagsData) => void
  // display: frame of the broadcast graphics at the picture time, null = the same.
  directorFrame: (data: DirectorFrame, display: DirectorFrame | null) => void
  directorStints: (data: DirectorCarStints | null) => void
  directorHistory: (data: DirectorHistory) => void
  carAppearance: (data: CarAppearanceEntry[]) => void
  directorTrackingState: (sim: SimulatorId, state: DirectorTrackingExport) => void
  connected: () => void
  disconnected: () => void
  needsSetup: (value: boolean) => void
  lapCompleted: (events: DriverLapCompletedEvent[]) => void
  sessionHeartbeat: (sessionTimeRemainSec: number) => void
}

export declare interface SimService {
  on<K extends keyof SimServiceEvents>(event: K, listener: SimServiceEvents[K]): this
  emit<K extends keyof SimServiceEvents>(
    event: K,
    ...args: Parameters<SimServiceEvents[K]>
  ): boolean
}

// Runs the connection to the selected sim in a worker thread. See simWorker.ts for why.
export class SimService extends EventEmitter {
  private worker: Worker | null = null
  private connected = false
  private needsSetup = false
  // Re-sent to every new worker, so a sim switch keeps the current overlay settings.
  private relativeWindow: SimWorkerCommand | null = null
  private standingsWindow: SimWorkerCommand | null = null
  private directorEnabled: SimWorkerCommand = { type: 'set-director-enabled', enabled: false }
  private battles: SimWorkerCommand = { type: 'set-battles', pair: null, focusCarIdx: null, trendLaps: 3 }
  private pitWindow: SimWorkerCommand = {
    type: 'set-pit-window',
    request: { carIdx: null, manualLossBySimName: {}, extraSec: 0 }
  }
  private liveLap: SimWorkerCommand = { type: 'set-live-lap', request: { carIdx: null, reference: 'class', holdSec: 4 } }
  private stintsCar: SimWorkerCommand = { type: 'set-stints-car', carIdx: null }
  private historyCars: SimWorkerCommand = {
    type: 'set-history-cars',
    request: { carIdxs: null, favoriteCarIdx: null, battle: null, classId: null }
  }
  private teamCar: SimWorkerCommand = { type: 'set-team-car', request: { carIdx: null, rivalCarIdxs: [], manualDrivers: [] } }
  private sunCorrections: SimWorkerCommand = { type: 'set-sun-corrections', config: {} }
  private switching: Promise<void> = Promise.resolve()

  start(simulator: SimulatorId): void {
    if (this.worker) return // already started

    const worker = new Worker(join(__dirname, 'simWorker.js'), { workerData: { simulator } })
    this.worker = worker

    worker.on('message', (message: SimWorkerMessage) => {
      if (this.worker !== worker) return // late message from a stopped worker
      switch (message.type) {
        case 'connected':
          this.connected = true
          this.emit('connected')
          break
        case 'disconnected':
          this.connected = false
          this.emit('disconnected')
          break
        case 'needs-setup':
          this.needsSetup = message.value
          this.emit('needsSetup', message.value)
          break
        case 'telemetry':
          this.emit('telemetry', message.data)
          break
        case 'standings':
          this.emit('standings', message.data)
          break
        case 'relative':
          this.emit('relative', message.data)
          break
        case 'trackmap':
          this.emit('trackmap', message.data)
          break
        case 'flags':
          this.emit('flags', message.data)
          break
        case 'director-frame':
          this.emit('directorFrame', message.data, message.display)
          break
        case 'director-stints':
          this.emit('directorStints', message.data)
          break
        case 'director-history':
          this.emit('directorHistory', message.data)
          break
        case 'car-appearance':
          this.emit('carAppearance', message.data)
          break
        case 'director-tracking-state':
          this.emit('directorTrackingState', message.sim, message.state)
          break
        case 'track-shape':
          this.emit('trackShape', message.data)
          break
        case 'lap-completed':
          this.emit('lapCompleted', message.events)
          break
        case 'session-heartbeat':
          this.emit('sessionHeartbeat', message.sessionTimeRemainSec)
          break
      }
    })

    worker.on('error', (err) => {
      console.error('sim worker error:', err)
    })

    if (this.relativeWindow) worker.postMessage(this.relativeWindow)
    if (this.standingsWindow) worker.postMessage(this.standingsWindow)
    worker.postMessage(this.directorEnabled)
    worker.postMessage(this.battles)
    worker.postMessage(this.pitWindow)
    worker.postMessage(this.liveLap)
    worker.postMessage(this.stintsCar)
    worker.postMessage(this.historyCars)
    worker.postMessage(this.teamCar)
    worker.postMessage(this.sunCorrections)
  }

  // Asks the worker to end between two frames (see the 'stop' command) and waits for it.
  async stop(): Promise<void> {
    const worker = this.worker
    this.worker = null
    if (this.connected) {
      this.connected = false
      this.emit('disconnected')
    }
    if (this.needsSetup) {
      this.needsSetup = false
      this.emit('needsSetup', false)
    }
    if (!worker) return

    const exited = new Promise<void>((resolve) => worker.once('exit', () => resolve()))
    const stopCommand: SimWorkerCommand = { type: 'stop' }
    worker.postMessage(stopCommand)

    const timedOut = await Promise.race([
      exited.then(() => false),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(true), STOP_TIMEOUT_MS))
    ])
    if (timedOut) {
      console.error('sim worker did not stop in time, terminating it')
      await worker.terminate()
    }
  }

  switchSimulator(simulator: SimulatorId): Promise<void> {
    // Serialized, so fast switching never runs two workers at once.
    this.switching = this.switching.then(async () => {
      await this.stop()
      this.start(simulator)
    })
    return this.switching
  }

  // How many drivers ahead/behind the car in focus the Relative overlay
  setRelativeWindow(ahead: number, behind: number): void {
    this.relativeWindow = { type: 'set-relative-window', ahead, behind }
    this.worker?.postMessage(this.relativeWindow)
  }

  // How many drivers ahead/behind the car in focus are shown in the Standings
  // overlay in addition to the leading "topCount" drivers
  setStandingsWindow(ahead: number, behind: number, topCount: number): void {
    this.standingsWindow = { type: 'set-standings-window', ahead, behind, topCount }
    this.worker?.postMessage(this.standingsWindow)
  }

  setBattles(pair: BattlePair | null, focusCarIdx: number | null, trendLaps: number): void {
    this.battles = { type: 'set-battles', pair, focusCarIdx, trendLaps }
    this.worker?.postMessage(this.battles)
  }

  setPitWindow(request: PitWindowRequest): void {
    this.pitWindow = { type: 'set-pit-window', request }
    this.worker?.postMessage(this.pitWindow)
  }

  setLiveLap(request: LiveLapRequest): void {
    this.liveLap = { type: 'set-live-lap', request }
    this.worker?.postMessage(this.liveLap)
  }

  setStintsCar(carIdx: number | null): void {
    this.stintsCar = { type: 'set-stints-car', carIdx }
    this.worker?.postMessage(this.stintsCar)
  }

  setSunCorrections(config: SunCorrectionConfig): void {
    this.sunCorrections = { type: 'set-sun-corrections', config }
    this.worker?.postMessage(this.sunCorrections)
  }

  setTeamCar(request: TeamCarRequest): void {
    this.teamCar = { type: 'set-team-car', request }
    this.worker?.postMessage(this.teamCar)
  }

  setHistoryCars(request: HistoryCarsRequest): void {
    this.historyCars = { type: 'set-history-cars', request }
    this.worker?.postMessage(this.historyCars)
  }

  focusCameraTarget(target: CameraTarget): void {
    const command: SimWorkerCommand = { type: 'focus-camera-target', target }
    this.worker?.postMessage(command)
  }

  setSimUiHidden(hidden: boolean): void {
    const command: SimWorkerCommand = { type: 'set-sim-ui-hidden', hidden }
    this.worker?.postMessage(command)
  }

  replay(command: SimReplayCommand): void {
    const message: SimWorkerCommand = { type: 'replay', command }
    this.worker?.postMessage(message)
  }

  focusCamera(carIdx: number, groupId: number | null): void {
    const command: SimWorkerCommand = { type: 'focus-camera', carIdx, groupId }
    this.worker?.postMessage(command)
  }

  // Only for the running worker. A new worker after a sim switch is another session anyway.
  restoreDirectorTracking(data: DirectorTrackingData, cars: { carIdx: number; carNumber: string }[]): void {
    const command: SimWorkerCommand = { type: 'restore-director-tracking', data, cars }
    this.worker?.postMessage(command)
  }

  discardDirectorTracking(): void {
    const command: SimWorkerCommand = { type: 'discard-director-tracking' }
    this.worker?.postMessage(command)
  }

  setDirectorEnabled(enabled: boolean): void {
    this.directorEnabled = { type: 'set-director-enabled', enabled }
    this.worker?.postMessage(this.directorEnabled)
  }
}
