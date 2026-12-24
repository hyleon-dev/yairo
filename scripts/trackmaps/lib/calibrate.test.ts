import { describe, expect, it } from 'vitest'
import { analyzeArrow, calibrate, decide, roundOffset, turnSignal, type CalibrationInput } from './calibrate'
import { densify, samplePath, splitSubpaths } from './geometry'
import { collectShapes, parseSvg, wrapSvg } from './svg'
import type { CalibrationSignals, Direction, TurnLabel } from './types'

// 4000 px long, clockwise on the screen.
const SQUARE = 'M100,100 L1100,100 L1100,1100 L100,1100 Z'
const LINE = '<rect x="595" y="65" width="10" height="70"/>'
const ARROW_RIGHT = '<polygon points="700 20 600 0 623 20 600 40 700 20"/>'
const ARROW_LEFT = '<polygon points="500 20 600 0 577 20 600 40 500 20"/>'
const CLOCKWISE: TurnLabel[] = [
  { num: 1, label: '1', x: 1120, y: 80 },
  { num: 2, label: '2', x: 1120, y: 1120 },
  { num: 3, label: '3', x: 80, y: 1120 },
  { num: 4, label: '4', x: 80, y: 80 }
]

const run = (markup: string, input: Partial<CalibrationInput> = {}) =>
  calibrate({ path: SQUARE, shapes: collectShapes(parseSvg(wrapSvg(markup))), turns: [], pathHash: 'abc', ...input })

describe('analyzeArrow', () => {
  // Start/finish markers of tracks 561 (arrow with shaft) and 475 (arrow head only).
  it('finds the tip of both arrow styles', () => {
    const shaft = samplePath(
      'M868.11,937.87,790,883.35l6.63,34.17-60.31-12.86a5,5,0,0,0-2.09,9.78l60.32,12.86-20,28.49Z'
    ).points
    expect(analyzeArrow(shaft).tip.x).toBeGreaterThan(0.9)
    const [head] = splitSubpaths(samplePath('M1350.2,402l-37.7-23.7l44.5,1.6l-10.1,9L1350.2,402z'))
    expect(analyzeArrow(head).ratio).toBeGreaterThan(1.5)
    expect(analyzeArrow(head).tip.x).toBeLessThan(0)
  })

  it('gives a ratio of 1 for a symmetric shape', () => {
    const rect = densify([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 10 }, { x: 0, y: 10 }], true)
    expect(analyzeArrow(rect).ratio).toBeCloseTo(1)
  })
})

describe('turnSignal', () => {
  it('needs two turns and a clear order', () => {
    expect(turnSignal([0.2], 0)).toBeUndefined()
    expect(turnSignal([0.2, 0.4, 0.6], 0.1)).toEqual({ dir: 1, plus: 2, minus: 0 })
    expect(turnSignal([0.6, 0.4, 0.2], 0.7)).toEqual({ dir: -1, plus: 0, minus: 2 })
  })
})

describe('decide', () => {
  const arrow = (dir: Direction) => ({ dir, ratio: 2 })
  const turns = (dir: Direction, margin = 3) => ({ dir, plus: dir > 0 ? margin : 0, minus: dir > 0 ? 0 : margin })
  const cases: [string, CalibrationSignals, string][] = [
    ['both signals agree', { sfDistance: 1, arrow: arrow(1), turns: turns(1) }, 'ok high'],
    ['only the arrow', { sfDistance: 1, arrow: arrow(-1) }, 'ok medium'],
    ['only clear turns', { sfDistance: 1, turns: turns(1) }, 'ok medium'],
    ['only weak turns', { sfDistance: 1, turns: turns(1, 1) }, 'review low'],
    ['signals disagree', { sfDistance: 1, arrow: arrow(1), turns: turns(-1) }, 'review low'],
    ['no signal', { sfDistance: 1 }, 'review low'],
    ['no start/finish line', {}, 'review low'],
    ['line too far away', { sfDistance: 20, arrow: arrow(1), turns: turns(1) }, 'review low'],
    ['track passes twice', { sfDistance: 1, ambiguous: true, arrow: arrow(1), turns: turns(1) }, 'review low']
  ]
  it.each(cases)('%s', (_, signals, expected) => {
    const { status, confidence } = decide(signals)
    expect(`${status} ${confidence}`).toBe(expected)
  })
})

describe('calibrate', () => {
  it('measures offset and direction', () => {
    const { status, calibration } = run(LINE + ARROW_RIGHT, { turns: CLOCKWISE })
    expect(status).toBe('ok')
    expect(calibration).toMatchObject({ direction: 1, confidence: 'high', method: 'auto' })
    expect(calibration.offset).toBeCloseTo(0.125, 3)
    expect(run(LINE + ARROW_LEFT).calibration.direction).toBe(-1)
  })

  it('does not take an arrow that touches the track for the line', () => {
    const touching = '<polygon points="900 100 800 80 823 100 800 120 900 100"/>'
    const { calibration } = run(touching + LINE)
    expect(calibration.offset).toBeCloseTo(0.125, 3)
    expect(calibration.direction).toBe(1)
  })

  it('sends a track that passes the line twice to review', () => {
    const { status, warnings } = run(LINE + ARROW_RIGHT, { path: 'M100,100 L1100,100 L1100,1100 L600,1100 L600,-500 L100,-500 Z' })
    expect(status).toBe('review')
    expect(warnings).toEqual(['the track passes the start/finish line more than once'])
  })

  it('applies overrides that match the path', () => {
    const { status, calibration } = run(LINE, { override: { direction: -1, offset: 0.5, pathHash: 'abc' } })
    expect(status).toBe('ok')
    expect(calibration).toMatchObject({ direction: -1, offset: 0.5, method: 'override' })
    expect(calibration.auto?.offset).toBeCloseTo(0.125, 3)
  })

  it('takes missing override values from the measurement', () => {
    const { status, calibration } = run(LINE, { override: { direction: -1, pathHash: 'abc' } })
    expect(status).toBe('ok')
    expect(calibration.offset).toBeCloseTo(0.125, 3)
    expect(run(LINE, { override: { offset: 0.5, pathHash: 'abc' } }).status).toBe('review')
  })

  it('uses a start/finish point from the override', () => {
    const { calibration } = run(LINE + ARROW_RIGHT, { override: { sfPoint: { x: 850, y: 110 }, pathHash: 'abc' } })
    expect(calibration.offset).toBeCloseTo(0.1875, 3)
  })

  it('confirms measured values', () => {
    const turns = CLOCKWISE.map((turn) => ({ ...turn, num: 5 - turn.num, label: String(5 - turn.num) }))
    expect(run(LINE + ARROW_RIGHT, { turns }).status).toBe('review')
    const { status, calibration } = run(LINE + ARROW_RIGHT, { turns, override: { confirmed: true, pathHash: 'abc' } })
    expect(status).toBe('ok')
    expect(calibration.direction).toBe(1)
  })

  it('ignores outdated overrides', () => {
    const outdated = run(LINE + ARROW_RIGHT, { turns: CLOCKWISE, override: { direction: -1, pathHash: 'old' } })
    expect(outdated.status).toBe('review')
    expect(outdated.calibration.direction).toBe(1)
    expect(outdated.warnings[0]).toContain('outdated')
    expect(run(LINE, { override: { direction: 1 } }).status).toBe('review')
  })
})

describe('roundOffset', () => {
  it('stays below 1', () => {
    expect(roundOffset(0.99999)).toBe(0)
    expect(roundOffset(0.46676)).toBe(0.4668)
  })
})
