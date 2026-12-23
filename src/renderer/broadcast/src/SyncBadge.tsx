import type { DirectorSync } from '../../../shared/director'
import { messages } from '../../../shared/messages'

const m = messages.broadcast

// REPLAY: the graphic shows a recorded older moment. LIVE: the picture is older than the record, the values are live.
export function SyncBadge({ sync, showReplay }: { sync: DirectorSync; showReplay: boolean }) {
  if (sync.mode === 'unrecorded') return <span className="bc-sync-badge live">{m.syncLive}</span>
  if (sync.mode === 'replay' && showReplay) return <span className="bc-sync-badge">{m.syncReplay}</span>
  return null
}
