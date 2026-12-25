import type { DirectorSettings } from '../../shared/director'

export type ObsAction =
  | { type: 'scene'; scene: string; transition: string | null }
  | { type: 'suggestResult'; on: boolean }

export interface ObsTriggerInput {
  sessionKey: string
  isReplay: boolean
  isDriving: boolean
  // Race over: chequered flag or cooldown.
  finished: boolean
  nowMs: number
  // null while OBS is not connected.
  currentScene: string | null
}

// OBS reports a requested scene a moment later, until then the request counts.
const REQUEST_PENDING_MS = 3000

// When the director switches OBS scenes: replay scene while a replay runs, driving scene while the user drives,
// result scene after the flag.
export class ObsTriggers {
  private wasReplay = false
  // Scene before the replay, null when the director did not switch.
  private returnScene: string | null = null
  private stintDue = false
  // Running stint of the user. returnScene is null when the driving scene was already on air.
  private stint: { scene: string; returnScene: string | null } | null = null
  private wasDriving = false
  private requested: { scene: string; from: string; atMs: number } | null = null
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

    let onAir = this.sceneOnAir(input)
    // Only the last switch of a frame goes out.
    let target: { scene: string; transition: string | null } | null = null
    const switchTo = (scene: string, transition: string | null): void => {
      target = { scene, transition }
      onAir = scene
    }

    if (!input.isDriving && this.stint && onAir !== null) {
      const next = settings.obsAfterDrivingScene || this.stint.returnScene
      // Switched by hand during the stint: keep it.
      if (next && onAir === this.stint.scene) switchTo(next, null)
      this.stint = null
    }

    const replayScene = settings.obsReplayScene
    const transition = settings.obsReplayTransition || null
    const isReplay = input.isReplay && !input.isDriving
    if (isReplay && !this.wasReplay && replayScene && onAir !== null && onAir !== replayScene) {
      this.returnScene = onAir
      switchTo(replayScene, transition)
    }
    if (!isReplay && this.wasReplay && this.returnScene !== null) {
      // The director switched the scene in OBS itself in the meantime: keep it.
      if (onAir === replayScene) switchTo(this.returnScene, transition)
      this.returnScene = null
    }
    this.wasReplay = isReplay

    if (!input.isDriving) this.stintDue = false
    else if (!this.wasDriving) this.stintDue = this.stint === null
    this.wasDriving = input.isDriving
    // Stays due until OBS is connected.
    if (this.stintDue && onAir !== null) {
      this.stintDue = false
      const drivingScene = settings.obsDrivingScene
      if (drivingScene) {
        this.stint = { scene: drivingScene, returnScene: onAir === drivingScene ? null : onAir }
        if (onAir !== drivingScene) switchTo(drivingScene, null)
      }
    }

    if (input.finished && !this.resultDone && this.resultDueAtMs === null) {
      this.resultDueAtMs = input.nowMs + settings.obsResultDelaySec * 1000
    }
    if (this.resultDueAtMs !== null && input.nowMs >= this.resultDueAtMs) {
      this.resultDueAtMs = null
      this.resultDone = true
      if (settings.obsResultScene && settings.obsResultMode === 'auto') {
        switchTo(settings.obsResultScene, null)
      } else if (settings.obsResultScene && settings.obsResultMode === 'suggest') {
        actions.push(this.suggest(true))
      }
    }
    if (target) actions.push(this.request(target, input))
    // Suggestion done once the result scene is on air, however it got there.
    if (this.suggested && input.currentScene === settings.obsResultScene) actions.push(this.suggest(false))
    return actions
  }

  dismissSuggestion(): ObsAction[] {
    return this.suggested ? [this.suggest(false)] : []
  }

  private sceneOnAir({ currentScene, nowMs }: ObsTriggerInput): string | null {
    const { requested } = this
    if (requested && currentScene === requested.from && nowMs - requested.atMs < REQUEST_PENDING_MS) return requested.scene
    this.requested = null
    return currentScene
  }

  private request(target: { scene: string; transition: string | null }, { currentScene, nowMs }: ObsTriggerInput): ObsAction {
    this.requested = currentScene === null ? null : { scene: target.scene, from: currentScene, atMs: nowMs }
    return { type: 'scene', ...target }
  }

  private suggest(on: boolean): ObsAction {
    this.suggested = on
    return { type: 'suggestResult', on }
  }
}
