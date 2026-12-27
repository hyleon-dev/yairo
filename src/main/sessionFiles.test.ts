import { describe, expect, it } from 'vitest'
import { restoreRejection, SESSION_FILE_VERSION, sessionFileName, type SavedSession } from './sessionFiles'

const HOUR_MS = 60 * 60 * 1000
const NOW = 1_800_000_000_000

const cars = (count: number, numberOf = (i: number) => String(i + 1)) =>
  Array.from({ length: count }, (_, i) => ({ carIdx: i, carNumber: numberOf(i) }))

const saved = (patch: Partial<SavedSession> = {}): SavedSession => ({
  version: SESSION_FILE_VERSION,
  sim: 'lmu',
  sessionKey: 'Monza|10|-none-',
  savedAt: NOW - HOUR_MS,
  sessionTimeSec: 3600,
  cars: cars(10),
  ...patch
})

const current = { sim: 'lmu', sessionKey: 'Monza|10|-none-', sessionTimeSec: 4000, cars: cars(10) }

const shouldRestore = (...args: Parameters<typeof restoreRejection>) => restoreRejection(...args) === null

describe('restoreRejection', () => {
  it('restores the same session after a crash', () => {
    expect(shouldRestore(saved(), current, NOW)).toBe(true)
  })

  it('rejects a restart or new event with the same key (time is smaller)', () => {
    expect(shouldRestore(saved(), { ...current, sessionTimeSec: 2 }, NOW)).toBe(false)
  })

  it('restores at the same session time, LMU stops the time while paused', () => {
    expect(shouldRestore(saved(), { ...current, sessionTimeSec: 3600 }, NOW)).toBe(true)
  })

  it('rejects old files, other keys, other sims and other versions', () => {
    expect(shouldRestore(saved({ savedAt: NOW - 27 * HOUR_MS }), current, NOW)).toBe(false)
    expect(shouldRestore(saved({ sessionKey: 'other' }), current, NOW)).toBe(false)
    expect(shouldRestore(saved({ sim: 'iracing' }), current, NOW)).toBe(false)
    expect(shouldRestore(saved({ version: SESSION_FILE_VERSION + 1 }), current, NOW)).toBe(false)
  })

  it('needs 80 % of the saved cars with the same number', () => {
    const twoChanged = cars(10, (i) => (i < 2 ? `x${i}` : String(i + 1)))
    const threeChanged = cars(10, (i) => (i < 3 ? `x${i}` : String(i + 1)))
    expect(shouldRestore(saved(), { ...current, cars: twoChanged }, NOW)).toBe(true)
    expect(shouldRestore(saved(), { ...current, cars: threeChanged }, NOW)).toBe(false)
  })
})

describe('sessionFileName', () => {
  it('makes a safe name that differs per key', () => {
    const a = sessionFileName('lmu', 'Autodromo Nazionale Monza|10|-none-')
    expect(a).toMatch(/^lmu-autodromo-nazionale-monza-10-none-[0-9a-f]{8}\.json$/)
    expect(sessionFileName('lmu', 'Autodromo Nazionale Monza|10|none')).not.toBe(a)
  })
})
