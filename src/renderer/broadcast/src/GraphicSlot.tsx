import { useEffect, useRef, useState, type ReactNode } from 'react'
import { DEFAULT_DIRECTOR_SETTINGS, imageChoice, type BroadcastGraphicId, type DirectorCar, type DirectorFrame, type DirectorSettings } from '../../../shared/director'
import { videoFeedOf } from '../../../shared/videoFeeds'
import { Animated } from './Animated'
import type { DirectorBridge } from './useDirectorBridge'
import { BattleGraphic } from './graphics/BattleGraphic'
import { DriverGapsGraphic } from './graphics/DriverGapsGraphic'
import { TowerGraphic } from './graphics/TowerGraphic'
import { BannerGraphic } from './graphics/BannerGraphic'
import { LowerThirdGraphic } from './graphics/LowerThirdGraphic'
import { ReplayGraphic } from './graphics/ReplayGraphic'
import { IntroGraphic } from './graphics/IntroGraphic'
import { ClassificationGraphic } from './graphics/ClassificationGraphic'
import { CompareGraphic } from './graphics/CompareGraphic'
import { LapsGraphic } from './graphics/LapsGraphic'
import { TrackMapGraphic } from './graphics/TrackMapGraphic'
import { SessionBarGraphic } from './graphics/SessionBarGraphic'
import { CameraCarGraphic } from './graphics/CameraCarGraphic'
import { ClassLeadersGraphic } from './graphics/ClassLeadersGraphic'
import { RaceControlGraphic } from './graphics/RaceControlGraphic'
import { RadioGraphic } from './graphics/RadioGraphic'
import { PitWindowGraphic } from './graphics/PitWindowGraphic'
import { LiveLapGraphic } from './graphics/LiveLapGraphic'
import { OnboardGraphic } from './graphics/OnboardGraphic'
import { StintsGraphic } from './graphics/StintsGraphic'
import { PositionChartGraphic } from './graphics/PositionChartGraphic'
import { StintPaceGraphic } from './graphics/StintPaceGraphic'
import { ConditionsGraphic } from './graphics/ConditionsGraphic'
import { TeamCarGraphic } from './graphics/TeamCarGraphic'
import { RestartGraphic } from './graphics/RestartGraphic'
import { RivalsGraphic } from './graphics/RivalsGraphic'
import { VideoFeedGraphic } from './graphics/VideoFeedGraphic'

// Keeps the speaker shortly after a transmission ends, so short breaks don't flicker.
const RADIO_HOLD_MS = 700

// With "follow camera", the lower third shows for a while after each camera change.
// Going on air counts as a change too.
export function useCameraWindow({ frame, state, settings }: DirectorBridge): boolean {
  const [shown, setShown] = useState(true)
  const cameraCarIdx = frame?.camera?.carIdx ?? -1
  const follow = settings?.lowerThird.followCamera === true
  const showSec = settings?.lowerThird.showSec ?? 0
  const onAir = state.onAir.lowerThird

  useEffect(() => {
    setShown(true)
    if (!follow || showSec <= 0 || !onAir) return
    const timer = setTimeout(() => setShown(false), showSec * 1000)
    return () => clearTimeout(timer)
  }, [cameraCarIdx, follow, showSec, onAir])

  return shown
}

// -1 = nobody speaks.
function useRadioSpeaker(carIdx: number): number {
  const [held, setHeld] = useState(carIdx)
  useEffect(() => {
    if (carIdx >= 0) {
      setHeld(carIdx)
      return
    }
    const timer = setTimeout(() => setHeld(-1), RADIO_HOLD_MS)
    return () => clearTimeout(timer)
  }, [carIdx])
  return carIdx >= 0 ? carIdx : held
}

function lapsToGoFrom(settings: DirectorSettings | null): number | null {
  return settings?.tower.towerLapsToGo ? settings.tower.towerLapsToGoFrom : null
}

