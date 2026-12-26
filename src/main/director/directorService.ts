import {
  inactiveDirectorState,
  HISTORY_MAX_CARS,
  MAX_RIVALS,
  PIT_WINDOW_EXTRA_RANGE,
  isBroadcastGraphicId,
  type BattlePair,
  type BroadcastGraphicId,
  type DirectorEvent,
  type DirectorFrame,
  type DirectorSettings,
  type DirectorState,
  type HistoryCarsRequest,
  type TeamCarRequest
} from '../../shared/director'
import { EventWatch } from '../../shared/sessionWatch'
import { clamp } from '../../shared/utils'
import { CameraReturn } from './cameraReturn'
import { canJoin, EventDetector, joinEvent, lapsToGoWanted, OvertakeCooldown, type DetectedEvent } from './directorEvents'
import { canReplay, involvedCarsOf, passedCarsOf } from '../../shared/directorFormat'
import { eventCar } from './directorEvents'
import { ReplayController, type ReplayStatus } from './replayController'
import type { SimReplayCommand } from '../sim/snapshot'

const MAX_LOG_ENTRIES = 50
const MAX_QUEUED_BANNERS = 5
// Pause between two banners, long enough for the exit animation.
const BANNER_GAP_MS = 800

// Car slot plus number. A slot that now holds another car drops the saved value.
export interface SavedCar {
  carIdx: number
  carNumber: string
}

// Part of the saved session data that lives in the main process (sessionStore.ts).
export interface DirectorMainData {
  log: DirectorEvent[]
  nextEventId: number
  battle: { a: SavedCar; b: SavedCar } | null
  focusCar: SavedCar | null
  lowerThirdCar: SavedCar | null
  favoriteCar: SavedCar | null
  towerClassId: number | null
  // Optional, sessions saved before Plan 12 have none.
  rivals?: SavedCar[]
}

export interface DirectorHost {
  // Opens the director window or focuses it. Calls onClosed once the window is gone.
  openWindow(onClosed: () => void): void
  setOverlaysHidden(hidden: boolean): void
  // Overlay visibility saved in the active director preset.
  loadOverlaysHidden(): boolean
  saveOverlaysHidden(hidden: boolean): void
  // Graphics on air, saved in the active director preset.
  loadOnAir(): Record<BroadcastGraphicId, boolean>
  saveOnAir(onAir: Record<BroadcastGraphicId, boolean>): void
  // Turns the director calculations in the sim worker on or off.
  setSimEnabled(enabled: boolean): void
  // Battle pair and focus driver for the sim worker.
  setSimBattles(pair: BattlePair | null, focusCarIdx: number | null): void
  // Favorite with rivals and the drivers entered by hand for the sim worker.
  setSimTeamCar(request: TeamCarRequest): void
  // Drivers entered by hand for a car number, from the director preset.
  loadTeamDrivers(carNumber: string): string[]
  loadGapsSettings(): DirectorSettings['gaps']
  // Car and extra time of the pit window prediction for the sim worker. null car turns it off.
  setSimPitWindow(carIdx: number | null, extraSec: number): void
  // Car of the live lap for the sim worker. null = camera car.
  setSimLiveLap(carIdx: number | null): void
  // Car whose stints the sim worker sends. null = none.
  setSimStintsCar(carIdx: number | null): void
  // Cars of the history charts, resolved by the sim worker.
  setSimHistoryCars(request: HistoryCarsRequest): void
  publish(state: DirectorState): void
  loadEventSettings(): DirectorSettings['events']
  loadFavoriteSettings(): DirectorSettings['favorite']
  loadReplaySettings(): DirectorSettings['replay']
  loadLowerThirdSettings(): DirectorSettings['lowerThird']
  sendReplay(command: SimReplayCommand): void
  focusCamera(carIdx: number, groupId: number | null): void
  // Event log for the director window, newest first.
  publishEvents(log: DirectorEvent[]): void
}

function intOrNull(value: number | null): number | null {
  return Number.isInteger(value) ? value : null
}

