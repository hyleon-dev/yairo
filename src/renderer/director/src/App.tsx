import { useEffect, useState } from 'react'
import { Bookmark, Eye, EyeOff, ListVideo, MonitorOff, MonitorUp, Pause, Radio, Star, X } from 'lucide-react'
import type { ConnectionStatus, PresetState, SimulatorId } from '../../../shared/types'
import {
  inactiveDirectorState,
  SPEED_UNITS,
  type BattlePair,
  type DirectorCarStints,
  type DirectorClassConfig,
  type PitLossConfig,
  type SunCorrectionConfig,
  type TeamDriversConfig,
  type DirectorEvent,
  type DirectorFrame,
  type DirectorSettings,
  type DirectorState,
  type SpeedUnit
} from '../../../shared/director'
import { messages } from '../../../shared/messages'
import type { VideoFeed } from '../../../shared/videoFeeds'
import { PresetPicker } from '../../control/src/PresetPicker'
import { Dropdown } from '../../control/src/Dropdown'
import { ToggleSwitch } from '../../control/src/Elements'
import { availableCameraTargets } from '../../../shared/cameraTargets'
import { replayAvailable } from '../../../shared/directorFormat'
import { Field } from './Panel'
import { Panel } from './Panel'
import { GraphicSources, OnAirList } from './OnAir'
import { ScenesList } from './ScenesList'
import { DriverList } from './DriverList'
import { BattleMonitor } from './BattleMonitor'
import { BattleFinder } from './BattleFinder'
import { DriverGapsMonitor } from './DriverGapsMonitor'
import { LowerThirdControls } from './LowerThirdControls'
import { TowerControls } from './TowerControls'
import { ClassesControls } from './ClassesControls'
import { PitWindowControls } from './PitWindowControls'
import { LiveLapControls } from './LiveLapControls'
import { StintsControls } from './StintsControls'
import { HistoryControls } from './HistoryControls'
import { FavoriteControls } from './FavoriteControls'
import { RivalsControls } from './RivalsControls'
import { ClockControls } from './ClockControls'
import { ObsControls } from './ObsControls'
import { ImagesControls } from './ImagesControls'
import { VideoFeedControls } from './VideoFeedControls'
import { GraphicsLookControls } from './GraphicsLookControls'
import type { ObsStatus } from '../../../shared/obs'
import { EventLog } from './EventLog'
import { ApiInfo } from './ApiInfo'
import { useReplayCountdown } from './useReplayCountdown'

const m = messages.director
const mControl = messages.control

const TABS = ['live', 'graphics', 'setup'] as const
type Tab = (typeof TABS)[number]
const TAB_KEY = 'director.tab'
const tabLabels: Record<Tab, string> = { live: m.tabLive, graphics: m.tabGraphics, setup: m.tabSetup }

