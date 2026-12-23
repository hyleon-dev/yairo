import type { BattlePair, DirectorBattle } from '../../../shared/director'
import type { SimSnapshot } from '../snapshot'
import type { LiveRaceOrder } from './raceOrder'
import type { TimingLoops } from './timingLoops'

const MAX_HISTORY = 20

interface PairHistory {
  // Signed gap per lap: positive = higher carIdx behind lower carIdx. Oldest first.
  history: number[]
  lastLaps: number | null
}

export interface Neighbors {
  ahead: number | null
  behind: number | null
}

function key(a: number, b: number): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`
}

// Gap histories for the battle pair, the focus driver with the cars around them and the favorite with its rivals.
export class BattleTracker {
  private pair: BattlePair | null = null
  private focusCarIdx: number | null = null
  private trendLaps = 3
  private neighbors: Neighbors = { ahead: null, behind: null }
  private favoriteCarIdx: number | null = null
  private rivalCarIdxs: number[] = []
  private histories = new Map<string, PairHistory>()

  // Ahead/behind comes from the live race order, so it matches the positions and only
  // changes with a clear overtake.
  constructor(
    private timing: TimingLoops,
    private raceOrder: LiveRaceOrder
  ) {}

  configure(pair: BattlePair | null, focusCarIdx: number | null, trendLaps: number): void {
    this.pair = pair
    this.focusCarIdx = focusCarIdx
    this.trendLaps = trendLaps
  }

  setRivals(favoriteCarIdx: number | null, rivalCarIdxs: number[]): void {
    this.favoriteCarIdx = favoriteCarIdx
    this.rivalCarIdxs = favoriteCarIdx === null ? [] : rivalCarIdxs.filter((carIdx) => carIdx !== favoriteCarIdx)
  }

  get trendLapCount(): number {
    return this.trendLaps
  }

  get focus(): number | null {
    return this.focusCarIdx
  }

  // Neighbors change with overtakes. They come from the class order of the last frame.
  setNeighbors(neighbors: Neighbors): void {
    this.neighbors = neighbors
  }

  reset(): void {
    this.histories.clear()
  }

  // One sample per lap, taken when the lower carIdx of the pair crosses the line. A fixed car,
  // so frequent position swaps do not skip or double samples.
  track(snap: SimSnapshot): void {
    const watched = new Set<string>()
    for (const [a, b] of this.watchedPairs()) {
      const id = key(a, b)
      watched.add(id)
      const entry = this.histories.get(id) ?? { history: [], lastLaps: null }
      this.histories.set(id, entry)

      const low = Math.min(a, b)
      const laps = snap.cars.find((car) => car.carIdx === low)?.lapsCompleted
      if (laps === undefined) continue
      if (entry.lastLaps !== null && laps > entry.lastLaps) {
        const gap = this.signedGap(low, Math.max(a, b))
        if (gap !== null) entry.history = [...entry.history, gap].slice(-MAX_HISTORY)
      }
      entry.lastLaps = laps
    }
    for (const id of [...this.histories.keys()]) if (!watched.has(id)) this.histories.delete(id)
  }

  buildPair(): DirectorBattle | null {
    return this.pair ? this.build(this.pair.aCarIdx, this.pair.bCarIdx) : null
  }

  buildNeighbors(): { ahead: DirectorBattle | null; behind: DirectorBattle | null } | null {
    const focus = this.focusCarIdx
    if (focus === null) return null
    const { ahead, behind } = this.neighbors
    return {
      ahead: ahead === null ? null : this.build(ahead, focus),
      behind: behind === null ? null : this.build(focus, behind)
    }
  }

  // Favorite against each rival, in the order of the rivals.
  buildRivals(): { carIdx: number; battle: DirectorBattle }[] {
    const favorite = this.favoriteCarIdx
    if (favorite === null) return []
    return this.rivalCarIdxs.map((carIdx) => ({ carIdx, battle: this.build(carIdx, favorite) }))
  }

  private watchedPairs(): [number, number][] {
    const pairs: [number, number][] = []
    const favorite = this.favoriteCarIdx
    if (favorite !== null) for (const rival of this.rivalCarIdxs) pairs.push([rival, favorite])
    if (this.pair) pairs.push([this.pair.aCarIdx, this.pair.bCarIdx])
    if (this.focusCarIdx !== null) {
      if (this.neighbors.ahead !== null) pairs.push([this.neighbors.ahead, this.focusCarIdx])
      if (this.neighbors.behind !== null) pairs.push([this.focusCarIdx, this.neighbors.behind])
    }
    return pairs
  }

  // Positive = `high` behind `low`. A car can only be measured behind the car that is really ahead.
  private signedGap(low: number, high: number): number | null {
    const highBehind = this.timing.gap(high, low)
    if (highBehind !== null) return highBehind
    const lowBehind = this.timing.gap(low, high)
    return lowBehind === null ? null : -lowBehind
  }

  private order(a: number, b: number): { aheadCarIdx: number; behindCarIdx: number } {
    const order = this.raceOrder.get()
    const rankA = order.indexOf(a)
    const rankB = order.indexOf(b)
    const bAhead =
      rankA >= 0 && rankB >= 0
        ? rankB < rankA
        : (this.timing.progress(b) ?? -Infinity) > (this.timing.progress(a) ?? -Infinity)
    return bAhead ? { aheadCarIdx: b, behindCarIdx: a } : { aheadCarIdx: a, behindCarIdx: b }
  }

  private build(a: number, b: number): DirectorBattle {
    const order = this.order(a, b)
    const low = Math.min(a, b)
    const high = Math.max(a, b)
    // History and gap from the view of the car that is behind now.
    const sign = order.behindCarIdx === high ? 1 : -1
    const history = (this.histories.get(key(a, b))?.history ?? []).map((gap) => gap * sign)
    const signed = this.signedGap(low, high)
    // The car behind in the order can be a nose in front before the overtake counts. Shown as 0.
    const gapSec = signed === null ? null : Math.max(0, signed * sign)

    const samples = history.slice(-(this.trendLaps + 1))
    const trendPerLapSec =
      samples.length >= 2 ? (samples[samples.length - 1] - samples[0]) / (samples.length - 1) : null

    const aheadProgress = this.timing.progress(order.aheadCarIdx)
    const behindProgress = this.timing.progress(order.behindCarIdx)
    const lapsDown =
      aheadProgress !== null && behindProgress !== null ? Math.max(0, Math.floor(aheadProgress - behindProgress)) : 0

    return {
      ...order,
      gapSec,
      lapsDown,
      trendPerLapSec,
      history,
      lapsToCatch:
        gapSec !== null && gapSec > 0 && trendPerLapSec !== null && trendPerLapSec < 0 ? gapSec / -trendPerLapSec : null
    }
  }
}
