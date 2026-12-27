import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchNews } from './newsService'

const entry = (id: string, file: string) => ({ id, date: '2026-12-01', title: id, file })

afterEach(() => vi.unstubAllGlobals())

describe('fetchNews', () => {
  it('loads only Markdown files next to the index', async () => {
    const index = [entry('ok', '2026-12-news.md'), entry('host', 'https://evil.example/a.md'), entry('path', '../master/a.md')]
    const fetched: string[] = []
    vi.stubGlobal('fetch', async (url: URL) => {
      fetched.push(url.href)
      return new Response(url.href.endsWith('index.json') ? JSON.stringify(index) : '# Text')
    })
    expect((await fetchNews('1.0.0', [])).map((news) => news.id)).toEqual(['ok'])
    expect(fetched).toHaveLength(2)
  })

  it('gives up on an answer that is too large', async () => {
    vi.stubGlobal('fetch', async () => new Response('x'.repeat(3 * 1024 * 1024)))
    expect(await fetchNews('1.0.0', [])).toEqual([])
  })
})
