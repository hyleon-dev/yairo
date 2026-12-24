// Local tool. Not part of the running app.
// Reads the loaded track from a running iRacing and saves it in data/manual-tracks.json.
// Use it for tracks that the normal run does not find.
//
// Usage: npm run capture:iracing-track (iRacing must be running with a loaded session)
import { CdnClient } from './lib/cdn'
import { deriveFolderCandidates, parseFolder, slugFromTrackName } from './lib/folders'
import { readSdkTrack } from './lib/sdk'
import { readJson, writeHandFile } from './lib/sources'
import type { Manifest, ManualFile } from './lib/types'
import { assetsDir, manifestFile, manualFile } from './paths'

const TIMEOUT_MS = 15_000

async function main(): Promise<void> {
  console.log('[capture] waiting for iRacing...')
  const track = await readSdkTrack(TIMEOUT_MS)
  if (!track) {
    console.error('[capture] no track found. Load a session and get in the car once, then try again.')
    process.exitCode = 1
    return
  }
  const { trackId, ...entry } = track
  console.log(`[capture] track ${trackId}: ${track.trackName} (${[track.name, track.config].filter(Boolean).join(', ')})`)

  const folders = Object.values(readJson<Manifest>(manifestFile) ?? {}).flatMap((row) => row.folder ?? [])
  const cdn = new CdnClient({ cacheDir: assetsDir, offline: false, refresh: false })
  const candidates = deriveFolderCandidates({
    trackId,
    slug: slugFromTrackName(track.trackName),
    knownFamilies: folders.map((folder) => parseFolder(folder)!.family)
  })
  let found: string | undefined
  for (const folder of candidates) {
    if (await cdn.folderExists(folder)) {
      found = folder
      break
    }
  }
  console.log(found ? `[capture] map found: ${found}` : '[capture] no map on the CDN yet, the entry is saved anyway')

  const manual = readJson<ManualFile>(manualFile)
  const tracks = { ...manual?.tracks, [trackId]: { ...manual?.tracks[trackId], ...entry } }
  writeHandFile(manualFile, { hints: [], ignoreDirpaths: [], ...manual, tracks })
  console.log('[capture] saved. Now run: npm run build:iracing-trackmaps')
}

main().catch((error: unknown) => {
  console.error('[capture]', error)
  process.exit(1)
})