// Holds the runtime state of the TV director mode. The mode lives as long as its window.
export class DirectorService {
  private state: DirectorState = inactiveDirectorState()
  private detector = new EventDetector()
  private eventWatch = new EventWatch()
  private overtakeCooldown = new OvertakeCooldown()
  private log: DirectorEvent[] = []
  private nextEventId = 1
  private bannerQueue: DirectorEvent[] = []
  private bannerTimer: ReturnType<typeof setTimeout> | undefined
  // Car numbers of the latest frame.
  private carNumbers = new Map<number, string>()
  // The worker sends its last data after the stop, it is saved with this.
  private stoppedMain: DirectorMainData | null = null
  // Last request sent to the worker, to send only changes.
  private sentPitWindow: string | null = null
  private sentStintsCar: number | null | undefined = undefined
  private sentHistoryCars: string | null = null
  private sentBattles: string | null = null
  private sentTeamCar: string | null = null
  private cameraReturn = new CameraReturn()
  private driverChangeTimer: ReturnType<typeof setTimeout> | undefined
  private frame: DirectorFrame | null = null
  private replay: ReplayController

  constructor(private host: DirectorHost) {
    this.replay = new ReplayController({
      send: (command) => host.sendReplay(command),
      focusCamera: (carIdx, groupId) => host.focusCamera(carIdx, groupId),
      changed: (status) => this.replayChanged(status)
    })
  }

  getState(): DirectorState {
    return this.state
  }

  getEvents(): DirectorEvent[] {
    return this.log
  }

  handleFrame(frame: DirectorFrame): void {
    if (!this.state.active) return
    this.frame = frame
    this.replay.handleFrame(frame.isReplay)
    this.carNumbers = new Map(frame.cars.map((car) => [car.carIdx, car.carNumber]))
    // The car number of the favorite can come after it was picked.
    this.syncTeamCar()
    this.syncBattles()
    this.updateCameraReturn(frame)
    this.clearLogOnNewEvent(frame)
    const detected = this.detector.update(frame)
    if (detected.length === 0) return
    const settings = this.host.loadEventSettings()
    const favoriteSettings = this.host.loadFavoriteSettings()
    const events: DirectorEvent[] = []
    // An overtake joined into an older log entry.
    let changed = false
    for (let event of detected) {
      if (event.type === 'driverChange') this.showDriverChange(event.car?.carIdx ?? null)
      const mode = settings[event.type]
      const forFavorite = this.isFavoriteEvent(event, favoriteSettings)
      if (!forFavorite) {
        if (mode === 'off') continue
        if (event.type === 'overtake' && !this.overtakeWanted(event, settings, frame.camera?.carIdx ?? -1)) continue
        if (event.type === 'lapsToGo' && !lapsToGoWanted(event.lapsToGo ?? 0, settings)) continue
      }
      const show = (forFavorite || mode === 'auto') && this.state.onAir.banner
      if (event.type === 'overtake') {
        const allowed = this.allowedOvertake(event, settings.overtakeCooldownSec)
        if (!allowed) continue
        event = allowed
      }
      if (this.joinLogged(event, show)) {
        changed = true
        continue
      }
      const withId = { ...event, id: this.nextEventId++ }
      events.push(withId)
      if (show) this.enqueueBanner(withId)
    }
    if (events.length === 0 && !changed) return
    this.log = [...events.reverse(), ...this.log].slice(0, MAX_LOG_ENTRIES)
    this.host.publishEvents(this.log)
  }

  private clearLogOnNewEvent(frame: DirectorFrame): void {
    // The sim can send empty frames right after connecting.
    if (frame.isReplay || frame.cars.length === 0) return
    if (this.eventWatch.changed(frame.session)) this.clearLog()
  }

  private clearLog(): void {
    this.clearBanners()
    this.log = []
    this.host.publishEvents(this.log)
    this.update({ highlightIds: [] })
  }

  private updateCameraReturn(frame: DirectorFrame): void {
    const result = this.cameraReturn.update({
      cameraCarIdx: frame.camera?.carIdx ?? null,
      favoriteCarIdx: this.state.favoriteCarIdx,
      returnSec: this.host.loadFavoriteSettings().cameraReturnSec,
      blocked: this.state.cameraHold || this.replay.active || frame.isReplay || frame.isDriving,
      nowMs: Date.now()
    })
    if (result.fire && this.state.favoriteCarIdx !== null) this.host.focusCamera(this.state.favoriteCarIdx, null)
    if (result.returnAtMs !== this.state.cameraReturnAtMs) this.update({ cameraReturnAtMs: result.returnAtMs })
  }

