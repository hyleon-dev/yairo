import { IrsdkClient } from '../../../src/main/sim/iracing/irsdkClient'
import type { ManualTrack } from './types'

const POLL_INTERVAL_MS = 1000 / 30
const RECONNECT_INTERVAL_MS = 1000

export interface SdkTrack extends ManualTrack {
  trackId: number
  trackName: string
}

// Reads the loaded track from a running iRacing. Gives null when there is no session in time.
export async function readSdkTrack(timeoutMs: number): Promise<SdkTrack | null> {
  if (process.platform !== 'win32') return null
  const sdk = new IrsdkClient()
  const deadline = Date.now() + timeoutMs
  let nextStart = 0
  try {
    while (Date.now() < deadline) {
      if (Date.now() >= nextStart) {
        sdk.startSDK()
        nextStart = Date.now() + RECONNECT_INTERVAL_MS
      }
      const info = sdk.waitForData(POLL_INTERVAL_MS) ? sdk.getWeekendInfo() : null
      if (info?.TrackID && info.TrackName) {
        return {
          trackId: info.TrackID,
          trackName: info.TrackName,
          ...(info.TrackDisplayName ? { name: info.TrackDisplayName } : {}),
          ...(info.TrackConfigName ? { config: info.TrackConfigName } : {})
        }
      }
      await new Promise((resolve) => setImmediate(resolve))
    }
    return null
  } finally {
    sdk.stopSDK()
  }
}
