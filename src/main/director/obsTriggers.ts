import type { DirectorSettings } from '../../shared/director'

export type ObsAction =
  | { type: 'scene'; scene: string; transition: string | null }
  | { type: 'suggestResult'; on: boolean }

export interface ObsTriggerInput {
  sessionKey: string
  isReplay: boolean
  // Race over: chequered flag or cooldown.
  finished: boolean
  nowMs: number
  // null while OBS is not connected.
  currentScene: string | null
}

// When the director switches OBS scenes: replay scene while a replay runs, result scene after the flag.
export class ObsTriggers {
  private wasReplay = false
  // Scene before the replay, null when the director did not switch.
  private returnScene: string | null = null
  private sessionKey: string | null = null
  private resultDueAtMs: number | null = null
  private resultDone = false
  private suggested = false

  update(input: ObsTriggerInput, settings: DirectorSettings['obs']): ObsAction[] {
    const actions: ObsAction[] = []
    if (input.sessionKey !== this.sessionKey) {
      this.sessionKey = input.sessionKey
      this.resultDueAtMs = null
      this.resultDone = false
      if (this.suggested) actions.push(this.suggest(false))
    }

    const replayScene = settings.obsReplayScene
    const transition = settings.obsReplayTransition || null
    if (input.isReplay && !this.wasReplay && replayScene && input.currentScene !== null && input.currentScene !== replayScene) {
      this.returnScene = input.currentScene
      actions.push({ type: 'scene', scene: replayScene, transition })
    }
    if (!input.isReplay && this.wasReplay && this.returnScene !== null) {
      // The director switched the scene in OBS itself in the meantime: keep it.
      if (input.currentScene === replayScene) actions.push({ type: 'scene', scene: this.returnScene, transition })
      this.returnScene = null
    }
    this.wasReplay = input.isReplay

    if (input.finished && !this.resultDone && this.resultDueAtMs === null) {
      this.resultDueAtMs = input.nowMs + settings.obsResultDelaySec * 1000
    }
    if (this.resultDueAtMs !== null && input.nowMs >= this.resultDueAtMs) {
      this.resultDueAtMs = null
      this.resultDone = true
      if (settings.obsResultScene && settings.obsResultMode === 'auto') {
        actions.push({ type: 'scene', scene: settings.obsResultScene, transition: null })
      } else if (settings.obsResultScene && settings.obsResultMode === 'suggest') {
        actions.push(this.suggest(true))
      }
    }
    // Suggestion done once the result scene is on air, however it got there.
    if (this.suggested && input.currentScene === settings.obsResultScene) actions.push(this.suggest(false))
    return actions
  }

  dismissSuggestion(): ObsAction[] {
    return this.suggested ? [this.suggest(false)] : []
  }

  private suggest(on: boolean): ObsAction {
    this.suggested = on
    return { type: 'suggestResult', on }
  }
}
