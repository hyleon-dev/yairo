const RESTART_DELAY_MS = 1000
const WINDOW_MS = 60_000
const MAX_RESTARTS = 3

// Delays the restart of a crashed worker, at most 3 restarts per minute.
export class RestartLimit {
  private restarts: number[] = []

  // Time to wait before the next restart. Counts it as done after that time.
  nextDelayMs(nowMs: number): number {
    this.restarts = this.restarts.filter((at) => nowMs - at < WINDOW_MS)
    const oldest = this.restarts.length >= MAX_RESTARTS ? this.restarts[this.restarts.length - MAX_RESTARTS] : null
    const at = Math.max(nowMs + RESTART_DELAY_MS, oldest === null ? 0 : oldest + WINDOW_MS)
    this.restarts.push(at)
    return at - nowMs
  }
}
