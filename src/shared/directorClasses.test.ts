import { describe, expect, it } from 'vitest'
import type { DirectorCar, DirectorClass, DirectorFrame } from './director'
import { applyClassConfig, moveClass, sanitizeClassConfig } from './directorClasses'

function cls(classId: number, simName: string): DirectorClass {
  return { classId, className: simName, simName, colorHex: '#fff', carCount: 1, strengthOfField: null, pitLossSec: null, pitLossSamples: 0, bestSectors: [], idealLapSec: null }
}

// Strongest first, like the worker sends it.
function frame(): DirectorFrame {
  const classes = [cls(1, 'P217'), cls(2, 'IMSA23'), cls(3, 'GTP')]
  const cars = classes.map((entry) => ({ carIdx: entry.classId, classId: entry.classId, className: entry.simName }) as DirectorCar)
  return { classes, cars } as DirectorFrame
}

const shown = (result: DirectorFrame) => result.classes.map((entry) => entry.className)

describe('applyClassConfig', () => {
  it('keeps the frame without config', () => {
    const input = frame()
    expect(applyClassConfig(input, { order: [], names: {} })).toBe(input)
  })

  it('sorts listed classes first, the rest keeps its order', () => {
    expect(shown(applyClassConfig(frame(), { order: ['GTP'], names: {} }))).toEqual(['GTP', 'P217', 'IMSA23'])
  })

  it('ignores listed classes that are not in the session', () => {
    const result = applyClassConfig(frame(), { order: ['LMP3', 'GTP', 'P217', 'IMSA23'], names: {} })
    expect(shown(result)).toEqual(['GTP', 'P217', 'IMSA23'])
  })

  it('renames classes and their cars, keeps the sim name', () => {
    const result = applyClassConfig(frame(), { order: [], names: { IMSA23: ' GT3 ', GTP: '  ' } })
    expect(shown(result)).toEqual(['P217', 'GT3', 'GTP'])
    expect(result.classes[1].simName).toBe('IMSA23')
    expect(result.cars.find((car) => car.classId === 2)?.className).toBe('GT3')
  })
})

describe('moveClass', () => {
  it('swaps with the neighbor and keeps saved classes of other sessions', () => {
    const config = { order: ['GTP', 'LMP3'], names: {} }
    expect(moveClass(config, ['P217', 'GTP', 'IMSA23'], 'GTP', -1)).toEqual(['GTP', 'P217', 'IMSA23', 'LMP3'])
  })

  it('does nothing at the edge', () => {
    const config = { order: ['X'], names: {} }
    expect(moveClass(config, ['A', 'B'], 'A', -1)).toBe(config.order)
  })
})

describe('sanitizeClassConfig', () => {
  it('drops wrong types and duplicates, cuts long names', () => {
    const result = sanitizeClassConfig({ order: ['A', 'A', 3, ''], names: { A: 'x'.repeat(40), B: 5 } })
    expect(result.order).toEqual(['A'])
    expect(result.names).toEqual({ A: 'x'.repeat(24) })
  })

  it('returns an empty config for garbage', () => {
    expect(sanitizeClassConfig('nope')).toEqual({ order: [], names: {} })
  })
})
