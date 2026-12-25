import { useEffect, useState } from 'react'
import { DIRECTOR_SETTING_RANGES, EVENT_MODES, type DirectorSettings } from '../../../shared/director'
import { messages } from '../../../shared/messages'
import { buttonScenes, formatSceneList, parseSceneList, type ObsStatus } from '../../../shared/obs'
import { Dropdown, type DropdownOption } from '../../control/src/Dropdown'
import { NumberInput, ToggleSwitch } from '../../control/src/Elements'
import { Field } from './Panel'

const m = messages.director
const api = window.overlayApi

interface ObsControlsProps {
  status: ObsStatus
  settings: DirectorSettings['obs']
  onChange: (patch: Partial<DirectorSettings['obs']>) => void
}

// Choice with "off", the button scenes first. Keeps a saved name that OBS does not list right now.
function sceneOptions(names: string[], selected: string, first: string[] = [], emptyLabel: string = m.obsNone): DropdownOption[] {
  const list = selected && !names.includes(selected) ? [...names, selected] : names
  const option = (name: string): DropdownOption => ({ value: name, label: name })
  const rest = list.filter((name) => !first.includes(name))
  if (first.length === 0 || rest.length === 0) return [{ value: '', label: emptyLabel }, ...list.map(option)]
  return [
    { value: '', label: emptyLabel },
    ...first.map(option),
    { value: '\n', label: '──────────', disabled: true },
    ...rest.map(option)
  ]
}

function ButtonChoice({ scenes, setting, onChange }: { scenes: string[]; setting: string; onChange: (value: string) => void }) {
  const chosen = new Set(parseSceneList(setting))
  const all = chosen.size === 0
  const toggle = (scene: string, on: boolean) => {
    const next = all ? new Set(scenes) : new Set(chosen)
    if (on) next.add(scene)
    else next.delete(scene)
    onChange(formatSceneList(scenes.filter((name) => next.has(name))))
  }
  return (
    <>
      <div className="director-monitor-row">
        <span className="hint">{m.obsButtonsHint}</span>
        {!all && (
          <button type="button" className="director-small-btn" onClick={() => onChange('')}>
            {m.obsButtonsAll}
          </button>
        )}
      </div>
      <div className="director-obs-choice">
        {scenes.map((scene) => (
          <label key={scene}>
            <input type="checkbox" checked={all || chosen.has(scene)} onChange={(event) => toggle(scene, event.target.checked)} />
            {scene}
          </label>
        ))}
      </div>
    </>
  )
}

function Connection({ status }: { status: ObsStatus }) {
  const [host, setHost] = useState(status.host)
  const [port, setPort] = useState(status.port)
  const [password, setPassword] = useState('')
  useEffect(() => {
    setHost(status.host)
    setPort(status.port)
  }, [status.host, status.port])
  const save = (enabled: boolean, newPassword: string | null) => {
    void api.director.obs.setConnection({ enabled, host, port, password: newPassword })
    setPassword('')
  }
  return (
    <>
      <ToggleSwitch label={m.obsEnabled} checked={status.enabled} onChange={(enabled) => save(enabled, null)} />
      <Field label={m.obsHost}>
        <input type="text" className="director-obs-input" value={host} onChange={(event) => setHost(event.target.value)} />
      </Field>
      <Field label={m.obsPort}>
        <NumberInput value={port} min={1} max={65535} onChange={setPort} />
      </Field>
      <Field label={m.obsPassword}>
        <input
          type="password"
          className="director-obs-input"
          value={password}
          placeholder={status.hasPassword ? m.obsPasswordSaved : m.obsPasswordNone}
          onChange={(event) => setPassword(event.target.value)}
        />
      </Field>
      <div className="director-monitor-row">
        <button type="button" className="director-small-btn" onClick={() => save(status.enabled, password === '' ? null : password)}>
          {m.obsSave}
        </button>
        {status.hasPassword && (
          <button type="button" className="director-small-btn" onClick={() => save(status.enabled, '')}>
            {m.obsRemovePassword}
          </button>
        )}
      </div>
    </>
  )
}

