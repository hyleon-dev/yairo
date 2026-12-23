// iRacing sets the total and the time left to 604800 (7 days) when there is no time limit.
const NO_TIME_LIMIT_SEC = 604800

export function timeLimitSec(value: number | undefined): number | null {
  return value === undefined || !Number.isFinite(value) || value <= 0 || value >= NO_TIME_LIMIT_SEC ? null : value
}

// "27.450203 m" or a number. null if not a number.
export function parseDegrees(value: unknown): number | null {
  const number = typeof value === 'number' ? value : Number.parseFloat(String(value ?? ''))
  return Number.isFinite(number) ? number : null
}

// "YYYY-MM-DD" from an ISO text or a Date.
export function parseEventDate(value: unknown): string | undefined {
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? undefined : value.toISOString().slice(0, 10)
  const match = typeof value === 'string' ? /^\d{4}-\d{2}-\d{2}/.exec(value) : null
  return match?.[0]
}

// Race time since green. The clock of the sim (total minus time left) first: in iRacing it starts at green,
// later than the session. Else the time since the green flag the director saw.
export function raceElapsed(
  totalSec: number | null,
  remainSec: number | null,
  sinceGreenSec: number | null
): number | null {
  if (totalSec !== null && remainSec !== null && remainSec >= 0 && remainSec <= totalSec) return totalSec - remainSec
  return sinceGreenSec
}
