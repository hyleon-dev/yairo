import type { DirectorCamera } from '../../shared/director'
import type { SimReplayCommand } from '../sim/snapshot'

// Speed and camera wait for the seek. A speed command right after the seek cancels it (live check).
export const REPLAY_SETTLE_MS = 500

export interface ReplayTarget {
  eventId: number
  sessionNum: number
  timeSec: number
  // null = keep the camera car of the sim.
  carIdx: number | null
}

export interface ReplayOptions {
  preRollSec: number
  durationSec: number
  slowMotion: boolean
}

export interface ReplayStatus {
  eventId: number
  carIdx: number | null
  endsAtMs: number
  queue: number[]
}

export interface ReplayHost {
  send(command: SimReplayCommand): void
  focusCamera(carIdx: number, groupId: number | null): void
  // null = back to live.
  changed(status: ReplayStatus | null): void
}

// Plays one or more events as replay in the sim, then goes back to live.
export class ReplayController {
  private queue: ReplayTarget[] = []
  private current: ReplayTarget | null = null
  private options: ReplayOptions | null = null
  private endsAtMs = 0
  private timer: ReturnType<typeof setTimeout> | undefined
  private settleTimer: ReturnType<typeof setTimeout> | undefined
  private liveCamera: { carIdx: number; groupId: number } | null = null
  // The sim reported the replay after the last seek. Before that, "live" is the old state.
  private seenReplay = false

  constructor(
    private host: ReplayHost,
    private now: () => number = Date.now
  ) {}

  get active(): boolean {
    return this.current !== null
  }

  // camera = camera before the replay. A new call while a replay plays replaces the queue.
  play(targets: ReplayTarget[], options: ReplayOptions, camera: DirectorCamera | null): void {
    if (targets.length === 0) return
    if (!this.active) this.liveCamera = camera && camera.carIdx >= 0 ? { carIdx: camera.carIdx, groupId: camera.groupId } : null
    this.options = options
    this.queue = [...targets]
    this.playNext()
  }

  // Back to live, also from the sim's own replay controls.
  stop(): void {
    if (!this.active) return
    this.finish(true)
  }

  // The user went back to live in the sim. Nothing to send then.
  handleFrame(isReplay: boolean): void {
    if (!this.active) return
    if (isReplay) this.seenReplay = true
    else if (this.seenReplay) this.finish(false)
  }

  private playNext(): void {
    const target = this.queue.shift()
    const options = this.options
    if (!target || !options) {
      this.finish(true)
      return
    }
    this.clearTimers()
    this.current = target
    this.seenReplay = false
    this.host.send({ action: 'seek', sessionNum: target.sessionNum, timeSec: Math.max(0, target.timeSec - options.preRollSec) })
    this.settleTimer = setTimeout(() => {
      this.host.send({ action: 'speed', speed: 1, slowMotion: options.slowMotion })
      if (target.carIdx !== null) this.host.focusCamera(target.carIdx, null)
    }, REPLAY_SETTLE_MS)
    const durationMs = options.durationSec * 1000 * (options.slowMotion ? 2 : 1)
    this.endsAtMs = this.now() + durationMs
    this.timer = setTimeout(() => this.playNext(), durationMs)
    this.publish()
  }

  private finish(goLive: boolean): void {
    this.clearTimers()
    this.current = null
    this.queue = []
    if (goLive) {
      this.host.send({ action: 'live' })
      // The sim keeps the camera on the replay car (live check), so the old one comes back.
      const camera = this.liveCamera
      if (camera) this.settleTimer = setTimeout(() => this.host.focusCamera(camera.carIdx, camera.groupId), REPLAY_SETTLE_MS)
    }
    this.liveCamera = null
    this.publish()
  }

  private clearTimers(): void {
    clearTimeout(this.timer)
    clearTimeout(this.settleTimer)
    this.timer = undefined
    this.settleTimer = undefined
  }

  private publish(): void {
    const current = this.current
    this.host.changed(
      current
        ? { eventId: current.eventId, carIdx: current.carIdx, endsAtMs: this.endsAtMs, queue: this.queue.map((t) => t.eventId) }
        : null
    )
  }
}
