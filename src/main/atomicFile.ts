import { mkdirSync, renameSync, rmSync, writeFileSync } from 'fs'
import { mkdir, rename, rm, writeFile } from 'fs/promises'
import { dirname } from 'path'
import { setTimeout as sleep } from 'timers/promises'
import { sleepSync } from './sleepSync'

// Write to a temp file, then rename. A crash never leaves a half-written file.

// Windows can block the rename for a moment (virus scanner, explorer preview).
const RENAME_ATTEMPTS = 3
const RENAME_RETRY_DELAY_MS = 50

// flush: the data also survives a power loss, but the write takes longer.
export function writeFileAtomicSync(filePath: string, text: string, flush = false): void {
  const tempPath = `${filePath}.tmp`
  try {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(tempPath, text, { encoding: 'utf-8', flush })
    for (let attempt = 1; ; attempt++) {
      try {
        renameSync(tempPath, filePath)
        return
      } catch (err) {
        if (attempt >= RENAME_ATTEMPTS) throw err
        sleepSync(RENAME_RETRY_DELAY_MS)
      }
    }
  } catch (err) {
    rmSync(tempPath, { force: true })
    throw err
  }
}

export async function writeFileAtomic(filePath: string, text: string): Promise<void> {
  const tempPath = `${filePath}.tmp`
  try {
    await mkdir(dirname(filePath), { recursive: true })
    await writeFile(tempPath, text, 'utf-8')
    for (let attempt = 1; ; attempt++) {
      try {
        await rename(tempPath, filePath)
        return
      } catch (err) {
        if (attempt >= RENAME_ATTEMPTS) throw err
        await sleep(RENAME_RETRY_DELAY_MS)
      }
    }
  } catch (err) {
    await rm(tempPath, { force: true })
    throw err
  }
}