// null = nothing to show, even if the graphic is on air.
function renderGraphic(
  id: BroadcastGraphicId,
  { frame, state, settings, events, trackShape, stints, history, videoFeeds }: DirectorBridge,
  cameraWindow: boolean,
  radioCarIdx: number
): ReactNode {
  if (frame?.sync.mode === 'unrecorded' && MOMENT_GRAPHICS.has(id)) return null
  switch (id) {
    case 'lowerThird': {
      const replayCarIdx = state.replay?.lowerThirdCarIdx ?? state.driverChangeCarIdx
      if (!frame || !settings || (!cameraWindow && replayCarIdx === null)) return null
      const carIdx = replayCarIdx ?? (settings.lowerThird.followCamera ? frame.camera?.carIdx : state.lowerThirdCarIdx)
      const car = frame.cars.find((entry) => entry.carIdx === carIdx)
      return car ? (
        // Keyed by car, so a new driver slides in.
        <div key={car.carIdx} className="bc-value-in">
          <LowerThirdGraphic
            car={car}
            multiclass={frame.classes.length > 1}
            isRace={frame.session.isRace}
            images={imageChoice(settings, 'lowerThird')}
            carSlot={imageChoice(settings, 'lowerThird').car && frame.sim === 'iracing'}
          />
        </div>
      ) : null
    }
    case 'compare':
    case 'laps': {
      const pair = frame?.pairLaps
      if (!frame || !pair || pair.length !== 2) return null
      const a = frame.cars.find((car) => car.carIdx === pair[0].carIdx)
      const b = frame.cars.find((car) => car.carIdx === pair[1].carIdx)
      if (!a || !b) return null
      return id === 'compare' ? <CompareGraphic cars={[a, b]} images={imageChoice(settings, 'compare')} /> : (
        <LapsGraphic cars={[a, b]} pair={[pair[0], pair[1]]} lapCount={settings?.lapTimes.lapCount ?? 5} />
      )
    }
    case 'trackmap': {
      if (!frame || frame.cars.length === 0) return null
      const highlighted = [
        state.battle?.aCarIdx,
        state.battle?.bCarIdx,
        frame.camera?.carIdx,
        state.favoriteCarIdx,
        ...state.rivalCarIdxs
      ].filter(
        (carIdx): carIdx is number => carIdx !== undefined && carIdx !== null && carIdx >= 0
      )
      const ghost = settings?.pitWindow.ghostOnMap ? frame.pitWindow : null
      return (
        <TrackMapGraphic
          frame={frame}
          trackShape={trackShape}
          highlighted={highlighted}
          ghost={ghost ?? null}
          directionArrows={settings?.trackMap.directionArrows ?? true}
        />
      )
    }
    case 'intro':
      return frame && frame.session.trackName ? <IntroGraphic frame={frame} /> : null
    case 'classification':
      return frame && frame.cars.length > 0 ? <ClassificationGraphic frame={frame} classId={state.towerClassId} images={imageChoice(settings, 'classification')} /> : null
    case 'replay':
      return frame?.isReplay ? <ReplayGraphic /> : null
    case 'tower':
      return frame && settings && frame.cars.length > 0 ? (
        <TowerGraphic
          frame={frame}
          settings={settings.tower}
          lapsToGoFrom={lapsToGoFrom(settings)}
          mainClassId={state.towerClassId}
          favoriteCarIdx={settings.favorite.towerHighlight ? state.favoriteCarIdx : null}
        />
      ) : null
    case 'banner':
      return state.banner ? <BannerGraphic key={state.banner.id} event={state.banner} /> : null
    case 'battle':
      return frame?.battle ? <BattleGraphic
          battle={frame.battle}
          cars={frame.cars}
          showTrend={state.battleTrendVisible}
          images={imageChoice(settings, 'battle')}
          carSlot={imageChoice(settings, 'battle').car && frame.sim === 'iracing'}
        /> : null
    case 'gaps':
      return frame?.driverGaps ? <DriverGapsGraphic gaps={frame.driverGaps} cars={frame.cars} showTrend={state.gapsTrendVisible} /> : null
    case 'sessionBar':
      return frame && frame.session.trackName ? (
        <SessionBarGraphic
          session={frame.session}
          lapsToGoFrom={lapsToGoFrom(settings)}
          sync={frame.sync}
          replayBadge={settings?.tower.towerReplayBadge ?? true}
          clock={settings?.clock ?? DEFAULT_DIRECTOR_SETTINGS.clock}
        />
      ) : null
    case 'cameraCar': {
      const car = frame?.cars.find((entry) => entry.carIdx === frame.camera?.carIdx)
      if (!frame || !car) return null
      return (
        <div key={car.carIdx} className="bc-value-in">
          <CameraCarGraphic
            car={car}
            behind={carBehind(frame.cars, car)}
            isRace={frame.session.isRace}
            images={imageChoice(settings, 'cameraCar')}
          />
        </div>
      )
    }
    case 'teamCar': {
      const teamCar = frame?.teamCar
      const car = frame?.cars.find((entry) => entry.carIdx === teamCar?.carIdx)
      if (!frame || !teamCar || !car) return null
      return (
        <div key={car.carIdx} className="bc-value-in">
          <TeamCarGraphic
            car={car}
            behind={carBehind(frame.cars, car)}
            teamCar={teamCar}
            gaps={frame.driverGaps}
            pitWindow={frame.pitWindow}
            isRace={frame.session.isRace}
          />
        </div>
      )
    }
    case 'rivals': {
      const favorite = frame?.cars.find((entry) => entry.carIdx === frame.teamCar?.carIdx)
      if (!frame || !favorite || frame.rivals.length === 0) return null
      return (
        <RivalsGraphic
          favorite={favorite}
          rivals={frame.rivals}
          cars={frame.cars}
          effectiveGap={settings?.rivals.effectiveGap ?? false}
        />
      )
    }
    case 'restart':
      return frame?.pace ? <RestartGraphic pace={frame.pace} cars={frame.cars} /> : null
    case 'classLeaders':
      return frame && frame.classes.length > 0 ? <ClassLeadersGraphic frame={frame} /> : null
    case 'raceControl':
      return events.length > 0 ? <RaceControlGraphic events={events} /> : null
    case 'liveLap': {
      const lap = frame?.liveLap
      const car = lap ? frame.cars.find((entry) => entry.carIdx === lap.carIdx) : undefined
      return lap && car ? (
        // Keyed by car, so a new driver slides in.
        <div key={car.carIdx} className="bc-value-in">
          <LiveLapGraphic lap={lap} car={car} />
        </div>
      ) : null
    }
    case 'positionChart':
      return frame && history && settings ? (
        <PositionChartGraphic
          history={history}
          cars={frame.cars}
          session={frame.session}
          axis={settings.history.historyAxis}
          favoriteCarIdx={state.favoriteCarIdx}
        />
      ) : null
    case 'stintPace': {
      const car = frame?.cars.find((entry) => entry.carIdx === history?.carIdxs[0])
      return history && car ? <StintPaceGraphic history={history} car={car} /> : null
    }
    case 'conditions':
      return history ? <ConditionsGraphic history={history} /> : null
    case 'stints': {
      const car = stints ? frame?.cars.find((entry) => entry.carIdx === stints.carIdx) : undefined
      return frame && stints && car && stints.stints.length > 0 ? (
        <StintsGraphic data={stints} car={car} nowSec={frame.session.timeSec} rules={settings?.stints ?? null} />
      ) : null
    }
    case 'onboard': {
      const data = frame?.onboard
      const car = data ? frame.cars.find((entry) => entry.carIdx === data.carIdx) : undefined
      return data && car ? (
        // Keyed by car, so a camera change slides the new car in.
        <div key={car.carIdx} className="bc-value-in">
          <OnboardGraphic
            data={data}
            car={car}
            unit={settings?.onboard.speedUnit ?? 'kph'}
            images={imageChoice(settings, 'onboard')}
          />
        </div>
      ) : null
    }
    case 'videoFeed': {
      const car = cameraCarOf(frame)
      const feed = videoFeedOf(videoFeeds, car?.driverId ?? null)
      return car && feed ? (
        <VideoFeedGraphic
          key={feed.url}
          url={feed.url}
          name={settings?.videoFeed.videoFeedName ? feed.name || car.name : null}
          classColorHex={car.classColorHex}
        />
      ) : null
    }
    case 'pitWindow':
      return frame?.pitWindow ? (
        <div key={frame.pitWindow.carIdx} className="bc-value-in">
          <PitWindowGraphic window={frame.pitWindow} cars={frame.cars} />
        </div>
      ) : null
    case 'radio': {
      const car = frame?.cars.find((entry) => entry.carIdx === radioCarIdx)
      return car ? (
        // Keyed by car, so a new speaker slides in.
        <div key={car.carIdx} className="bc-value-in">
          <RadioGraphic car={car} />
        </div>
      ) : null
    }
  }
}