export function ObsControls({ status, settings, onChange }: ObsControlsProps) {
  const [error, setError] = useState<string | null>(null)
  const [choosing, setChoosing] = useState(false)
  const connected = status.state === 'connected'
  const buttons = buttonScenes(status.scenes, settings.obsButtonScenes)
  const first = settings.obsButtonScenes === '' ? [] : buttons
  const switchTo = (scene: string) => api.director.obs.setScene(scene).then(setError)
  return (
    <div className="director-fields">
      <div className="director-monitor-row">
        <span className={`status ${connected ? 'ok' : 'off'}`}>
          <span className="status-dot" />
          {m.obsStates[status.state]}
        </span>
        {connected && status.streaming && <span className="director-obs-live">{m.obsStreaming}</span>}
        {connected && status.recording && <span className="director-obs-live">{m.obsRecording}</span>}
        {connected && (
          <button type="button" className="director-small-btn director-obs-choose" onClick={() => setChoosing(!choosing)}>
            {choosing ? m.obsButtonsDone : m.obsButtonsChoose}
          </button>
        )}
      </div>
      {status.error && status.state !== 'connected' && <span className="hint">{status.error}</span>}

      {connected && (
        <div className="director-obs-scenes">
          {buttons.map((scene) => (
            <button
              key={scene}
              type="button"
              className={`director-small-btn ${scene === status.currentScene ? 'active' : ''} ${
                status.resultSuggested && scene === settings.obsResultScene ? 'suggested' : ''
              }`}
              onClick={() => switchTo(scene)}
            >
              {scene}
            </button>
          ))}
        </div>
      )}
      {connected && choosing && (
        <ButtonChoice
          scenes={status.scenes}
          setting={settings.obsButtonScenes}
          onChange={(obsButtonScenes) => onChange({ obsButtonScenes })}
        />
      )}
      {status.resultSuggested && (
        <div className="director-monitor-row">
          <span className="hint">{m.obsResultSuggested}</span>
          <button type="button" className="director-small-btn" onClick={() => api.director.obs.dismissResult()}>
            {m.obsDismiss}
          </button>
        </div>
      )}
      {error && <span className="hint">{error}</span>}

      <span className="director-subheading">{m.obsAutomation}</span>
      <Field label={m.obsReplayScene}>
        <Dropdown
          ariaLabel={m.obsReplayScene}
          value={settings.obsReplayScene}
          options={sceneOptions(status.scenes, settings.obsReplayScene, first)}
          onChange={(obsReplayScene) => onChange({ obsReplayScene })}
        />
      </Field>
      <Field label={m.obsReplayTransition}>
        <Dropdown
          ariaLabel={m.obsReplayTransition}
          value={settings.obsReplayTransition}
          options={sceneOptions(status.transitions, settings.obsReplayTransition)}
          onChange={(obsReplayTransition) => onChange({ obsReplayTransition })}
        />
      </Field>
      <Field label={m.obsDrivingScene}>
        <Dropdown
          ariaLabel={m.obsDrivingScene}
          value={settings.obsDrivingScene}
          options={sceneOptions(status.scenes, settings.obsDrivingScene, first)}
          onChange={(obsDrivingScene) => onChange({ obsDrivingScene })}
        />
      </Field>
      {settings.obsDrivingScene && (
        <Field label={m.obsAfterDrivingScene}>
          <Dropdown
            ariaLabel={m.obsAfterDrivingScene}
            value={settings.obsAfterDrivingScene}
            options={sceneOptions(status.scenes, settings.obsAfterDrivingScene, first, m.obsPreviousScene)}
            onChange={(obsAfterDrivingScene) => onChange({ obsAfterDrivingScene })}
          />
        </Field>
      )}
      <Field label={m.obsResultScene}>
        <Dropdown
          ariaLabel={m.obsResultScene}
          value={settings.obsResultScene}
          options={sceneOptions(status.scenes, settings.obsResultScene, first)}
          onChange={(obsResultScene) => onChange({ obsResultScene })}
        />
      </Field>
      <Field label={m.obsResultMode}>
        <Dropdown
          ariaLabel={m.obsResultMode}
          value={settings.obsResultMode}
          options={EVENT_MODES.map((mode) => ({ value: mode, label: m.eventModes[mode] }))}
          onChange={(mode) => onChange({ obsResultMode: mode as DirectorSettings['obs']['obsResultMode'] })}
        />
      </Field>
      <Field label={m.obsResultDelay}>
        <NumberInput
          value={settings.obsResultDelaySec}
          range={DIRECTOR_SETTING_RANGES.obsResultDelaySec}
          onChange={(obsResultDelaySec) => onChange({ obsResultDelaySec })}
        />
      </Field>

      <span className="director-subheading">{m.obsConnection}</span>
      <Connection status={status} />
    </div>
  )
}
