import { deriveFamilies, parseFolder } from './folders'

// Free IDs above the highest known ID that are still checked.
const ID_WINDOW = 40
const MAX_ERRORS = 5

export interface ProbeMiss {
  maxKnownId: number
  deep: boolean
  at: string
}

export interface ProbeCache {
  // Track ID to CDN folder.
  hits: Record<string, string>
  misses: Record<string, ProbeMiss>
}

export const emptyProbeCache = (): ProbeCache => ({ hits: {}, misses: {} })

export interface ProbeInput {
  // Known CDN folders of all sources, by track ID.
  folders: Map<number, string>
  // Known IDs without a folder, e.g. retired tracks.
  otherIds: number[]
  // Highest ID of the community indexes. IDs above it are open.
  maxIndexId: number
  // Slugs from the local installation without a track ID.
  unknownSlugs: string[]
  // Slug starts without the config, e.g. 'midohio-2026'.
  hints: string[]
  // All local slugs. They supply config names for the guesses.
  localSlugs: string[]
  deep: boolean
  refresh: boolean
  maxRequests: number
  cache: ProbeCache
  exists: (folder: string) => Promise<boolean>
  concurrency: number
  now: () => string
}

export interface ProbeResult {
  hits: Map<number, string>
  warnings: string[]
  // Local slugs that still have no ID.
  unresolvedSlugs: string[]
}

// Tracks with a single layout have no config name to learn from.
const COMMON_SUFFIXES = ['full', 'oval']
const YEAR = /^(19|20)\d\d$/

// 'charlotte-2025-rallycrosslong-nojoker' gives 'rallycrosslong-nojoker'.
export function configSuffix(slug: string): string {
  const segments = slug.split('-').slice(1)
  if (YEAR.test(segments[0] ?? '')) segments.shift()
  return segments.join('-')
}

export function guessSlugs(base: string, knownSlugs: Iterable<string>): string[] {
  const track = base.split('-')[0]
  const suffixes = new Set(['', ...COMMON_SUFFIXES])
  for (const slug of knownSlugs) if (slug.split('-')[0] === track) suffixes.add(configSuffix(slug))
  return [...suffixes].map((suffix) => (suffix ? `${base}-${suffix}` : base))
}

// Slug without its config, e.g. 'midohio-2026-full' gives 'midohio-2026'.
export function slugBase(slug: string): string {
  const segments = slug.split('-')
  return segments.slice(0, YEAR.test(segments[1] ?? '') ? 2 : 1).join('-')
}

export function freeIds(taken: Set<number>, from: number, to: number): number[] {
  const ids: number[] = []
  for (let id = from; id <= to; id++) if (!taken.has(id)) ids.push(id)
  return ids
}

export async function runProbe(input: ProbeInput): Promise<ProbeResult> {
  const { cache, deep } = input
  const taken = new Set([...input.folders.keys(), ...input.otherIds])
  const slugs = new Set([...input.folders.values()].map((folder) => parseFolder(folder)!.slug))
  const knownFamilies = [...input.folders.values()].map((folder) => parseFolder(folder)!.family)
  const result: ProbeResult = { hits: new Map(), warnings: [], unresolvedSlugs: [] }
  const checked = new Set<string>()
  const failed = new Set<string>()
  const pending = new Set<string>()
  let requests = 0
  let errors = 0
  const stopped = (): boolean => requests >= input.maxRequests || errors >= MAX_ERRORS

  const maxKnownId = (): number => Math.max(input.maxIndexId, ...taken)
  const openIds = (): number[] => freeIds(taken, deep ? 1 : input.maxIndexId + 1, maxKnownId() + ID_WINDOW)
  // New tracks always use the first family. The other ones only appear for older versions.
  const familiesOf = (slug: string): string[] => deriveFamilies(slug, knownFamilies).slice(0, deep ? undefined : 1)

  const isCachedMiss = (key: string): boolean => {
    const miss = cache.misses[key]
    return !input.refresh && miss !== undefined && miss.maxKnownId >= maxKnownId() && (miss.deep || !deep)
  }

  const check = async (key: string, candidateSlugs: string[], ids: number[]): Promise<boolean> => {
    if (isCachedMiss(key)) return false
    pending.add(key)
    const candidates = candidateSlugs
      .filter((slug) => !slugs.has(slug))
      .flatMap((slug) => familiesOf(slug).flatMap((family) => ids.map((id) => `${family}/${id}-${slug}`)))
      .filter((folder) => parseFolder(folder) !== null && !checked.has(folder))
    let next = 0
    let hit: string | undefined
    const worker = async (): Promise<void> => {
      while (!hit && next < candidates.length && !stopped()) {
        const folder = candidates[next++]
        requests++
        checked.add(folder)
        try {
          if (await input.exists(folder)) hit = folder
        } catch (error) {
          errors++
          failed.add(key)
          result.warnings.push(`probe: ${(error as Error).message}`)
        }
      }
    }
    await Promise.all(Array.from({ length: input.concurrency }, worker))
    if (!hit) return false
    const { trackId, slug } = parseFolder(hit)!
    taken.add(trackId)
    slugs.add(slug)
    result.hits.set(trackId, hit)
    cache.hits[trackId] = hit
    return true
  }

  const hintSlugs = [...new Set(input.hints.flatMap((hint) => guessSlugs(hint, [...slugs, ...input.localSlugs])))]
  const folderAt = (id: number): string | undefined => result.hits.get(id) ?? input.folders.get(id)

  // A hit can raise the ID window, so repeat until nothing new appears.
  for (let found = true; found && !stopped(); ) {
    found = false
    for (const slug of [...input.unknownSlugs, ...hintSlugs]) {
      if (!slugs.has(slug)) found = (await check(slug, [slug], openIds())) || found
    }
    for (const id of openIds().filter((candidate) => candidate < maxKnownId())) {
      const neighbors = [previousKnown(taken, id), nextKnown(taken, id)]
      const bases = neighbors.flatMap((n) => (n === undefined ? [] : (folderAt(n) ?? []))).map((f) => slugBase(parseFolder(f)!.slug))
      const guesses = [...new Set(bases)].flatMap((base) => guessSlugs(base, [...slugs, ...input.localSlugs]))
      found = (await check(`gap:${id}`, guesses, [id])) || found
    }
  }

  const complete = !stopped()
  if (!complete) result.warnings.push(`probe: stopped after ${requests} requests, run again to continue`)
  for (const key of pending) {
    const resolved = slugs.has(key) || (key.startsWith('gap:') && taken.has(Number(key.slice(4))))
    if (resolved) delete cache.misses[key]
    else if (complete && !failed.has(key)) cache.misses[key] = { maxKnownId: maxKnownId(), deep, at: input.now() }
  }
  result.unresolvedSlugs = input.unknownSlugs.filter((slug) => !slugs.has(slug))
  return result
}

function previousKnown(taken: Set<number>, id: number): number | undefined {
  for (let i = id - 1; i > 0; i--) if (taken.has(i)) return i
  return undefined
}

function nextKnown(taken: Set<number>, id: number): number | undefined {
  const max = Math.max(...taken)
  for (let i = id + 1; i <= max; i++) if (taken.has(i)) return i
  return undefined
}
