import type {
  DriverLapCompletedEvent,
  FlagsData,
  CameraTarget,
  SimulatorId,
  RelativeData,
  StandingsData,
  TelemetryData,
  TrackMapData,
  TrackShape
} from '../shared/types'
import type {
  BattlePair,
  DirectorCarStints,
  DirectorFrame,
  DirectorHistory,
  HistoryCarsRequest,
  LiveLapRequest,
  SunCorrectionConfig,
  TeamCarRequest,
  PitWindowRequest
} from '../shared/director'
import type { DirectorTrackingData, DirectorTrackingExport } from './sim/core/director'
import type { CarAppearance, SimReplayCommand } from './sim/snapshot'

export interface CarAppearanceEntry extends CarAppearance {
  carIdx: number
}

// Messages simWorker.ts (worker thread) sends to simService.ts
// (main thread) via postMessage.
export type SimWorkerMessage =
    | { type: 'connected' }
    | { type: 'disconnected' }
    | { type: 'needs-setup'; value: boolean }
    | { type: 'telemetry'; data: TelemetryData }
    | { type: 'standings'; data: StandingsData }
    | { type: 'relative'; data: RelativeData }
    | { type: 'trackmap'; data: TrackMapData }
    | { type: 'flags'; data: FlagsData }
    // Only when it changes.
    | { type: 'setup-visible'; value: boolean }
    // Only while the TV director mode runs, throttled (see simWorker.ts).
    // display: frame for the broadcast graphics at the picture time, null = same as data.
    | { type: 'director-frame'; data: DirectorFrame; display: DirectorFrame | null }
    // Stints of the car set with 'set-stints-car', only when they changed. null = no car.
    | { type: 'director-stints'; data: DirectorCarStints | null }
    // History of the chosen cars, when it changed, at most every 5 s.
    | { type: 'director-history'; data: DirectorHistory }
    | { type: 'car-appearance'; data: CarAppearanceEntry[] }
    // Tracker data to save: every 60 s, at a session change and when the director stops.
    | { type: 'director-tracking-state'; sim: SimulatorId; state: DirectorTrackingExport }
    // Only sent when the track layout changes.
    | { type: 'track-shape'; data: TrackShape | null }
    // One or more drivers completed a lap since the last tick (see
    // checkLapCompletions() in sim/core/tracking.ts). Only sent when something
    // actually happened, not every tick.
    | { type: 'lap-completed'; events: DriverLapCompletedEvent[] }
    // Periodic (throttled) heartbeat with the remaining session time. Lets
    // driverStatsStore.ts keep pushing forward the driver-history expiry
    // date (see DriverStatsStore.updateSessionExpiry()).
    | { type: 'session-heartbeat'; sessionTimeRemainSec: number }

// Commands in the other direction: simService.ts (main thread) to
// simWorker.ts (worker thread), e.g. when overlay settings change in Control Center.
export type SimWorkerCommand =
    | { type: 'set-relative-window'; ahead: number; behind: number }
    | { type: 'set-standings-window'; ahead: number; behind: number; topCount: number }
    | { type: 'set-director-enabled'; enabled: boolean }
    | { type: 'focus-camera'; carIdx: number; groupId: number | null }
    | { type: 'focus-camera-target'; target: CameraTarget; groupId: number | null }
    | { type: 'set-sim-ui-hidden'; hidden: boolean }
    | { type: 'replay'; command: SimReplayCommand }
    | { type: 'set-battles'; pair: BattlePair | null; focusCarIdx: number | null; trendLaps: number }
    | { type: 'set-pit-window'; request: PitWindowRequest }
    | { type: 'set-live-lap'; request: LiveLapRequest }
    | { type: 'set-stints-car'; carIdx: number | null }
    | { type: 'set-history-cars'; request: HistoryCarsRequest }
    | { type: 'set-team-car'; request: TeamCarRequest }
    | { type: 'set-sun-corrections'; config: SunCorrectionConfig }
    // Saved tracker data of the current session. cars = car numbers at the time of saving.
    | { type: 'restore-director-tracking'; data: DirectorTrackingData; cars: { carIdx: number; carNumber: string }[] }
    | { type: 'discard-director-tracking' }
    // Ends the worker between two frames. Worker.terminate() during a blocking native
    // SDK call crashes the whole process (napi_throw into a dying environment).
    | { type: 'stop' }
