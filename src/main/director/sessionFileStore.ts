import { appendFile, readFile, rename, rm } from 'fs/promises'
import { join } from 'path'
import { writeFileAtomic } from '../atomicFile'
import { cleanupSessionDir, sessionFileName } from '../sessionFiles'
import type { ReplayRecordState } from '../sim/core/replaySync'
import { parseSavedSession, type SavedDirectorSession, type SessionFiles } from './sessionStore'

// Entries of all lines. Drops broken lines and lines with other fields than the newest one.
export function parseReplayLines(text: string): ReplayRecordState | null {
  const parts: ReplayRecordState[] = []
  for (const line of text.split('\n')) {
    if (line === '') continue
    try {
      const part = JSON.parse(line) as Partial<ReplayRecordState> | null
      if (typeof part?.fields === 'number' && Array.isArray(part.entries)) parts.push(part as ReplayRecordState)
    } catch {
      // Cut off by a crash.
    }
  }
  if (parts.length === 0) return null
  const { fields } = parts[parts.length - 1]
  return { fields, entries: parts.filter((part) => part.fields === fields).flatMap((part) => part.entries) }
}

async function readIfExists(path: string): Promise<string | null> {
  try {
    return await readFile(path, 'utf-8')
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') return null
    throw err
  }
}

// Two files per session. The replay record is about 40 MB after 24 h, so it has its own file that only grows.
// All steps run one after the other and never block the main process.
export class DirectorSessionStore implements SessionFiles {
  private queue: Promise<unknown> = Promise.resolve()

  constructor(private dir: string) {}

  load(sim: string, sessionKey: string): Promise<SavedDirectorSession | null> {
    const { main, replay } = this.paths(sim, sessionKey)
    return this.enqueue('read', async () => {
      const text = await readIfExists(main)
      const doc = text === null ? null : parseSavedSession(text)
      if (!doc) return null
      // Files saved before 27.12.2026 hold the record inline. The next save would drop it.
      const inline = doc.worker.replayRecord
      if (inline) await this.appendReplay(replay, inline)
      const lines = await readIfExists(replay)
      return { ...doc, worker: { ...doc.worker, replayRecord: (lines && parseReplayLines(lines)) || undefined } }
    })
  }

  // worker.replayRecord holds only the entries since the last save.
  save(doc: SavedDirectorSession): void {
    const { main, replay } = this.paths(doc.sim, doc.sessionKey)
    const { replayRecord, ...worker } = doc.worker
    const text = JSON.stringify({ ...doc, worker })
    void this.enqueue('save', async () => {
      await writeFileAtomic(main, text)
      if (replayRecord && replayRecord.entries.length > 0) await this.appendReplay(replay, replayRecord)
    })
  }

  remove(sim: string, sessionKey: string): void {
    const { main, replay } = this.paths(sim, sessionKey)
    void this.enqueue('delete', async () => {
      await rm(main, { force: true })
      await rm(replay, { force: true })
    })
  }

  setAside(sim: string, sessionKey: string): void {
    const paths = Object.values(this.paths(sim, sessionKey))
    void this.enqueue('set aside', async () => {
      for (const path of paths) {
        await rename(path, path.replace(/(\.replay\.jsonl|\.json)$/, '.rejected$1')).catch((err: NodeJS.ErrnoException) => {
          if (err.code !== 'ENOENT') throw err
        })
      }
    })
  }

  cleanup(nowMs: number): void {
    cleanupSessionDir(this.dir, nowMs)
  }

  // Resolves when everything is written.
  async idle(): Promise<void> {
    await this.queue
  }

  private paths(sim: string, sessionKey: string): { main: string; replay: string } {
    const main = join(this.dir, sessionFileName(sim, sessionKey))
    return { main, replay: main.replace(/\.json$/, '.replay.jsonl') }
  }

  // Line break first, so a line cut off by a crash does not break the next one.
  private appendReplay(path: string, record: ReplayRecordState): Promise<void> {
    return appendFile(path, `\n${JSON.stringify(record)}`, 'utf-8')
  }

  private enqueue<T>(what: string, task: () => Promise<T>): Promise<T | null> {
    const run = this.queue.then(task).catch((err) => {
      console.error(`Failed to ${what} the saved director session:`, err)
      return null
    })
    this.queue = run
    return run
  }
}
