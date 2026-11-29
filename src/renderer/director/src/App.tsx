import { useEffect, useState } from 'react'
import { Eye, EyeOff, Star } from 'lucide-react'
import type { ConnectionStatus, PresetState, SimulatorId } from '../../../shared/types'
import {
  inactiveDirectorState,
  type BattlePair,
  type DirectorClassConfig,
  type DirectorEvent,
  type DirectorFrame,
  type DirectorSettings,
  type DirectorState
} from '../../../shared/director'
import { messages } from '../../../shared/messages'
import { PresetPicker } from '../../control/src/PresetPicker'
import { Dropdown } from '../../control/src/Dropdown'
import { Panel } from './Panel'
import { GraphicsGrid } from './GraphicsGrid'
import { ScenesList } from './ScenesList'
import { DriverList } from './DriverList'
import { BattleMonitor } from './BattleMonitor'
import { DriverGapsMonitor } from './DriverGapsMonitor'
import { LowerThirdControls } from './LowerThirdControls'
import { TowerControls } from './TowerControls'
import { ClassesControls } from './ClassesControls'
import { FavoriteControls } from './FavoriteControls'
import { EventLog } from './EventLog'
import { ApiInfo } from './ApiInfo'

const m = messages.director
const mControl = messages.control

export default function App() {
  const api = window.overlayApi
  const [state, setState] = useState<DirectorState>(inactiveDirectorState())
  const [connection, setConnection] = useState<ConnectionStatus>({ connected: false, needsSetup: false })
  const [simulator, setSimulator] = useState<SimulatorId | null>(null)
  const [presets, setPresets] = useState<PresetState | null>(null)
  const [frame, setFrame] = useState<DirectorFrame | null>(null)
  const [settings, setSettings] = useState<DirectorSettings | null>(null)
  const [events, setEvents] = useState<DirectorEvent[]>([])
  const [classConfig, setClassConfig] = useState<DirectorClassConfig | null>(null)
  // First pick of a new battle pair, until the second car is chosen.
  const [pendingBattle, setPendingBattle] = useState<BattlePair | null>(null)

  useEffect(() => {
    api.director.getState().then(setState)
    api.director.getSettings().then(setSettings)
    api.director.getEvents().then(setEvents)
    api.director.getClasses().then(setClassConfig)
    api.director.presets.get().then(setPresets)
    api.getConnectionStatus().then(setConnection)
    api.getConfig().then((config) => setSimulator(config.simulator))
    const unsubscribe = [
      api.director.onState(setState),
      api.director.onFrame(setFrame),
      api.director.onSettings(setSettings),
      api.director.onEvents(setEvents),
      api.director.onClasses(setClassConfig),
      api.director.presets.onState(setPresets),
      api.onConnectionStatus(setConnection),
      api.onConfigUpdated((config) => setSimulator(config.simulator))
    ]
    const refreshPresets = () => api.director.presets.refresh()
    window.addEventListener('focus', refreshPresets)
    return () => {
      unsubscribe.forEach((unsub) => unsub())
      window.removeEventListener('focus', refreshPresets)
    }
  }, [api])

  // Picking the car of the other slot swaps both.
  const selectBattleCar = (slot: 'a' | 'b', carIdx: number) => {
    const current = pendingBattle ?? state.battle ?? { aCarIdx: -1, bCarIdx: -1 }
    const own = slot === 'a' ? current.aCarIdx : current.bCarIdx
    const other = slot === 'a' ? current.bCarIdx : current.aCarIdx
    const otherCar = other === carIdx ? own : other
    const next = slot === 'a' ? { aCarIdx: carIdx, bCarIdx: otherCar } : { aCarIdx: otherCar, bCarIdx: carIdx }
    if (next.aCarIdx < 0 || next.bCarIdx < 0) {
      setPendingBattle(next)
      return
    }
    setPendingBattle(null)
    void api.director.setBattle(next)
  }

  const changeClasses = (config: DirectorClassConfig) => {
    setClassConfig(config)
    void api.director.setClasses(config).then(setClassConfig)
  }

  const toggle = (current: number | null, carIdx: number) => (carIdx === current ? null : carIdx)
  const simName = simulator ? mControl.simulators[simulator].name : ''
  const camera = frame?.camera && frame.camera.groups.length > 0 ? frame.camera : null
  const cameraLocked = frame?.isDriving === true
  const favoriteCar = frame?.cars.find((car) => car.carIdx === state.favoriteCarIdx)
  const focusCamera = camera && !cameraLocked ? (carIdx: number) => api.director.focusCamera(carIdx) : undefined

  return (
    <div className="app">
      <div className="app-content">
        <header className="director-topbar">
          <h1>{m.title}</h1>
          {simulator && (
            <span className={`status ${connection.connected ? 'ok' : 'off'}`}>
              {connection.connected ? mControl.connected(simName) : mControl.disconnected(simName)}
            </span>
          )}
          {presets && (
            <div className="director-topbar-preset">
              <PresetPicker api={api.director.presets} state={presets} kind="director" />
            </div>
          )}
          {favoriteCar && (
            <button
              type="button"
              className="director-overlays-btn"
              title={m.favoriteCamera}
              disabled={!focusCamera}
              onClick={() => focusCamera?.(favoriteCar.carIdx)}
            >
              <Star className="director-favorite-star" />
              {favoriteCar.code}
            </button>
          )}
          <button
            type="button"
            className="director-overlays-btn"
            title={m.overlaysHint}
            disabled={!state.active}
            onClick={() => api.director.setOverlaysHidden(!state.overlaysHidden)}
          >
            {state.overlaysHidden ? <Eye /> : <EyeOff />}
            {state.overlaysHidden ? m.showOverlays : m.hideOverlays}
          </button>
        </header>

        <Panel title={m.graphicsHeading} info={m.graphicsHint} className="director-panel-wide">
          <GraphicsGrid state={state} settings={settings} />
        </Panel>

        <Panel title={m.scenesHeading} info={m.scenesHint} className="director-panel-wide">
          <ScenesList settings={settings} />
        </Panel>

        <div className="director-layout">
          <div className="director-column">
            <Panel
              title={m.driversHeading}
              info={m.cameraHint}
              actions={
                camera && (
                  <Dropdown
                    ariaLabel={m.cameraGroup}
                    disabled={cameraLocked}
                    className="director-camera-group"
                    value={String(camera.groupId)}
                    options={camera.groups.map((group) => ({ value: String(group.id), label: group.name }))}
                    onChange={(groupId) => api.director.focusCamera(camera.carIdx, Number(groupId))}
                  />
                )
              }
            >
              {cameraLocked && <p className="hint director-warning">{m.cameraLockedHint}</p>}
              <DriverList
                frame={frame}
                battle={pendingBattle ?? state.battle}
                onBattle={selectBattleCar}
                focusCarIdx={state.focusCarIdx}
                onFocus={(carIdx) => api.director.setFocusCar(toggle(state.focusCarIdx, carIdx))}
                lowerThirdCarIdx={state.lowerThirdCarIdx}
                onLowerThird={(carIdx) => api.director.setLowerThirdCar(toggle(state.lowerThirdCarIdx, carIdx))}
                favoriteCarIdx={state.favoriteCarIdx}
                onFavorite={(carIdx) => api.director.setFavoriteCar(toggle(state.favoriteCarIdx, carIdx))}
                onSelect={focusCamera}
              />
            </Panel>
          </div>

          <div className="director-column">
            <Panel title={m.battleHeading}>
              <BattleMonitor
                pair={state.battle}
                frame={frame}
                settings={settings}
                onClear={() => {
                  setPendingBattle(null)
                  void api.director.setBattle(null)
                }}
                onTrendLaps={(trendLaps) => api.director.setSettings('battle', { trendLaps })}
                onLapCount={(lapCount) => api.director.setSettings('lapTimes', { lapCount })}
                trendVisible={state.battleTrendVisible}
                onTrendVisible={(visible) => api.director.setBattleTrendVisible(visible)}
              />
            </Panel>

            <Panel title={m.gapsHeading}>
              <DriverGapsMonitor
                focusCarIdx={state.focusCarIdx}
                frame={frame}
                onClear={() => api.director.setFocusCar(null)}
                trendVisible={state.gapsTrendVisible}
                onTrendVisible={(visible) => api.director.setGapsTrendVisible(visible)}
              />
            </Panel>

            {settings && (
              <>
                <div className="director-pair">
                  <Panel title={m.towerHeading}>
                    <TowerControls
                      settings={settings.tower}
                      frame={frame}
                      classId={state.towerClassId}
                      onClass={(classId) => api.director.setTowerClass(classId)}
                      onChange={(patch) => api.director.setSettings('tower', patch)}
                    />
                  </Panel>
                  <Panel title={m.lowerThirdHeading} info={m.lowerThirdHint}>
                    <LowerThirdControls
                      settings={settings.lowerThird}
                      frame={frame}
                      carIdx={state.lowerThirdCarIdx}
                      onClear={() => api.director.setLowerThirdCar(null)}
                      onChange={(patch) => api.director.setSettings('lowerThird', patch)}
                    />
                  </Panel>
                </div>

                <Panel title={m.favoriteHeading} info={m.favoriteHint}>
                  <FavoriteControls
                    settings={settings.favorite}
                    frame={frame}
                    carIdx={state.favoriteCarIdx}
                    onCamera={focusCamera}
                    onClear={() => api.director.setFavoriteCar(null)}
                    onChange={(patch) => api.director.setSettings('favorite', patch)}
                  />
                </Panel>

                {classConfig && (
                  <Panel
                    title={m.classesHeading}
                    info={m.classesHint}
                    actions={
                      classConfig.order.length > 0 && (
                        <button
                          type="button"
                          className="director-small-btn"
                          onClick={() => changeClasses({ ...classConfig, order: [] })}
                        >
                          {m.classesResetOrder}
                        </button>
                      )
                    }
                  >
                    <ClassesControls classes={frame?.classes ?? []} config={classConfig} onChange={changeClasses} />
                  </Panel>
                )}

                <Panel
                  title={m.eventsHeading}
                  info={m.eventsHint}
                  actions={
                    events.length > 0 && (
                      <button type="button" className="director-small-btn" onClick={() => api.director.clearEvents()}>
                        {m.eventsClear}
                      </button>
                    )
                  }
                >
                  <EventLog
                    log={events}
                    settings={settings.events}
                    bannerOnAir={state.onAir.banner}
                    multiclass={(frame?.classes.length ?? 0) > 1}
                    onShow={(id) => api.director.showEvent(id)}
                    onCamera={focusCamera}
                    onChange={(patch) => api.director.setSettings('events', patch)}
                  />
                </Panel>
              </>
            )}

            <Panel title={m.apiHeading} info={m.apiHint}>
              <ApiInfo onCopy={(text) => void api.copyToClipboard(text)} />
            </Panel>
          </div>
        </div>
      </div>

      <footer className="app-footer">
        <span className="hint">{m.closeHint}</span>
      </footer>
    </div>
  )
}
