import { describe, expect, it } from 'vitest'
import { buttonScenes, formatSceneList, parseSceneList } from './obs'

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
