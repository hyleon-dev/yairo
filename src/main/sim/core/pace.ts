import type { DirectorPace, DirectorPaceCar, PaceMark } from '../../../shared/director'

// irsdk_PaceFlags.
const PACE_FLAG_END_OF_LINE = 0x01
const PACE_FLAG_FREE_PASS = 0x02
const PACE_FLAG_WAVED_AROUND = 0x04

export interface PaceSample {
  carIdx: number
  row: number
  line: number
  flags: number
}

function paceMark(flags: number): PaceMark | null {
  if (flags & PACE_FLAG_FREE_PASS) return 'freePass'
  if (flags & PACE_FLAG_WAVED_AROUND) return 'waveAround'
  if (flags & PACE_FLAG_END_OF_LINE) return 'endOfLine'
  return null
}

// Order behind the pace car. Cars in the pits have -1. Each line counts its rows on its own:
// in a double file restart line 1 starts at 0 and line 0 at 1, and the two first cars run side by
// side (live 22.12.2026). So the row here is the place within the line, from 1.
export function buildPace(samples: PaceSample[], restart: boolean): DirectorPace | null {
  const lined = samples.filter((car) => car.row >= 0 && car.line >= 0)
  if (lined.length === 0) return null
  const lines = new Map<number, PaceSample[]>()
  for (const car of lined) lines.set(car.line, [...(lines.get(car.line) ?? []), car])
  const cars: DirectorPaceCar[] = [...lines.values()]
    .flatMap((line) =>
      line
        .sort((a, b) => a.row - b.row)
        .map((car, index) => ({ carIdx: car.carIdx, row: index + 1, line: car.line, mark: paceMark(car.flags) }))
    )
    .sort((a, b) => a.row - b.row || a.line - b.line)
  return { restart, doubleFile: cars.some((car) => car.line > 0), cars }
}
