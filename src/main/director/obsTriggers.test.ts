import { describe, expect, it } from 'vitest'
import { DEFAULT_DIRECTOR_SETTINGS, type DirectorSettings } from '../../shared/director'
import { ObsTriggers, type ObsTriggerInput } from './obsTriggers'

const settings: DirectorSettings['obs'] = {
  ...DEFAULT_DIRECTOR_SETTINGS.obs,
  obsReplayScene: 'Replay',
  obsReplayTransition: 'Stinger',
  obsResultScene: 'Results'
}

function input(extra: Partial<ObsTriggerInput>): ObsTriggerInput {
  return { sessionKey: 's1', isReplay: false, isDriving: false, finished: false, nowMs: 0, currentScene: 'Race', ...extra }
}

describe('ObsTriggers', () => {
  it('switches to the replay scene and back', () => {
    const triggers = new ObsTriggers()
    expect(triggers.update(input({}), settings)).toEqual([])
    expect(triggers.update(input({ isReplay: true }), settings)).toEqual([{ type: 'scene', scene: 'Replay', transition: 'Stinger' }])
    expect(triggers.update(input({ isReplay: true, currentScene: 'Replay' }), settings)).toEqual([])
    expect(triggers.update(input({ currentScene: 'Replay' }), settings)).toEqual([{ type: 'scene', scene: 'Race', transition: 'Stinger' }])
  })

  it('does not switch back when OBS was switched by hand during the replay', () => {
    const triggers = new ObsTriggers()
    triggers.update(input({}), settings)
    triggers.update(input({ isReplay: true }), settings)
    expect(triggers.update(input({ currentScene: 'Onboard' }), settings)).toEqual([])
  })

  it('does nothing without a replay scene or without OBS', () => {
    const triggers = new ObsTriggers()
    triggers.update(input({}), settings)
    expect(triggers.update(input({ isReplay: true }), { ...settings, obsReplayScene: '' })).toEqual([])
    const offline = new ObsTriggers()
    offline.update(input({ currentScene: null }), settings)
    expect(offline.update(input({ isReplay: true, currentScene: null }), settings)).toEqual([])
  })

  describe('driving scene', () => {
    const driving = { ...settings, obsDrivingScene: 'Driving' }
    const scene = (name: string, transition: string | null = null) => [{ type: 'scene', scene: name, transition }]

    it('switches when the stint starts and back to the previous scene afterwards', () => {
      const triggers = new ObsTriggers()
      expect(triggers.update(input({}), driving)).toEqual([])
      expect(triggers.update(input({ isDriving: true }), driving)).toEqual(scene('Driving'))
      expect(triggers.update(input({ isDriving: true, currentScene: 'Driving' }), driving)).toEqual([])
      expect(triggers.update(input({ currentScene: 'Driving' }), driving)).toEqual(scene('Race'))
      expect(triggers.update(input({}), driving)).toEqual([])
    })

    it('switches to the scene after the stint, also when the driving scene was already on air', () => {
      const after = { ...driving, obsAfterDrivingScene: 'TV Director' }
      const triggers = new ObsTriggers()
      expect(triggers.update(input({ isDriving: true, currentScene: 'Driving' }), after)).toEqual([])
      expect(triggers.update(input({ currentScene: 'Driving' }), after)).toEqual(scene('TV Director'))
    })

    it('keeps a scene switched by hand during the stint', () => {
      const triggers = new ObsTriggers()
      triggers.update(input({ isDriving: true }), driving)
      triggers.update(input({ isDriving: true, currentScene: 'Driving' }), driving)
      expect(triggers.update(input({ isDriving: true, currentScene: 'Break' }), driving)).toEqual([])
      expect(triggers.update(input({ currentScene: 'Break' }), { ...driving, obsAfterDrivingScene: 'TV Director' })).toEqual([])
    })

    it('does nothing without a driving scene', () => {
      const after = { ...settings, obsAfterDrivingScene: 'TV Director' }
      const triggers = new ObsTriggers()
      expect(triggers.update(input({ isDriving: true }), after)).toEqual([])
      expect(triggers.update(input({}), after)).toEqual([])
    })

    it('catches up when OBS connects during or after the stint', () => {
      const triggers = new ObsTriggers()
      expect(triggers.update(input({ isDriving: true, currentScene: null }), driving)).toEqual([])
      expect(triggers.update(input({ isDriving: true }), driving)).toEqual(scene('Driving'))
      expect(triggers.update(input({ currentScene: null }), driving)).toEqual([])
      expect(triggers.update(input({ currentScene: 'Driving' }), driving)).toEqual(scene('Race'))
    })

    it('goes back to the scene before the replay when the stint starts out of a replay', () => {
      const triggers = new ObsTriggers()
      triggers.update(input({ isReplay: true }), driving)
      triggers.update(input({ isReplay: true, currentScene: 'Replay' }), driving)
      expect(triggers.update(input({ isReplay: true, isDriving: true, currentScene: 'Replay' }), driving)).toEqual(scene('Driving'))
      expect(triggers.update(input({ currentScene: 'Driving' }), driving)).toEqual(scene('Race'))
    })

    it('knows a requested scene before OBS reports it', () => {
      const triggers = new ObsTriggers()
      triggers.update(input({ isReplay: true }), driving)
      triggers.update(input({ isReplay: true, currentScene: 'Replay' }), driving)
      expect(triggers.update(input({ currentScene: 'Replay' }), driving)).toEqual(scene('Race', 'Stinger'))
      expect(triggers.update(input({ isDriving: true, currentScene: 'Replay' }), driving)).toEqual(scene('Driving'))
      expect(triggers.update(input({ currentScene: 'Driving' }), driving)).toEqual(scene('Race'))
    })

    it('returns from a replay started right after the stint to the scene after the stint', () => {
      const triggers = new ObsTriggers()
      triggers.update(input({ isDriving: true }), driving)
      triggers.update(input({ isDriving: true, currentScene: 'Driving' }), driving)
      expect(triggers.update(input({ isReplay: true, currentScene: 'Driving' }), driving)).toEqual(scene('Replay', 'Stinger'))
      expect(triggers.update(input({ currentScene: 'Replay' }), driving)).toEqual(scene('Race', 'Stinger'))
    })
  })

  it('switches to the result scene once, after the delay', () => {
    const auto = { ...settings, obsResultMode: 'auto' as const, obsResultDelaySec: 10 }
    const triggers = new ObsTriggers()
    expect(triggers.update(input({ finished: true, nowMs: 1000 }), auto)).toEqual([])
    expect(triggers.update(input({ finished: true, nowMs: 10_999 }), auto)).toEqual([])
    expect(triggers.update(input({ finished: true, nowMs: 11_000 }), auto)).toEqual([{ type: 'scene', scene: 'Results', transition: null }])
    expect(triggers.update(input({ finished: true, nowMs: 60_000, currentScene: 'Race' }), auto)).toEqual([])
    // A new session may finish again.
    triggers.update(input({ sessionKey: 's2', finished: true, nowMs: 70_000 }), auto)
    expect(triggers.update(input({ sessionKey: 's2', finished: true, nowMs: 80_000 }), auto)).toHaveLength(1)
  })

  it('suggests the result scene and clears the suggestion when it is on air', () => {
    const triggers = new ObsTriggers()
    triggers.update(input({ finished: true }), settings)
    expect(triggers.update(input({ finished: true, nowMs: 10_000 }), settings)).toEqual([{ type: 'suggestResult', on: true }])
    expect(triggers.update(input({ finished: true, nowMs: 11_000, currentScene: 'Results' }), settings)).toEqual([
      { type: 'suggestResult', on: false }
    ])
    expect(triggers.dismissSuggestion()).toEqual([])
  })

  it('shows nothing in mode off', () => {
    const triggers = new ObsTriggers()
    triggers.update(input({ finished: true }), { ...settings, obsResultMode: 'off' })
    expect(triggers.update(input({ finished: true, nowMs: 20_000 }), { ...settings, obsResultMode: 'off' })).toEqual([])
  })
})