  setCameraHold(hold: boolean): DirectorState {
    if (!this.state.active) return this.state
    return this.update({ cameraHold: hold })
  }

  // Adds or removes a rival of the favorite. Beyond MAX_RIVALS the oldest goes.
  toggleRival(carIdx: number): DirectorState {
    if (!this.state.active || !Number.isInteger(carIdx) || carIdx === this.state.favoriteCarIdx) return this.state
    const current = this.state.rivalCarIdxs
    const rivalCarIdxs = current.includes(carIdx)
      ? current.filter((entry) => entry !== carIdx)
      : [...current, carIdx].slice(-MAX_RIVALS)
    return this.update({ rivalCarIdxs })
  }

  setRivals(carIdxs: number[]): DirectorState {
    if (!this.state.active) return this.state
    const rivalCarIdxs = carIdxs.filter((carIdx) => carIdx !== this.state.favoriteCarIdx).slice(0, MAX_RIVALS)
    return this.update({ rivalCarIdxs })
  }

  clearRivals(): DirectorState {
    if (!this.state.active) return this.state
    return this.update({ rivalCarIdxs: [] })
  }

  private showDriverChange(carIdx: number | null): void {
    const settings = this.host.loadLowerThirdSettings()
    if (carIdx === null || carIdx !== this.state.favoriteCarIdx || !settings.showDriverChange) return
    clearTimeout(this.driverChangeTimer)
    this.update({ driverChangeCarIdx: carIdx })
    this.driverChangeTimer = setTimeout(() => {
      if (this.state.active) this.update({ driverChangeCarIdx: null })
    }, settings.driverChangeSec * 1000)
  }

  // Drops passed cars still in their cooldown. Also for the favorite, its own fight would flood the banner too.
  private allowedOvertake(event: DetectedEvent, cooldownSec: number): DetectedEvent | null {
    const car = event.car
    if (!car) return null
    const passed = passedCarsOf(event).filter((other) =>
      this.overtakeCooldown.allow(car.carIdx, other.carIdx, event.sessionTimeSec, cooldownSec)
    )
    return passed.length > 0 ? { ...event, otherCar: passed[0], passedCars: passed } : null
  }

  // Joins the event into a recent log entry (see canJoin()). Also updates it in the banner.
  private joinLogged(event: DetectedEvent, show: boolean): boolean {
    const index = this.log.findIndex((entry) => canJoin(entry, event))
    if (index === -1) return false
    const merged = joinEvent(this.log[index], event)
    this.log = this.log.map((entry, i) => (i === index ? merged : entry))
    this.bannerQueue = this.bannerQueue.map((entry) => (entry.id === merged.id ? merged : entry))
    if (this.state.banner?.id === merged.id) this.update({ banner: merged })
    else if (show) this.enqueueBanner(merged)
    return true
  }

  // Shows a logged event in the banner graphic. Waits behind banners that are already queued.
  showEvent(id: number): DirectorState {
    const event = this.log.find((entry) => entry.id === id)
    if (this.state.active && event && event.type !== 'bookmark' && this.state.onAir.banner) this.enqueueBanner(event)
    return this.state
  }

  clearEvents(): void {
    this.log = []
    this.host.publishEvents(this.log)
    if (this.state.highlightIds.length > 0) this.update({ highlightIds: [] })
  }

  // Plays the events as replay in the sim, oldest first. Returns an error text for the HTTP API, null = started.
  replayEvents(ids: number[]): string | null {
    if (!this.state.active) return 'TV director is not running'
    const frame = this.frame
    const events = this.log
      .filter((event) => ids.includes(event.id) && canReplay(event, frame))
      .sort((a, b) => a.sessionTimeSec - b.sessionTimeSec)
    if (!frame || events.length === 0) return 'no event to replay (other session, driving or sim without replay control)'
    const settings = this.host.loadReplaySettings()
    this.replay.play(
      events.map((event) => ({
        eventId: event.id,
        sessionNum: event.sessionNum ?? frame.session.sessionNum,
        timeSec: event.sessionTimeSec,
        carIdx: event.car?.carIdx ?? null
      })),
      { preRollSec: settings.preRollSec, durationSec: settings.replayDurationSec, slowMotion: settings.replaySlowMotion },
      frame.camera
    )
    return null
  }

