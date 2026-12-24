// A restart in LMU keeps the session number and only sets the session time back to 0.
const RESTART_TIME_DROP_SEC = 1

// Tells when a new session starts: other key, or the time runs backwards (restart).
// In a replay the time jumps, so there only the key counts.
export class SessionWatch {
  private key: string | null = null
  private timeSec = 0

  get currentKey(): string | null {
    return this.key
  }

  get lastTimeSec(): number {
    return this.timeSec
  }

  changed(key: string, timeSec: number, isReplay: boolean): boolean {
    const isNew = key !== this.key || (!isReplay && timeSec < this.timeSec - RESTART_TIME_DROP_SEC)
    this.key = key
    this.timeSec = timeSec
    return isNew
  }

  reset(): void {
    this.key = null
    this.timeSec = 0
  }
}

interface EventPosition {
  eventKey: string
  sessionNum: number
  timeSec: number
}

// Tells when another event starts: other key, back to an earlier session, or a restart.
export class EventWatch {
  private last: EventPosition | null = null

  // The first event is no change.
  changed({ eventKey, sessionNum, timeSec }: EventPosition): boolean {
    const last = this.last
    this.last = { eventKey, sessionNum, timeSec }
    if (!last) return false
    if (eventKey !== last.eventKey || sessionNum < last.sessionNum) return true
    return sessionNum === last.sessionNum && timeSec < last.timeSec - RESTART_TIME_DROP_SEC
  }

  reset(): void {
    this.last = null
  }
}
