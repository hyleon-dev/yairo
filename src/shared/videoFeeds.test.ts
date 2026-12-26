import { describe, expect, it } from 'vitest'
import { isEmbeddingBlocked, normalizeFeedUrl, parseCustomerId, sanitizeVideoFeeds, videoFeedOf } from './videoFeeds'

const feed = { driverId: 123456, simName: 'Max Müller', name: '', url: 'https://vdo.ninja/?view=abc' }

describe('normalizeFeedUrl', () => {
  it('keeps http(s) pages of any site', () => {
    expect(normalizeFeedUrl(' https://vdo.ninja/?view=abc&cleanoutput ')).toBe('https://vdo.ninja/?view=abc&cleanoutput')
    expect(normalizeFeedUrl('http://192.168.0.5:8080/cam')).toBe('http://192.168.0.5:8080/cam')
  })

  it('adds https without a scheme', () => {
    expect(normalizeFeedUrl('vdo.ninja/?view=abc')).toBe('https://vdo.ninja/?view=abc')
    expect(normalizeFeedUrl('localhost:8080/cam')).toBe('https://localhost:8080/cam')
  })

  it('rejects everything that is not a page address', () => {
    for (const text of ['javascript:alert(1)', 'data:text/html,x', 'file:///C:/cam.html', 'not a url']) {
      expect(normalizeFeedUrl(text)).toBeNull()
    }
  })

  it('keeps an empty field empty', () => {
    expect(normalizeFeedUrl('  ')).toBe('')
  })
})

describe('parseCustomerId', () => {
  it('accepts only positive whole numbers', () => {
    expect(parseCustomerId(' 123456 ')).toBe(123456)
    for (const text of ['', '0', '-5', '12a', '1.5']) expect(parseCustomerId(text)).toBeNull()
  })
})

describe('sanitizeVideoFeeds', () => {
  it('drops wrong entries and doubles', () => {
    expect(sanitizeVideoFeeds([feed, { ...feed, name: 'second' }, { ...feed, driverId: 0 }, { driverId: 'x' }, null])).toEqual([feed])
    expect(sanitizeVideoFeeds({ a: feed })).toEqual([])
  })

  it('trims names and empties a bad url', () => {
    expect(sanitizeVideoFeeds([{ driverId: -7, name: ' Maxi ', url: 'javascript:alert(1)' }])).toEqual([
      { driverId: -7, simName: '', name: 'Maxi', url: '' }
    ])
  })
})

describe('videoFeedOf', () => {
  it('finds the feed by driver id only when it has a url', () => {
    const empty = { ...feed, driverId: 5, url: '' }
    expect(videoFeedOf([feed, empty], 123456)).toBe(feed)
    expect(videoFeedOf([feed, empty], 5)).toBeNull()
    expect(videoFeedOf([feed, empty], null)).toBeNull()
  })
})

describe('isEmbeddingBlocked', () => {
  it('reads X-Frame-Options', () => {
    expect(isEmbeddingBlocked('SAMEORIGIN', null)).toBe(true)
    expect(isEmbeddingBlocked('deny', null)).toBe(true)
    expect(isEmbeddingBlocked(null, null)).toBe(false)
  })

  it('prefers frame-ancestors', () => {
    expect(isEmbeddingBlocked('DENY', "default-src 'self'; frame-ancestors *")).toBe(false)
    expect(isEmbeddingBlocked(null, "frame-ancestors 'self' https://example.com")).toBe(true)
    expect(isEmbeddingBlocked(null, "frame-ancestors 'none'")).toBe(true)
    expect(isEmbeddingBlocked(null, "default-src 'self'")).toBe(false)
  })
})
