import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { BroadcastGraphicId } from '../../../shared/director'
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

// null = nothing to show, even if the graphic is on air.
function renderGraphic(
  id: BroadcastGraphicId,
  { frame, state, settings, events, trackShape }: DirectorBridge,
  cameraWindow: boolean,
  radioCarIdx: number
): ReactNode {
  switch (id) {
    case 'lowerThird': {
      if (!frame || !settings || !cameraWindow) return null
      const carIdx = settings.lowerThird.followCamera ? frame.camera?.carIdx : state.lowerThirdCarIdx
      const car = frame.cars.find((entry) => entry.carIdx === carIdx)
      return car ? (
        // Keyed by car, so a new driver slides in.
        <div key={car.carIdx} className="bc-value-in">
          <LowerThirdGraphic car={car} multiclass={frame.classes.length > 1} />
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
      return id === 'compare' ? <CompareGraphic cars={[a, b]} /> : (
        <LapsGraphic cars={[a, b]} pair={[pair[0], pair[1]]} lapCount={settings?.lapTimes.lapCount ?? 5} />
      )
    }
    case 'trackmap': {
      if (!frame || frame.cars.length === 0) return null
      const highlighted = [state.battle?.aCarIdx, state.battle?.bCarIdx, frame.camera?.carIdx, state.favoriteCarIdx].filter(
        (carIdx): carIdx is number => carIdx !== undefined && carIdx !== null && carIdx >= 0
      )
      return <TrackMapGraphic frame={frame} trackShape={trackShape} highlighted={highlighted} />
    }
    case 'intro':
      return frame && frame.session.trackName ? <IntroGraphic frame={frame} /> : null
    case 'classification':
      return frame && frame.cars.length > 0 ? <ClassificationGraphic frame={frame} classId={state.towerClassId} /> : null
    case 'replay':
      return frame?.isReplay ? <ReplayGraphic /> : null
    case 'tower':
      return frame && settings && frame.cars.length > 0 ? (
        <TowerGraphic
          frame={frame}
          settings={settings.tower}
          mainClassId={state.towerClassId}
          favoriteCarIdx={settings.favorite.towerHighlight ? state.favoriteCarIdx : null}
        />
      ) : null
    case 'banner':
      return state.banner ? <BannerGraphic key={state.banner.id} event={state.banner} /> : null
    case 'battle':
      return frame?.battle ? <BattleGraphic battle={frame.battle} cars={frame.cars} showTrend={state.battleTrendVisible} /> : null
    case 'gaps':
      return frame?.driverGaps ? <DriverGapsGraphic gaps={frame.driverGaps} cars={frame.cars} showTrend={state.gapsTrendVisible} /> : null
    case 'sessionBar':
      return frame && frame.session.trackName ? <SessionBarGraphic session={frame.session} /> : null
    case 'cameraCar': {
      const car = frame?.cars.find((entry) => entry.carIdx === frame.camera?.carIdx)
      if (!frame || !car) return null
      const behind =
        car.classPosition > 0
          ? (frame.cars.find((entry) => entry.classId === car.classId && entry.classPosition === car.classPosition + 1) ?? null)
          : null
      return (
        <div key={car.carIdx} className="bc-value-in">
          <CameraCarGraphic car={car} behind={behind} isRace={frame.session.isRace} />
        </div>
      )
    }
    case 'classLeaders':
      return frame && frame.classes.length > 0 ? <ClassLeadersGraphic frame={frame} /> : null
    case 'raceControl':
      return events.length > 0 ? <RaceControlGraphic events={events} /> : null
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

// One graphic with its show/hide animation, shown while it is on air and has content.
export function GraphicSlot({ id, bridge, cameraWindow }: GraphicSlotProps) {
  // Keeps the last content during the exit animation, e.g. after the battle pair was cleared.
  const lastContent = useRef<ReactNode>(null)
  const radioCarIdx = useRadioSpeaker(bridge.frame?.radioCarIdx ?? -1)
  const content = renderGraphic(id, bridge, cameraWindow, radioCarIdx)
  if (content) lastContent.current = content
  const show = bridge.state.active && bridge.state.onAir[id] && content !== null
  return <Animated show={show}>{content ?? lastContent.current}</Animated>
}