export default function App() {
  const api = window.overlayApi
  const [state, setState] = useState<DirectorState>(inactiveDirectorState())
  const [connection, setConnection] = useState<ConnectionStatus>({ connected: false, needsSetup: false, serverFailed: false })
  const [simulator, setSimulator] = useState<SimulatorId | null>(null)
  const [presets, setPresets] = useState<PresetState | null>(null)
  const [frame, setFrame] = useState<DirectorFrame | null>(null)
  const [settings, setSettings] = useState<DirectorSettings | null>(null)
  const [events, setEvents] = useState<DirectorEvent[]>([])
  const [classConfig, setClassConfig] = useState<DirectorClassConfig | null>(null)
  const [pitLoss, setPitLoss] = useState<PitLossConfig>({})
  const [teamDrivers, setTeamDrivers] = useState<TeamDriversConfig>({})
  const [sunCorrection, setSunCorrection] = useState<SunCorrectionConfig>({})
  const [videoFeeds, setVideoFeeds] = useState<VideoFeed[]>([])
  const [obsStatus, setObsStatus] = useState<ObsStatus | null>(null)
  const [stints, setStints] = useState<DirectorCarStints | null>(null)
  // First pick of a new battle pair, until the second car is chosen.
  const [pendingBattle, setPendingBattle] = useState<BattlePair | null>(null)
  const [hiddenRestoredAt, setHiddenRestoredAt] = useState<number | null>(null)
  const [tab, setTab] = useState<Tab>(() => {
    const saved = localStorage.getItem(TAB_KEY)
    return TABS.find((id) => id === saved) ?? 'live'
  })
  const replaySec = useReplayCountdown(state.replay?.endsAtMs ?? null)
  const cameraReturnSec = useReplayCountdown(state.cameraReturnAtMs)

  useEffect(() => {
    api.director.getState().then(setState)
    api.director.getSettings().then(setSettings)
    api.director.getEvents().then(setEvents)
    api.director.getClasses().then(setClassConfig)
    api.director.getPitLoss().then(setPitLoss)
    api.director.getTeamDrivers().then(setTeamDrivers)
    api.director.getSunCorrection().then(setSunCorrection)
    api.director.getVideoFeeds().then(setVideoFeeds)
    api.director.obs.getStatus().then(setObsStatus)
    api.director.getStints().then(setStints)
    api.director.presets.get().then(setPresets)
    api.getConnectionStatus().then(setConnection)
    api.getConfig().then((config) => setSimulator(config.simulator))
    const unsubscribe = [
      api.director.onState(setState),
      api.director.onFrame(setFrame),
      api.director.onSettings(setSettings),
      api.director.onEvents(setEvents),
      api.director.onClasses(setClassConfig),
      api.director.onPitLoss(setPitLoss),
      api.director.onTeamDrivers(setTeamDrivers),
      api.director.onSunCorrection(setSunCorrection),
      api.director.onVideoFeeds(setVideoFeeds),
      api.director.obs.onStatus(setObsStatus),
      api.director.onStints(setStints),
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

  const changeVideoFeeds = (feeds: VideoFeed[]) => {
    setVideoFeeds(feeds)
    void api.director.setVideoFeeds(feeds)
  }

  const changeTab = (next: Tab) => {
    localStorage.setItem(TAB_KEY, next)
    setTab(next)
  }

  const toggle = (current: number | null, carIdx: number) => (carIdx === current ? null : carIdx)
  const simName = simulator ? mControl.simulators[simulator].name : ''
  const camera = frame?.camera && frame.camera.groups.length > 0 ? frame.camera : null
  const cameraLocked = frame?.isDriving === true
  const isGroupListed = camera?.groups.some((group) => group.id === camera.groupId) ?? true
  const activeGroupName = camera?.unlistedGroupName ?? m.cameraUnknown
  const shownGroupId = camera && !isGroupListed ? camera.lastGroupId : camera?.groupId
  const favoriteCar = frame?.cars.find((car) => car.carIdx === state.favoriteCarIdx)
  const focusCamera = camera && !cameraLocked ? (carIdx: number) => api.director.focusCamera(carIdx) : undefined
  const cameraTargets = camera && frame ? availableCameraTargets(frame.sim) : []
  const canReplay = replayAvailable(frame)
  const defaultGroupKey = frame?.sim === 'lmu' ? 'defaultGroupLmu' : 'defaultGroupIracing'
  const defaultGroup = settings?.camera[defaultGroupKey] ?? ''
  const defaultGroupOptions = [
    { value: '', label: m.defaultGroupNone },
    ...(camera?.groups ?? []).map((group) => ({ value: group.name, label: group.name })),
    ...(defaultGroup && !camera?.groups.some((group) => group.name === defaultGroup)
      ? [{ value: defaultGroup, label: defaultGroup }]
      : [])
  ]

  return (
    <div className="app director-app">
      <header className="director-topbar">
        <h1>{m.title}</h1>
        {simulator && (
          <span className={`status ${connection.connected ? 'ok' : 'off'}`}>
            <span className="status-dot" />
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
        {favoriteCar && settings && settings.favorite.cameraReturnSec > 0 && (
          <button
            type="button"
            className={`director-overlays-btn director-camera-hold ${state.cameraHold ? 'active' : ''}`}
            title={m.cameraHoldHint}
            onClick={() => api.director.setCameraHold(!state.cameraHold)}
          >
            <Pause />
            {state.cameraHold
              ? m.cameraHeld
              : state.cameraReturnAtMs !== null
                ? m.cameraReturnIn(cameraReturnSec)
                : m.cameraHold}
          </button>
        )}
        {obsStatus?.resultSuggested && settings?.obs.obsResultScene && (
          <button
            type="button"
            className="director-overlays-btn director-obs-result"
            onClick={() => api.director.obs.setScene(settings.obs.obsResultScene)}
          >
            {m.obsResultButton(settings.obs.obsResultScene)}
          </button>
        )}
        {state.replay ? (
          <button
            type="button"
            className="director-overlays-btn director-replay-live"
            title={m.replayLiveHint}
            onClick={() => api.director.replayLive()}
          >
            <Radio />
            {m.replayLive(replaySec, state.replay.queue.length)}
          </button>
        ) : (
          canReplay && (
            <>
              <button
                type="button"
                className="director-overlays-btn"
                title={m.replayMarkHint}
                disabled={frame.isReplay}
                onClick={() => api.director.mark()}
              >
                <Bookmark />
                {m.replayMark}
              </button>
              {state.highlightIds.length > 0 && (
                <button
                  type="button"
                  className="director-overlays-btn"
                  title={m.replayHighlightsHint}
                  onClick={() => api.director.playHighlights()}
                >
                  <ListVideo />
                  {m.replayHighlights(state.highlightIds.length)}
                </button>
              )}
            </>
          )
        )}
        {frame?.simUiHidden != null && (
          <button
            type="button"
            className="director-overlays-btn"
            title={m.simUiHint}
            disabled={cameraLocked}
            onClick={() => api.director.setSimUiHidden(!frame.simUiHidden)}
          >
            {frame.simUiHidden ? <MonitorUp /> : <MonitorOff />}
            {frame.simUiHidden ? m.simUiShow(simName) : m.simUiHide(simName)}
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

      {state.restoredAt !== null && state.restoredAt !== hiddenRestoredAt && (
        <div className="director-banners">
          <div className="update-banner">
            <span>
              {m.restored(new Date(state.restoredAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }))}
            </span>
            <div className="news-banner-actions">
              <button
                type="button"
                className="update-banner-link"
                title={m.restoredDiscardHint}
                onClick={() => api.director.discardRestored()}
              >
                {m.restoredDiscard}
              </button>
              <button
                type="button"
                className="overlay-in-line-button"
                title={m.restoredDismiss}
                aria-label={m.restoredDismiss}
                onClick={() => setHiddenRestoredAt(state.restoredAt)}
              >
                <X />
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="director-body">
        <OnAirList state={state} />

        <section className="director-side">
          <div className="director-tabs" role="tablist" aria-label={m.title}>
            {TABS.map((id) => (
              <button
                key={id}
                type="button"
                role="tab"
                id={`director-tab-${id}`}
                aria-selected={tab === id}
                aria-controls="director-tabpanel"
                className="director-tab"
                onClick={() => changeTab(id)}
              >
                {tabLabels[id]}
              </button>
            ))}
          </div>

          <div className="director-tabpanel" id="director-tabpanel" role="tabpanel" aria-labelledby={`director-tab-${tab}`}>
            {tab === 'live' && (
              <>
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
                    <Panel title={m.finderHeading} info={m.finderHint}>
                      <BattleFinder
                        frame={frame}
                        settings={settings.battleFinder}
                        onChange={(patch) => api.director.setSettings('battleFinder', patch)}
                        onCamera={focusCamera}
                        battle={state.battle}
                        onBattle={(pair) => {
                          setPendingBattle(null)
                          void api.director.setBattle(pair)
                        }}
                        focusCarIdx={state.focusCarIdx}
                        onFocus={(carIdx) => api.director.setFocusCar(toggle(state.focusCarIdx, carIdx))}
                      />
                    </Panel>

                    <Panel title={m.liveLapHeading} info={m.liveLapHint}>
                      <LiveLapControls
                        frame={frame}
                        settings={settings.liveLap}
                        carIdx={state.liveLapCarIdx}
                        onCar={(carIdx) => api.director.setLiveLapCar(carIdx)}
                        onChange={(patch) => api.director.setSettings('liveLap', patch)}
                      />
                    </Panel>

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
                        frame={frame}
                        settings={settings.events}
                        replaySettings={settings.replay}
                        bannerOnAir={state.onAir.banner}
                        multiclass={(frame?.classes.length ?? 0) > 1}
                        replayEventId={state.replay?.eventId ?? null}
                        highlightIds={state.highlightIds}
                        onShow={(id) => api.director.showEvent(id)}
                        onReplay={(id) => api.director.replayEvents([id])}
                        onHighlight={(id, on) => api.director.setHighlight(id, on)}
                        onCamera={focusCamera}
                        onChange={(patch) => api.director.setSettings('events', patch)}
                        onReplayChange={(patch) => api.director.setSettings('replay', patch)}
                      />
                    </Panel>
                  </>
                )}
              </>
            )}

            {tab === 'graphics' && settings && (
              <>
                <Panel title={m.towerHeading} collapsibleId="tower">
                  <TowerControls
                    settings={settings.tower}
                    frame={frame}
                    classId={state.towerClassId}
                    onClass={(classId) => api.director.setTowerClass(classId)}
                    onChange={(patch) => api.director.setSettings('tower', patch)}
                  />
                </Panel>

                <Panel title={m.lowerThirdHeading} info={m.lowerThirdHint} collapsibleId="lowerThird">
                  <LowerThirdControls
                    settings={settings.lowerThird}
                    frame={frame}
                    carIdx={state.lowerThirdCarIdx}
                    onClear={() => api.director.setLowerThirdCar(null)}
                    onChange={(patch) => api.director.setSettings('lowerThird', patch)}
                  />
                </Panel>

                <Panel title={m.favoriteHeading} info={m.favoriteHint} collapsibleId="favorite">
                  <FavoriteControls
                    settings={settings.favorite}
                    gaps={settings.gaps}
                    frame={frame}
                    carIdx={state.favoriteCarIdx}
                    teamDrivers={teamDrivers}
                    onCamera={focusCamera}
                    onClear={() => api.director.setFavoriteCar(null)}
                    onChange={(patch) => api.director.setSettings('favorite', patch)}
                    onGapsChange={(patch) => api.director.setSettings('gaps', patch)}
                    onTeamDrivers={(carNumber, names) => api.director.setTeamDrivers(carNumber, names).then(setTeamDrivers)}
                  />
                </Panel>

                <Panel title={m.rivalsHeading} info={m.rivalsHint} collapsibleId="rivals">
                  <RivalsControls
                    frame={frame}
                    favoriteCarIdx={state.favoriteCarIdx}
                    rivalCarIdxs={state.rivalCarIdxs}
                    settings={settings.rivals}
                    onRival={(carIdx) => api.director.toggleRival(carIdx)}
                    onClear={() => api.director.clearRivals()}
                    onChange={(patch) => api.director.setSettings('rivals', patch)}
                  />
                </Panel>

                <Panel title={m.clockHeading} info={m.clockHint} collapsibleId="clock">
                  <ClockControls
                    frame={frame}
                    settings={settings.clock}
                    sunCorrection={sunCorrection}
                    onChange={(patch) => api.director.setSettings('clock', patch)}
                    onSunCorrection={(trackId, hours) => api.director.setSunCorrection(trackId, hours).then(setSunCorrection)}
                  />
                </Panel>

                <Panel title={m.trackMapHeading} info={m.trackMapHint} collapsibleId="trackMap">
                  <div className="director-fields">
                    <ToggleSwitch
                      label={m.trackMapArrows}
                      checked={settings.trackMap.directionArrows}
                      onChange={(directionArrows) => api.director.setSettings('trackMap', { directionArrows })}
                    />
                  </div>
                </Panel>

                <Panel title={m.onboardHeading} info={m.onboardHint} collapsibleId="onboard">
                  <div className="director-fields">
                    <Field label={m.onboardSpeedUnit}>
                      <Dropdown
                        ariaLabel={m.onboardSpeedUnit}
                        value={settings.onboard.speedUnit}
                        options={SPEED_UNITS.map((unit) => ({ value: unit, label: m.onboardSpeedUnits[unit] }))}
                        onChange={(value) => api.director.setSettings('onboard', { speedUnit: value as SpeedUnit })}
                      />
                    </Field>
                  </div>
                </Panel>

                <Panel title={m.videoFeedHeading} info={m.videoFeedHint} collapsibleId="videoFeed">
                  <VideoFeedControls
                    frame={frame}
                    simulator={simulator}
                    stints={stints}
                    feeds={videoFeeds}
                    settings={settings.videoFeed}
                    onFeeds={changeVideoFeeds}
                    onChange={(patch) => api.director.setSettings('videoFeed', patch)}
                    onCheck={(url) => api.director.checkVideoFeed(url)}
                    onOpen={(url) => void api.director.openVideoFeed(url)}
                  />
                </Panel>

                {frame?.session.isRace === true && (
                  <Panel title={m.pitWindowHeading} info={m.pitWindowHint} collapsibleId="pitWindow">
                    <PitWindowControls
                      frame={frame}
                      settings={settings.pitWindow}
                      pitLoss={pitLoss}
                      carIdx={state.pitWindowCarIdx}
                      favoriteCarIdx={state.favoriteCarIdx}
                      extraSec={state.pitWindowExtraSec}
                      onCar={(carIdx) => api.director.setPitWindowCar(carIdx)}
                      onExtra={(sec) => api.director.setPitWindowExtra(sec)}
                      onPitLoss={(trackId, simName, sec) => api.director.setPitLoss(trackId, simName, sec).then(setPitLoss)}
                      onChange={(patch) => api.director.setSettings('pitWindow', patch)}
                    />
                  </Panel>
                )}

                {frame?.session.isRace === true && (
                  <Panel title={m.historyHeading} info={m.historyHint} collapsibleId="history">
                    <HistoryControls
                      frame={frame}
                      carIdxs={state.historyCarIdxs}
                      settings={settings.history}
                      onCars={(carIdxs) => api.director.setHistoryCars(carIdxs)}
                      onChange={(patch) => api.director.setSettings('history', patch)}
                    />
                  </Panel>
                )}

                {frame?.session.isRace === true && (
                  <Panel title={m.stintsHeading} info={m.stintsHint} collapsibleId="stints">
                    <StintsControls
                      frame={frame}
                      stints={stints}
                      carIdx={state.stintsCarIdx}
                      favoriteCarIdx={state.favoriteCarIdx}
                      settings={settings.stints}
                      onCar={(carIdx) => api.director.setStintsCar(carIdx)}
                      onChange={(patch) => api.director.setSettings('stints', patch)}
                    />
                  </Panel>
                )}

                {classConfig && (
                  <Panel
                    title={m.classesHeading}
                    info={m.classesHint}
                    collapsibleId="classes"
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
              </>
            )}

            {tab === 'setup' && (
              <>
                {camera && settings && (
                  <Panel title={m.cameraHeading} collapsibleId="camera">
                    <div className="director-fields" title={m.defaultGroupHint}>
                      <Field label={m.defaultGroup}>
                        <Dropdown
                          ariaLabel={m.defaultGroup}
                          className="director-camera-group"
                          value={defaultGroup}
                          options={defaultGroupOptions}
                          onChange={(name) => api.director.setSettings('camera', { [defaultGroupKey]: name })}
                        />
                      </Field>
                    </div>
                  </Panel>
                )}

                {settings?.graphics && (
                  <Panel title={m.lookHeading} info={m.lookHint} collapsibleId="look">
                    <GraphicsLookControls
                      key={presets?.activeId}
                      settings={settings.graphics}
                      onChange={(patch) => api.director.setSettings('graphics', patch)}
                    />
                  </Panel>
                )}

                <Panel title={m.graphicsHeading} info={m.graphicsHint} collapsibleId="sources">
                  <GraphicSources settings={settings} />
                </Panel>

                <Panel title={m.scenesHeading} info={m.scenesHint} collapsibleId="scenes">
                  <ScenesList settings={settings} />
                </Panel>

                {settings && obsStatus && (
                  <Panel title={m.obsHeading} info={m.obsHint} collapsibleId="obs">
                    <ObsControls
                      status={obsStatus}
                      settings={settings.obs}
                      onChange={(patch) => api.director.setSettings('obs', patch)}
                    />
                  </Panel>
                )}

                {settings && (
                  <Panel title={m.imagesHeading} info={m.imagesHint} collapsibleId="images">
                    <ImagesControls
                      frame={frame}
                      settings={settings.images}
                      onChange={(patch) => api.director.setSettings('images', patch)}
                      onOpenFolder={() => void api.director.openImagesFolder()}
                      onClearCache={() => void api.director.clearImages()}
                    />
                  </Panel>
                )}

                <Panel title={m.apiHeading} info={m.apiHint} collapsibleId="api">
                  <ApiInfo onCopy={(text) => void api.copyToClipboard(text)} />
                </Panel>
              </>
            )}
          </div>
        </section>

        <Panel
          title={m.driversHeading}
          info={m.cameraHint}
          className="director-drivers-panel"
          actions={
            camera && (
              <>
                {!isGroupListed && !cameraLocked && camera.lastGroupId >= 0 && (
                  <span className="director-camera-active" title={m.cameraActiveHint}>
                    {m.cameraActive(activeGroupName)}
                  </span>
                )}
                {cameraTargets.map((target) => (
                  <button
                    key={target}
                    type="button"
                    className="director-small-btn director-camera-target"
                    title={m.cameraTargetHints[target]}
                    disabled={cameraLocked}
                    onClick={() => api.director.focusCameraTarget(target)}
                  >
                    {m.cameraTargets[target]}
                  </button>
                ))}
                <Dropdown
                  ariaLabel={m.cameraGroup}
                  disabled={cameraLocked}
                  className="director-camera-group"
                  allowReselect={!isGroupListed}
                  value={String(shownGroupId)}
                  options={[
                    ...(shownGroupId === -1 ? [{ value: '-1', label: activeGroupName, disabled: true }] : []),
                    ...camera.groups.map((group) => ({ value: String(group.id), label: group.name }))
                  ]}
                  onChange={(groupId) => api.director.focusCamera(camera.carIdx, Number(groupId))}
                />
              </>
            )
          }
        >
          {cameraLocked && <p className="hint director-warning">{m.cameraLockedHint}</p>}
          <div className="director-table-scroll">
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
              rivalCarIdxs={state.rivalCarIdxs}
              onRival={(carIdx) => api.director.toggleRival(carIdx)}
              onSelect={focusCamera}
            />
          </div>
        </Panel>
      </div>
      <footer className="app-footer">
        <span className="hint">{m.closeHint}</span>
      </footer>
    </div>
  )
}