interface GraphicSlotProps {
  id: BroadcastGraphicId
  bridge: DirectorBridge
  cameraWindow: boolean
}

// Graphics about one moment of the race. They hide while the picture is older than the record,
// their live values would not match it (race-history.md, section 4).
const MOMENT_GRAPHICS = new Set<BroadcastGraphicId>([
  'battle',
  'gaps',
  'compare',
  'laps',
  'cameraCar',
  'classLeaders',
  'sessionBar',
  'trackmap',
  'pitWindow',
  'liveLap',
  'onboard',
  'teamCar',
  'rivals',
  'restart'
])

function cameraCarOf(frame: DirectorFrame | null): DirectorCar | undefined {
  return frame?.cars.find((entry) => entry.carIdx === frame.camera?.carIdx)
}

// Next car in the class, for the gap behind.
function carBehind(cars: DirectorCar[], car: DirectorCar): DirectorCar | null {
  if (car.classPosition <= 0) return null
  return cars.find((entry) => entry.classId === car.classId && entry.classPosition === car.classPosition + 1) ?? null
}

// One graphic with its show/hide animation, shown while it is on air and has content.
export function GraphicSlot({ id, bridge, cameraWindow }: GraphicSlotProps) {
  // Keeps the last content during the exit animation, e.g. after the battle pair was cleared.
  const lastContent = useRef<ReactNode>(null)
  const radioCarIdx = useRadioSpeaker(bridge.frame?.radioCarIdx ?? -1)
  const content = renderGraphic(id, bridge, cameraWindow, radioCarIdx)
  if (content) lastContent.current = content
  const { state, frame, settings, videoFeeds } = bridge
  // The webcam is always live and would not match a replay.
  const blocked = id === 'videoFeed' && (frame?.isReplay === true || frame?.sync.mode !== 'live')
  const lastFeedUrl = useRef<string | null>(null)
  if (id === 'videoFeed' && content) {
    lastFeedUrl.current = videoFeedOf(videoFeeds, cameraCarOf(frame)?.driverId ?? null)?.url ?? null
  }
  // The last feed stays connected until a driver with another feed is on camera or it is removed.
  const keepMounted =
    id === 'videoFeed' &&
    state.active &&
    frame !== null &&
    settings?.videoFeed.videoFeedKeepConnected === true &&
    videoFeeds.some((feed) => feed.url === lastFeedUrl.current)
  return (
    <Animated show={state.active && state.onAir[id] && content !== null && !blocked} keepMounted={keepMounted}>
      {content ?? lastContent.current}
    </Animated>
  )
}
