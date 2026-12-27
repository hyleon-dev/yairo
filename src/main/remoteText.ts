const TIMEOUT_MS = 8000
const MAX_BYTES = 2 * 1024 * 1024

// Text of a page. Null for an error status, throws when offline, too slow or too large.
export async function fetchRemoteText(url: string | URL, headers: Record<string, string>): Promise<string | null> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) })
  if (!res.ok || !res.body) return null
  const chunks: Uint8Array[] = []
  let size = 0
  for await (const chunk of res.body as unknown as AsyncIterable<Uint8Array>) {
    size += chunk.length
    if (size > MAX_BYTES) throw new Error(`answer of ${url} is too large`)
    chunks.push(chunk)
  }
  return Buffer.concat(chunks).toString('utf-8')
}
