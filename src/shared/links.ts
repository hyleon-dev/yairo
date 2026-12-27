export const GITHUB_REPO = 'hyleon-dev/yairo'

function parseHttps(url: unknown): URL | null {
  if (typeof url !== 'string') return null
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'https:' ? parsed : null
  } catch {
    return null
  }
}

export function isHttpsUrl(url: unknown): url is string {
  return parseHttps(url) !== null
}

// Compares the resolved path, so "yairo/../../other" does not pass.
export function isRepoUrl(url: unknown): url is string {
  const parsed = parseHttps(url)
  return parsed?.origin === 'https://github.com' && parsed.pathname.toLowerCase().startsWith(`/${GITHUB_REPO}/`)
}

// Hosts that may serve images in the news. The Content Security Policy of the Control Center uses the same.
export const NEWS_IMAGE_SOURCES = ['https://github.com', 'https://*.githubusercontent.com']

export function isNewsImageUrl(url: unknown): url is string {
  const host = parseHttps(url)?.host
  return host === 'github.com' || host?.endsWith('.githubusercontent.com') === true
}
