import { describe, expect, it } from 'vitest'
import { isHttpsUrl, isNewsImageUrl, isRepoUrl } from './links'

describe('isRepoUrl', () => {
  it('accepts only pages of our own repo', () => {
    expect(isRepoUrl('https://github.com/hyleon-dev/yairo/releases/tag/v1.0.0')).toBe(true)
    expect(isRepoUrl('https://github.com/hyleon-dev/yairo/../../evil-user/malware/releases')).toBe(false)
    expect(isRepoUrl('https://github.com/hyleon-dev/yairo/%2e%2e/%2e%2e/evil-user/malware')).toBe(false)
    expect(isRepoUrl('https://github.com/hyleon-dev/yairo-fake/releases')).toBe(false)
    expect(isRepoUrl('https://github.com@evil.example/hyleon-dev/yairo/')).toBe(false)
    expect(isRepoUrl('http://github.com/hyleon-dev/yairo/releases')).toBe(false)
    expect(isRepoUrl(undefined)).toBe(false)
  })
})

describe('isHttpsUrl', () => {
  it('rejects other schemes and broken addresses', () => {
    expect(isHttpsUrl('https://example.com/')).toBe(true)
    expect(isHttpsUrl('file:///C:/Windows')).toBe(false)
    expect(isHttpsUrl('https://')).toBe(false)
  })
})

describe('isNewsImageUrl', () => {
  it('accepts only images on GitHub', () => {
    expect(isNewsImageUrl('https://raw.githubusercontent.com/hyleon-dev/yairo/news/img/lmu.png')).toBe(true)
    expect(isNewsImageUrl('https://tracker.example/pixel.png')).toBe(false)
    expect(isNewsImageUrl('https://githubusercontent.com.evil.example/a.png')).toBe(false)
  })
})
