import { EventEmitter } from 'events'
import { join } from 'path'
import { Worker } from 'worker_threads'
import type {
  CameraTarget,
  FlagsData,
  RelativeData,
  SimulatorId,
  StandingsData,
  TelemetryData,
  TrackMapData,
  TrackShape
} from '../shared/types'
import type { CarAppearanceEntry, SimWorkerCommand, SimWorkerData, SimWorkerMessage } from './simWorkerMessages'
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
import { RestartLimit } from './restartLimit'

// The worker checks for 'stop' once per loop iteration, well below this.
const STOP_TIMEOUT_MS = 3000

interface SimServiceEvents {
  telemetry: (data: TelemetryData) => void
  standings: (data: StandingsData) => void
  relative: (data: RelativeData) => void
  trackmap: (data: TrackMapData) => void
  trackShape: (data: TrackShape | null) => void
  flags: (data: FlagsData) => void
  setupVisible: (value: boolean) => void
  // display: frame of the broadcast graphics at the picture time, null = the same.
  directorFrame: (data: DirectorFrame, display: DirectorFrame | null) => void
  directorStints: (data: DirectorCarStints | null) => void
  directorHistory: (data: DirectorHistory) => void
  carAppearance: (data: CarAppearanceEntry[]) => void
  directorTrackingState: (sim: SimulatorId, state: DirectorTrackingExport) => void
  connected: () => void
  // crashed: the sim worker died and starts again on its own.
  disconnected: (crashed: boolean) => void
  crashed: () => void
  needsSetup: (value: boolean) => void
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
  // Latest command per type. Re-sent to every new worker, so a sim switch keeps the current settings.
  private readonly kept = new Map<SimWorkerCommand['type'], SimWorkerCommand>(
    (
      [
        { type: 'set-director-enabled', enabled: false },
        { type: 'set-battles', pair: null, focusCarIdx: null, trendLaps: 3 },
        { type: 'set-pit-window', request: { carIdx: null, manualLossBySimName: {}, extraSec: 0 } },
        { type: 'set-live-lap', request: { carIdx: null, reference: 'class', holdSec: 4 } },
        { type: 'set-stints-car', carIdx: null },
        { type: 'set-history-cars', request: { carIdxs: null, favoriteCarIdx: null, battle: null, classId: null } },
        { type: 'set-team-car', request: { carIdx: null, rivalCarIdxs: [], manualDrivers: [] } },
        { type: 'set-sun-corrections', config: {} }
      ] satisfies SimWorkerCommand[]
    ).map((command) => [command.type, command])
  )
  private switching: Promise<void> = Promise.resolve()
  private readonly restartLimit = new RestartLimit()
  private restartTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private sessionsDir: string) {
    super()
  }

  start(simulator: SimulatorId): void {
    if (this.worker) return // already started

    const workerData: SimWorkerData = { simulator, sessionsDir: this.sessionsDir }
    const worker = new Worker(join(__dirname, 'simWorker.js'), { workerData })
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
          this.emit('disconnected', false)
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
        case 'setup-visible':
          this.emit('setupVisible', message.value)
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
      }
    })

    worker.on('error', (err) => {
      console.error('sim worker error:', err)
    })
    worker.on('exit', () => {
      if (this.worker === worker) this.handleCrash(simulator)
    })

    for (const command of this.kept.values()) worker.postMessage(command)
  }

  // Asks the worker to end between two frames (see the 'stop' command) and waits for it.
  async stop(): Promise<void> {
    const worker = this.worker
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = null
    this.clearState(false)
    if (!worker) return

    const exited = new Promise<void>((resolve) => worker.once('exit', () => resolve()))
    worker.postMessage({ type: 'stop' } satisfies SimWorkerCommand)

    const timedOut = await Promise.race([
      exited.then(() => false),
      new Promise<boolean>((resolve) => setTimeout(() => resolve(true), STOP_TIMEOUT_MS))
    ])
    if (timedOut) {
      console.error('sim worker did not stop in time, terminating it')
      await worker.terminate()
    }
  }

  private handleCrash(simulator: SimulatorId): void {
    this.clearState(true)
    this.emit('crashed')
    const delayMs = this.restartLimit.nextDelayMs(Date.now())
    console.error(`sim worker crashed, starting it again in ${Math.round(delayMs / 1000)} s`)
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null
      this.start(simulator)
    }, delayMs)
  }

  private clearState(crashed: boolean): void {
    this.worker = null
    if (this.connected) {
      this.connected = false
      this.emit('disconnected', crashed)
    }
    if (this.needsSetup) {
      this.needsSetup = false
      this.emit('needsSetup', false)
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
    this.keep({ type: 'set-relative-window', ahead, behind })
  }

  // How many drivers ahead/behind the car in focus are shown in the Standings
  // overlay in addition to the leading "topCount" drivers
  setStandingsWindow(ahead: number, behind: number, topCount: number): void {
    this.keep({ type: 'set-standings-window', ahead, behind, topCount })
  }

  setBattles(pair: BattlePair | null, focusCarIdx: number | null, trendLaps: number): void {
    this.keep({ type: 'set-battles', pair, focusCarIdx, trendLaps })
  }

  setPitWindow(request: PitWindowRequest): void {
    this.keep({ type: 'set-pit-window', request })
  }

  setLiveLap(request: LiveLapRequest): void {
    this.keep({ type: 'set-live-lap', request })
  }

  setStintsCar(carIdx: number | null): void {
    this.keep({ type: 'set-stints-car', carIdx })
  }

  setSunCorrections(config: SunCorrectionConfig): void {
    this.keep({ type: 'set-sun-corrections', config })
  }

  setTeamCar(request: TeamCarRequest): void {
    this.keep({ type: 'set-team-car', request })
  }

  setHistoryCars(request: HistoryCarsRequest): void {
    this.keep({ type: 'set-history-cars', request })
  }

  setDirectorEnabled(enabled: boolean): void {
    this.keep({ type: 'set-director-enabled', enabled })
  }

  focusCameraTarget(target: CameraTarget, groupId: number | null): void {
    this.send({ type: 'focus-camera-target', target, groupId })
  }

  setSimUiHidden(hidden: boolean): void {
    this.send({ type: 'set-sim-ui-hidden', hidden })
  }

  replay(command: SimReplayCommand): void {
    this.send({ type: 'replay', command })
  }

  focusCamera(carIdx: number, groupId: number | null): void {
    this.send({ type: 'focus-camera', carIdx, groupId })
  }

  // Only for the running worker. A new worker after a sim switch is another session anyway.
  restoreDirectorTracking(data: DirectorTrackingData, cars: { carIdx: number; carNumber: string }[]): void {
    this.send({ type: 'restore-director-tracking', data, cars })
  }

  discardDirectorTracking(): void {
    this.send({ type: 'discard-director-tracking' })
  }

  private keep(command: SimWorkerCommand): void {
    this.kept.set(command.type, command)
    this.send(command)
  }

  private send(command: SimWorkerCommand): void {
    this.worker?.postMessage(command)
  }
}
