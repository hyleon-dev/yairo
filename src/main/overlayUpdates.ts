import { IPC, type OverlayId, type UpdateMode } from '../shared/types'

// The one live channel each overlay shows. performanceHz: rate in performance mode, null = every change at once.
const OVERLAY_UPDATES: Record<OverlayId, { channel: string; performanceHz: number | null }> = {
  telemetry: { channel: IPC.TELEMETRY_UPDATE, performanceHz: 30 },
  'lap-timer': { channel: IPC.TELEMETRY_UPDATE, performanceHz: 30 },
  'delta-bar': { channel: IPC.TELEMETRY_UPDATE, performanceHz: 30 },
  relative: { channel: IPC.RELATIVE_UPDATE, performanceHz: 15 },
  trackmap: { channel: IPC.TRACKMAP_UPDATE, performanceHz: 15 },
  standings: { channel: IPC.STANDINGS_UPDATE, performanceHz: 4 },
  fuel: { channel: IPC.TELEMETRY_UPDATE, performanceHz: 4 },
  incidents: { channel: IPC.TELEMETRY_UPDATE, performanceHz: 4 },
  tires: { channel: IPC.TELEMETRY_UPDATE, performanceHz: 4 },
  damage: { channel: IPC.TELEMETRY_UPDATE, performanceHz: 4 },
  flags: { channel: IPC.FLAGS_UPDATE, performanceHz: null }
}

export const OVERLAY_IDS = Object.keys(OVERLAY_UPDATES) as OverlayId[]
const LIVE_CHANNELS = new Set(Object.values(OVERLAY_UPDATES).map(({ channel }) => channel))

// The ticks of the sim jitter. Without this, 30 Hz would drop to every second tick of LMU.
const TICK_TOLERANCE_MS = 5

export function isOverlayId(id: string | null): id is OverlayId {
  return OVERLAY_IDS.includes(id as OverlayId)
}

// One payload of a sim tick. The JSON is only built if an overlay needs it, and only once.
export class LiveUpdate {
  private text: string | null = null

  constructor(
    readonly channel: string,
    readonly payload: unknown,
    readonly mode: UpdateMode,
    readonly atMs: number
  ) {}

  get json(): string {
    return (this.text ??= JSON.stringify(this.payload))
  }
}

// Decides for one overlay window or one OBS page which live data it gets, and when.
export class OverlayReceiver {
  private sent: string | null = null
  private sentAtMs = -Infinity

  constructor(private readonly id: OverlayId) {}

  // False only for live data of other overlays.
  shows(channel: string): boolean {
    return !LIVE_CHANNELS.has(channel) || OVERLAY_UPDATES[this.id].channel === channel
  }

  // True = send it now.
  accept(update: LiveUpdate): boolean {
    if (!this.shows(update.channel)) return false
    const { performanceHz } = OVERLAY_UPDATES[this.id]
    const intervalMs =
      update.mode === 'performance' && performanceHz !== null ? 1000 / performanceHz - TICK_TOLERANCE_MS : 0
    if (update.atMs - this.sentAtMs < intervalMs || update.json === this.sent) return false
    this.sent = update.json
    this.sentAtMs = update.atMs
    return true
  }

  // The overlay has no data any more (page loaded again, sim disconnected), so the next payload must reach it.
  reset(): void {
    this.sent = null
    this.sentAtMs = -Infinity
  }
}
