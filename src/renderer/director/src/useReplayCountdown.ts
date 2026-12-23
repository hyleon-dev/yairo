import { useEffect, useState } from 'react'

// Whole seconds until endsAtMs. 0 without a replay.
export function useReplayCountdown(endsAtMs: number | null): number {
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    if (endsAtMs === null) return
    setNow(Date.now())
    const timer = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(timer)
  }, [endsAtMs])
  return endsAtMs === null ? 0 : Math.max(0, Math.ceil((endsAtMs - now) / 1000))
}
