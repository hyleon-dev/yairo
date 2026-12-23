import type { DirectorCar, DirectorFrame, DirectorSettings } from './director'

// Close battles in the field for the director window and the HTTP API.
// Plan: dev-docs/tv-director-features/battle-finder.md

const MAX_GROUPS = 12

export interface BattleGroup {
  classId: number
  // Front car first. Two cars = pair, more = train.
  carIdxs: number[]
  // gaps[i] = seconds carIdxs[i + 1] is behind carIdxs[i].
  gaps: number[]
  // Per pair, s per lap, negative = the car behind closes in.
  trends: (number | null)[]
  // Fight for the class lead.
  isLead: boolean
}

export interface ClosestPair {
  aheadCarIdx: number
  behindCarIdx: number
  gapSec: number
}

type FinderSettings = DirectorSettings['battleFinder']

function isRacing(frame: DirectorFrame): boolean {
  const { isRace, state } = frame.session
  return isRace && (state === null || state === 'racing')
}

// Only cars of the same class. Cars of other classes are traffic, not a battle.
export function findBattles(frame: DirectorFrame | null, settings: FinderSettings): BattleGroup[] {
  if (!frame || !isRacing(frame)) return []
  const groups: BattleGroup[] = []
  for (const { classId } of frame.classes) {
    const cars = frame.cars
      .filter((car) => car.classId === classId && car.classPosition > 0)
      .sort((a, b) => a.classPosition - b.classPosition)
    let current: BattleGroup | null = null
    for (let i = 1; i < cars.length; i++) {
      const ahead = cars[i - 1]
      const behind = cars[i]
      if (!isClose(ahead, behind, settings)) {
        current = null
        continue
      }
      if (!current) {
        current = { classId, carIdxs: [ahead.carIdx], gaps: [], trends: [], isLead: ahead.classPosition === 1 }
        groups.push(current)
      }
      current.carIdxs.push(behind.carIdx)
      current.gaps.push(behind.intervalSec!)
      current.trends.push(behind.intervalTrendPerLapSec)
    }
  }
  if (settings.sortByGap) groups.sort((a, b) => Math.min(...a.gaps) - Math.min(...b.gaps))
  return groups.slice(0, MAX_GROUPS)
}

function isClose(ahead: DirectorCar, behind: DirectorCar, settings: FinderSettings): boolean {
  if (ahead.status !== 'running' || behind.status !== 'running') return false
  if (!settings.includeLapped && behind.lapsDownToAhead > 0) return false
  return behind.intervalSec !== null && behind.intervalSec <= settings.maxGapSec
}

// Tightest pair of a group. In a train this is where the actions apply.
export function tightestPair(group: BattleGroup): ClosestPair {
  let index = 0
  group.gaps.forEach((gap, i) => {
    if (gap < group.gaps[index]) index = i
  })
  return { aheadCarIdx: group.carIdxs[index], behindCarIdx: group.carIdxs[index + 1], gapSec: group.gaps[index] }
}

// classId null or without battles in that class = whole field.
export function closestPair(groups: BattleGroup[], classId: number | null): ClosestPair | null {
  const inClass = groups.filter((group) => group.classId === classId)
  const pairs = (inClass.length > 0 ? inClass : groups).map(tightestPair)
  return pairs.reduce<ClosestPair | null>((best, pair) => (!best || pair.gapSec < best.gapSec ? pair : best), null)
}