  replayLatest(): string | null {
    const latest = this.log.find((event) => canReplay(event, this.frame))
    return latest ? this.replayEvents([latest.id]) : 'no event to replay'
  }

  playHighlights(): string | null {
    return this.state.highlightIds.length > 0 ? this.replayEvents(this.state.highlightIds) : 'no highlights ticked'
  }

  replayLive(): DirectorState {
    this.replay.stop()
    return this.state
  }

  setHighlight(id: number, on: boolean): DirectorState {
    if (!this.state.active || !this.log.some((event) => event.id === id)) return this.state
    const others = this.state.highlightIds.filter((entry) => entry !== id)
    return this.update({ highlightIds: on ? [...others, id] : others })
  }

  // Bookmark for a scene no detection finds. Car = car on camera. Returns an error text, null = set.
  mark(): string | null {
    const frame = this.frame
    if (!this.state.active || !frame) return 'no data yet'
    // Online the session time stays live in a replay, the mark would point to the wrong moment.
    if (frame.isReplay) return 'no mark during a replay'
    const car = frame.cars.find((entry) => entry.carIdx === frame.camera?.carIdx)
    const event: DirectorEvent = {
      id: this.nextEventId++,
      type: 'bookmark',
      sessionTimeSec: frame.session.timeSec,
      sessionNum: frame.session.sessionNum,
      car: car ? eventCar(car) : null,
      otherCar: null
    }
    this.log = [event, ...this.log].slice(0, MAX_LOG_ENTRIES)
    this.host.publishEvents(this.log)
    return null
  }

  private replayChanged(status: ReplayStatus | null): void {
    if (status && !this.state.replay) this.pauseBanners()
    const lowerThird = this.host.loadReplaySettings().replayLowerThird
    this.update({
      replay: status
        ? {
            eventId: status.eventId,
            endsAtMs: status.endsAtMs,
            queue: status.queue,
            lowerThirdCarIdx: lowerThird ? status.carIdx : null
          }
        : null
    })
    if (!status) this.resumeBanners()
  }

  exportMain(): DirectorMainData {
    if (!this.state.active && this.stoppedMain) return this.stoppedMain
    const saved = (carIdx: number | null): SavedCar | null => {
      const carNumber = carIdx === null ? undefined : this.carNumbers.get(carIdx)
      return carIdx === null || carNumber === undefined ? null : { carIdx, carNumber }
    }
    const { battle } = this.state
    const a = battle ? saved(battle.aCarIdx) : null
    const b = battle ? saved(battle.bCarIdx) : null
    return {
      log: this.log,
      nextEventId: this.nextEventId,
      battle: a && b ? { a, b } : null,
      focusCar: saved(this.state.focusCarIdx),
      lowerThirdCar: saved(this.state.lowerThirdCarIdx),
      favoriteCar: saved(this.state.favoriteCarIdx),
      towerClassId: this.state.towerClassId,
      rivals: this.state.rivalCarIdxs.map(saved).filter((car): car is SavedCar => car !== null)
    }
  }

  // Takes over saved data of the current session. frame = latest frame, to check the cars.
  restore(main: DirectorMainData, savedAt: number, frame: DirectorFrame): void {
    if (!this.state.active) return
    this.carNumbers = new Map(frame.cars.map((car) => [car.carIdx, car.carNumber]))
    const valid = (car: SavedCar | null): number | null =>
      car && this.carNumbers.get(car.carIdx) === car.carNumber ? car.carIdx : null
    const a = valid(main.battle?.a ?? null)
    const b = valid(main.battle?.b ?? null)
    const battle = a !== null && b !== null ? { aCarIdx: a, bCarIdx: b } : null
    const focusCarIdx = valid(main.focusCar)
    const towerClassId = frame.classes.some((c) => c.classId === main.towerClassId) ? main.towerClassId : null
    // Before the restore, or the next frame would clear the restored log.
    this.clearLogOnNewEvent(frame)
    this.log = main.log.slice(0, MAX_LOG_ENTRIES)
    this.nextEventId = Math.max(this.nextEventId, main.nextEventId)
    this.host.publishEvents(this.log)
    const favoriteCarIdx = valid(main.favoriteCar)
    this.update({
      battle,
      focusCarIdx,
      lowerThirdCarIdx: valid(main.lowerThirdCar),
      favoriteCarIdx,
      rivalCarIdxs: (main.rivals ?? [])
        .map(valid)
        .filter((carIdx): carIdx is number => carIdx !== null && carIdx !== favoriteCarIdx)
        .slice(0, MAX_RIVALS),
      towerClassId,
      restoredAt: savedAt
    })
  }

