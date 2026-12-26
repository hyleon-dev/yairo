import { isEmbeddingBlocked, type EmbedCheck } from '../../shared/videoFeeds'

const TIMEOUT_MS = 8000

// Asks the page of a video feed whether it may be shown inside another page.
export async function checkEmbedding(url: string): Promise<EmbedCheck> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    await res.body?.cancel()
    return isEmbeddingBlocked(res.headers.get('x-frame-options'), res.headers.get('content-security-policy')) ? 'blocked' : 'ok'
  } catch {
    return 'unreachable'
  }
}
