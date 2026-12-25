import type { DirectorFrame, DirectorSettings } from '../../shared/director'
import { DEFAULT_OBS_CONNECTION, type ObsConnectionConfig, type ObsStatus } from '../../shared/obs'
import { ObsClient } from './obsClient'
import { ObsTriggers, type ObsAction } from './obsTriggers'

export interface ObsHost {
  publish(status: ObsStatus): void
  settings(): DirectorSettings['obs']
  loadConnection(): { config: ObsConnectionConfig; password: string }
}

// Back to the transition the director had before, if OBS reports no end of the stinger.
const TRANSITION_RESTORE_MS = 10_000

function names(list: unknown, key: string): string[] {
  return Array.isArray(list) ? list.map((entry) => (entry as Record<string, unknown>)[key]).filter((name): name is string => typeof name === 'string') : []
}

// OBS connection of the TV director. Connected while the director runs and OBS is switched on.
export class ObsService {
  private readonly client: ObsClient
  private readonly triggers = new ObsTriggers()
  private active = false
  private status: ObsStatus = {
    ...DEFAULT_OBS_CONNECTION,
    hasPassword: false,
    state: 'off',
    error: null,
    scenes: [],
    transitions: [],
    currentScene: null,
    streaming: false,
    recording: false,
    resultSuggested: false
  }
  // Automatic switches run one after the other, so the last one wins.
  private switching: Promise<void> = Promise.resolve()
  private restoreTransition: string | null = null
  private restoreTimer: ReturnType<typeof setTimeout> | null = null

  constructor(private readonly host: ObsHost) {
    this.client = new ObsClient({
      onState: (state, error) => {
        this.update(state === 'connected' ? { state, error } : { state, error, currentScene: null, streaming: false, recording: false })
      },
      onIdentified: () => void this.refresh(),
      onEvent: (type, data) => this.handleEvent(type, data)
    })
  }

  getStatus(): ObsStatus {
    return this.status
  }

  setActive(active: boolean): void {
    if (active === this.active) return
    this.active = active
    this.reconnect()
  }

  // After a change of the connection settings.
  reconnect(): void {
    const { config, password } = this.host.loadConnection()
    this.update({ ...config, hasPassword: password !== '' })
    if (this.active && config.enabled) this.client.connect(config.host, config.port, password)
    else this.client.close()
  }

  handleFrame(frame: DirectorFrame): void {
    const { session } = frame
    const actions = this.triggers.update(
      {
        sessionKey: session.sessionKey,
        isReplay: frame.isReplay,
        isDriving: frame.isDriving,
        finished: session.isRace && (session.state === 'checkered' || session.state === 'cooldown'),
        nowMs: Date.now(),
        currentScene: this.status.state === 'connected' ? this.status.currentScene : null
      },
      this.host.settings()
    )
    this.run(actions)
  }

  // Error text if switching cannot work, checked before the request goes out.
  sceneError(scene: string): string | null {
    if (this.status.state !== 'connected') return 'OBS is not connected'
    return this.status.scenes.includes(scene) ? null : `OBS has no scene "${scene}"`
  }

  // Error text, null = switched.
  async setScene(scene: string, transition: string | null = null): Promise<string | null> {
    const sceneError = this.sceneError(scene)
    if (sceneError) return sceneError
    try {
      if (transition && this.status.transitions.includes(transition)) {
        const current = await this.client.request('GetCurrentSceneTransition')
        const previous = typeof current.transitionName === 'string' ? current.transitionName : null
        if (previous !== transition) {
          await this.client.request('SetCurrentSceneTransition', { transitionName: transition })
          this.scheduleRestore(previous)
        }
      }
      await this.client.request('SetCurrentProgramScene', { sceneName: scene })
      return null
    } catch (error) {
      return (error as Error).message
    }
  }

  dismissResult(): void {
    this.run(this.triggers.dismissSuggestion())
  }

  private run(actions: ObsAction[]): void {
    for (const action of actions) {
      if (action.type === 'suggestResult') this.update({ resultSuggested: action.on })
      else
        this.switching = this.switching.then(async () => {
          const error = await this.setScene(action.scene, action.transition)
          if (error) console.warn(`[obs] ${error}`)
        })
    }
  }

  private scheduleRestore(previous: string | null): void {
    if (this.restoreTimer) clearTimeout(this.restoreTimer)
    // A second switch during the stinger keeps the first transition to go back to.
    this.restoreTransition ??= previous
    this.restoreTimer = setTimeout(() => this.restore(), TRANSITION_RESTORE_MS)
  }

  private restore(): void {
    if (this.restoreTimer) clearTimeout(this.restoreTimer)
    this.restoreTimer = null
    const transition = this.restoreTransition
    this.restoreTransition = null
    if (transition) void this.client.request('SetCurrentSceneTransition', { transitionName: transition }).catch(() => {})
  }

  private async refresh(): Promise<void> {
    try {
      const [scenes, transitions, stream, record] = await Promise.all([
        this.client.request('GetSceneList'),
        this.client.request('GetSceneTransitionList'),
        this.client.request('GetStreamStatus'),
        this.client.request('GetRecordStatus')
      ])
      this.update({
        // OBS lists the scenes bottom up.
        scenes: names(scenes.scenes, 'sceneName').reverse(),
        currentScene: typeof scenes.currentProgramSceneName === 'string' ? scenes.currentProgramSceneName : null,
        transitions: names(transitions.transitions, 'transitionName'),
        streaming: stream.outputActive === true,
        recording: record.outputActive === true
      })
    } catch (error) {
      console.warn(`[obs] ${(error as Error).message}`)
    }
  }

  private handleEvent(type: string, data: Record<string, unknown>): void {
    switch (type) {
      case 'CurrentProgramSceneChanged':
        if (typeof data.sceneName === 'string') this.update({ currentScene: data.sceneName })
        return
      case 'SceneListChanged':
      case 'SceneNameChanged':
      case 'SceneCreated':
      case 'SceneRemoved':
      case 'SceneTransitionCreated':
      case 'SceneTransitionRemoved':
        void this.refresh()
        return
      case 'SceneTransitionEnded':
      case 'SceneTransitionVideoEnded':
        if (this.restoreTransition) this.restore()
        return
      case 'StreamStateChanged':
        this.update({ streaming: data.outputActive === true })
        return
      case 'RecordStateChanged':
        this.update({ recording: data.outputActive === true })
    }
  }

  private update(patch: Partial<ObsStatus>): void {
    this.status = { ...this.status, ...patch }
    this.host.publish(this.status)
  }
}