  // "Discard" in the director window: drops the restored data and starts fresh.
  discardRestored(): DirectorState {
    if (!this.state.active || this.state.restoredAt === null) return this.state
    this.clearLog()
    return this.update({
      battle: null,
      focusCarIdx: null,
      lowerThirdCarIdx: null,
      favoriteCarIdx: null,
      rivalCarIdxs: [],
      towerClassId: null,
      restoredAt: null
    })
  }

  clearRestoredNotice(): void {
    if (this.state.restoredAt !== null) this.update({ restoredAt: null })
  }

  start(): void {
    this.host.openWindow(() => this.stop())
    if (this.state.active) return
    this.stoppedMain = null
    this.state = { ...inactiveDirectorState(), active: true, onAir: this.host.loadOnAir() }
    this.host.setSimEnabled(true)
    this.applyOverlaysHidden(this.host.loadOverlaysHidden())
    this.host.publish(this.state)
  }

  // After a preset switch. Takes over the saved values of the new preset.
  applyPreset(): void {
    if (!this.state.active) return
    this.applyOverlaysHidden(this.host.loadOverlaysHidden())
    const onAir = this.host.loadOnAir()
    if (!onAir.banner) this.clearBanners()
    this.state = { ...this.state, onAir }
    this.host.publish(this.state)
  }

  setGraphicOnAir(id: BroadcastGraphicId, onAir: boolean): DirectorState {
    return isBroadcastGraphicId(id) ? this.setGraphicsOnAir({ [id]: onAir }) : this.state
  }

  setGraphicsOnAir(onAir: Partial<Record<BroadcastGraphicId, boolean>>): DirectorState {
    if (!this.state.active) return this.state
    if (onAir.banner === false) this.clearBanners()
    const next = { ...this.state.onAir, ...onAir }
    this.host.saveOnAir(next)
    return this.update({ onAir: next })
  }

  // Same car twice or null clears the pair.
  setBattle(pair: BattlePair | null): DirectorState {
    if (!this.state.active) return this.state
    const valid =
      pair && Number.isInteger(pair.aCarIdx) && Number.isInteger(pair.bCarIdx) && pair.aCarIdx !== pair.bCarIdx
    const battle = valid ? { aCarIdx: pair.aCarIdx, bCarIdx: pair.bCarIdx } : null
    return this.update({ battle })
  }

  setBattleTrendVisible(visible: boolean): DirectorState {
    return this.updateIfActive({ battleTrendVisible: visible })
  }

  setGapsTrendVisible(visible: boolean): DirectorState {
    return this.updateIfActive({ gapsTrendVisible: visible })
  }

  // null clears the focus driver.
  setFocusCar(carIdx: number | null): DirectorState {
    return this.updateIfActive({ focusCarIdx: intOrNull(carIdx) })
  }

  // Driver of the lower third graphic. null clears it.
  setLowerThirdCar(carIdx: number | null): DirectorState {
    return this.updateIfActive({ lowerThirdCarIdx: intOrNull(carIdx) })
  }

  // null clears the favorite.
  setFavoriteCar(carIdx: number | null): DirectorState {
    if (!this.state.active) return this.state
    const favoriteCarIdx = intOrNull(carIdx)
    return this.update({
      favoriteCarIdx,
      rivalCarIdxs: this.state.rivalCarIdxs.filter((entry) => entry !== favoriteCarIdx)
    })
  }

  // null = the favorite car.
  setPitWindowCar(carIdx: number | null): DirectorState {
    return this.updateIfActive({ pitWindowCarIdx: intOrNull(carIdx) })
  }

  setPitWindowExtra(sec: number): DirectorState {
    if (!this.state.active || !Number.isFinite(sec)) return this.state
    const pitWindowExtraSec = clamp(sec, PIT_WINDOW_EXTRA_RANGE.min, PIT_WINDOW_EXTRA_RANGE.max)
    return this.update({ pitWindowExtraSec })
  }

