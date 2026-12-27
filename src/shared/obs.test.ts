import { describe, expect, it } from 'vitest'
import { buttonScenes, formatSceneList, obsUrl, parseSceneList } from './obs'

describe('button scenes', () => {
  const scenes = ['Race', '== OVERLAYS ==', 'Replay', 'Results']

  it('shows all scenes without a choice', () => {
    expect(buttonScenes(scenes, '')).toEqual(scenes)
  })

  it('keeps the OBS order and drops names OBS does not list', () => {
    expect(buttonScenes(scenes, formatSceneList(['Results', 'Gone', 'Race']))).toEqual(['Race', 'Results'])
  })

  it('reads names with spaces and brackets', () => {
    expect(parseSceneList(formatSceneList(['[S] Pause', '[S] iRacing TV Director']))).toEqual(['[S] Pause', '[S] iRacing TV Director'])
  })
})

describe('obsUrl', () => {
  it('accepts host names and IP addresses', () => {
    expect(obsUrl('127.0.0.1', 4455)).toBe('ws://127.0.0.1:4455')
    expect(obsUrl('stream-pc.local', 4455)).toBe('ws://stream-pc.local:4455')
    expect(obsUrl('::1', 4455)).toBe('ws://[::1]:4455')
    expect(obsUrl('[::1]', 4455)).toBe('ws://[::1]:4455')
  })

  it('rejects everything else', () => {
    for (const host of ['my pc', 'pc/path', 'user@pc', 'pc:4455', 'a:b', '']) expect(obsUrl(host, 4455)).toBeNull()
  })
})