  // null = the camera car.
  setLiveLapCar(carIdx: number | null): DirectorState {
    if (!this.state.active) return this.state
    const liveLapCarIdx = intOrNull(carIdx)
    this.host.setSimLiveLap(liveLapCarIdx)
    return this.update({ liveLapCarIdx })
  }

  setStintsCar(carIdx: number | null): DirectorState {
    return this.updateIfActive({ stintsCarIdx: intOrNull(carIdx) })
  }

  // null = automatic.
  setHistoryCars(carIdxs: number[] | null): DirectorState {
    if (!this.state.active) return this.state
    const valid = carIdxs?.filter((carIdx) => Number.isInteger(carIdx))
    const unique = valid ? [...new Set(valid)].slice(0, HISTORY_MAX_CARS) : []
    return this.update({ historyCarIdxs: unique.length > 0 ? unique : null })
  }

  private syncHistoryCars(): void {
    const { battle } = this.state
    const request: HistoryCarsRequest = {
      carIdxs: this.state.historyCarIdxs,
      favoriteCarIdx: this.state.favoriteCarIdx,
      battle: battle ? [battle.aCarIdx, battle.bCarIdx] : null,
      classId: this.state.towerClassId
    }
    const key = JSON.stringify(request)
    if (key === this.sentHistoryCars) return
    this.sentHistoryCars = key
    this.host.setSimHistoryCars(request)
  }

  // Sends the battle request again, e.g. after a change of the trend laps or the gaps settings.
  refreshBattles(): void {
    this.sentBattles = null
    this.syncBattles()
  }

  // Sends the team car again, e.g. after a change of the drivers entered by hand.
  refreshTeamCar(): void {
    this.sentTeamCar = null
    this.syncTeamCar()
  }

  // Driver gaps follow the favorite while no focus driver is set (setting gaps.followFavorite).
  private syncBattles(): void {
    const { battle, focusCarIdx, favoriteCarIdx, active } = this.state
    const focus = focusCarIdx ?? (this.host.loadGapsSettings().followFavorite ? favoriteCarIdx : null)
    const key = active ? JSON.stringify([battle, focus]) : 'off'
    if (key === this.sentBattles) return
    this.sentBattles = key
    this.host.setSimBattles(active ? battle : null, active ? focus : null)
  }

  private syncTeamCar(): void {
    const carIdx = this.state.active ? this.state.favoriteCarIdx : null
    const carNumber = carIdx === null ? undefined : this.carNumbers.get(carIdx)
    const request: TeamCarRequest = {
      carIdx,
      rivalCarIdxs: carIdx === null ? [] : this.state.rivalCarIdxs,
      manualDrivers: carNumber === undefined ? [] : this.host.loadTeamDrivers(carNumber)
    }
    const key = JSON.stringify(request)
    if (key === this.sentTeamCar) return
    this.sentTeamCar = key
    this.host.setSimTeamCar(request)
  }

  private syncStintsCar(): void {
    const carIdx = this.state.active ? (this.state.stintsCarIdx ?? this.state.favoriteCarIdx) : null
    if (carIdx === this.sentStintsCar) return
    this.sentStintsCar = carIdx
    this.host.setSimStintsCar(carIdx)
  }

  pitWindowTarget(): number | null {
    return this.state.pitWindowCarIdx ?? this.state.favoriteCarIdx
  }

  // Sends the pit window request again, e.g. after a change of the manual pit loss.
  refreshPitWindow(): void {
    this.sentPitWindow = null
    this.syncPitWindow()
  }

  private syncPitWindow(): void {
    const carIdx = this.state.active ? this.pitWindowTarget() : null
    const key = `${carIdx}:${this.state.pitWindowExtraSec}`
    if (key === this.sentPitWindow) return
    this.sentPitWindow = key
    this.host.setSimPitWindow(carIdx, this.state.pitWindowExtraSec)
  }

  // null = strongest class.
  setTowerClass(classId: number | null): DirectorState {
    return this.updateIfActive({ towerClassId: intOrNull(classId) })
  }

  setOverlaysHidden(hidden: boolean): DirectorState {
    if (!this.state.active) return this.state
    this.host.saveOverlaysHidden(hidden)
    this.applyOverlaysHidden(hidden)
    this.host.publish(this.state)
    return this.state
  }

  private stop(): void {
    if (!this.state.active) return
    this.replay.stop()
    this.frame = null
    this.stoppedMain = this.exportMain()
    if (this.state.overlaysHidden) this.host.setOverlaysHidden(false)
    this.host.setSimEnabled(false)
    this.cameraReturn.reset()
    this.clearBanners()
    this.detector.reset()
    this.eventWatch.reset()
    this.overtakeCooldown.reset()
    this.log = []
    this.host.publishEvents(this.log)
    this.state = inactiveDirectorState()
    this.host.setSimLiveLap(null)
    this.syncPitWindow()
    this.syncStintsCar()
    this.syncHistoryCars()
    this.syncBattles()
    this.syncTeamCar()
    this.host.publish(this.state)
  }

  // The favorite drives the car or is the other car, e.g. the passed one.
  private isFavoriteEvent(event: DetectedEvent, settings: DirectorSettings['favorite']): boolean {
    const favorite = this.state.favoriteCarIdx
    if (favorite === null || event.type === 'flag' || event.type === 'lapsToGo' || !settings[event.type]) return false
    if (event.car?.carIdx === favorite || event.otherCar?.carIdx === favorite) return true
    if (event.type === 'incident' || event.type === 'pace') return involvedCarsOf(event).some((car) => car.carIdx === favorite)
    return event.type === 'overtake' && passedCarsOf(event).some((car) => car.carIdx === favorite)
  }

  private overtakeWanted(event: DetectedEvent, settings: DirectorSettings['events'], cameraCarIdx: number): boolean {
    if ((event.toPosition ?? 0) > settings.overtakeTopN) return false
    return (
      !settings.overtakeCameraOnly ||
      event.car?.carIdx === cameraCarIdx ||
      passedCarsOf(event).some((car) => car.carIdx === cameraCarIdx)
    )
  }

  private enqueueBanner(event: DirectorEvent): void {
    if (this.state.banner?.id === event.id || this.bannerQueue.some((entry) => entry.id === event.id)) return
    this.bannerQueue = [...this.bannerQueue, event].slice(-MAX_QUEUED_BANNERS)
    if (this.bannerTimer === undefined) this.showNextBanner()
  }

  // No live events over a replay. The banner on screen comes again afterwards.
  private pauseBanners(): void {
    clearTimeout(this.bannerTimer)
    this.bannerTimer = undefined
    if (this.state.banner) {
      this.bannerQueue = [this.state.banner, ...this.bannerQueue].slice(0, MAX_QUEUED_BANNERS)
      this.update({ banner: null })
    }
  }

  private resumeBanners(): void {
    if (this.bannerTimer === undefined) this.showNextBanner()
  }

  private showNextBanner(): void {
    if (this.replay.active) {
      this.bannerTimer = undefined
      return
    }
    const next = this.bannerQueue.shift()
    if (!next) {
      this.bannerTimer = undefined
      return
    }
    this.update({ banner: next })
    this.bannerTimer = setTimeout(() => {
      this.update({ banner: null })
      this.bannerTimer = setTimeout(() => this.showNextBanner(), BANNER_GAP_MS)
    }, this.host.loadEventSettings().bannerSec * 1000)
  }

  private clearBanners(): void {
    clearTimeout(this.bannerTimer)
    this.bannerTimer = undefined
    this.bannerQueue = []
    if (this.state.banner) this.state = { ...this.state, banner: null }
  }

  private applyOverlaysHidden(hidden: boolean): void {
    if (hidden === this.state.overlaysHidden) return
    this.host.setOverlaysHidden(hidden)
    this.state = { ...this.state, overlaysHidden: hidden }
  }

  private updateIfActive(patch: Partial<DirectorState>): DirectorState {
    return this.state.active ? this.update(patch) : this.state
  }

  private update(patch: Partial<DirectorState>): DirectorState {
    this.state = { ...this.state, ...patch }
    this.syncPitWindow()
    this.syncStintsCar()
    this.syncHistoryCars()
    this.syncBattles()
    this.syncTeamCar()
    this.host.publish(this.state)
    return this.state
  }
}
