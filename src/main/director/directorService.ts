import {
  inactiveDirectorState,
  isBroadcastGraphicId,
  type BattlePair,
  type BroadcastGraphicId,
  type DirectorEvent,
  type DirectorFrame,
  type DirectorSettings,
  type DirectorState
} from '../../shared/director'
import {
  EventDetector,
  mergeOvertake,
  OVERTAKE_MERGE_SEC,
  OvertakeCooldown,
  type DetectedEvent
} from './directorEvents'
import { passedCarsOf } from '../../shared/directorFormat'

const MAX_LOG_ENTRIES = 50
const MAX_QUEUED_BANNERS = 5
// Pause between two banners, long enough for the exit animation.
const BANNER_GAP_MS = 800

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
  publish(state: DirectorState): void
  loadEventSettings(): DirectorSettings['events']
  loadFavoriteSettings(): DirectorSettings['favorite']
  // Event log for the director window, newest first.
  publishEvents(log: DirectorEvent[]): void
}

// Holds the runtime state of the TV director mode. The mode lives as long as its window.
export class DirectorService {
  private state: DirectorState = inactiveDirectorState()
  private detector = new EventDetector()
  private overtakeCooldown = new OvertakeCooldown()
  private log: DirectorEvent[] = []
  private nextEventId = 1
  private bannerQueue: DirectorEvent[] = []
  private bannerTimer: ReturnType<typeof setTimeout> | undefined

  constructor(private host: DirectorHost) {}

  getState(): DirectorState {
    return this.state
  }

  getEvents(): DirectorEvent[] {
    return this.log
  }

  handleFrame(frame: DirectorFrame): void {
    if (!this.state.active) return
    const detected = this.detector.update(frame)
    if (detected.length === 0) return
    const settings = this.host.loadEventSettings()
    const favoriteSettings = this.host.loadFavoriteSettings()
    const events: DirectorEvent[] = []
    // An overtake joined into an older log entry.
    let changed = false
    for (let event of detected) {
      const mode = settings[event.type]
      const forFavorite = this.isFavoriteEvent(event, favoriteSettings)
      if (!forFavorite) {
        if (mode === 'off') continue
        if (event.type === 'overtake' && !this.overtakeWanted(event, settings, frame.camera?.carIdx ?? -1)) continue
      }
      const show = (forFavorite || mode === 'auto') && this.state.onAir.banner
      if (event.type === 'overtake') {
        const allowed = this.allowedOvertake(event, settings.overtakeCooldownSec)
        if (!allowed) continue
        if (this.joinOvertake(allowed, show)) {
          changed = true
          continue
        }
        event = allowed
      }
      const withId = { ...event, id: this.nextEventId++ }
      events.push(withId)
      if (show) this.enqueueBanner(withId)
    }
    if (events.length === 0 && !changed) return
    this.log = [...events.reverse(), ...this.log].slice(0, MAX_LOG_ENTRIES)
    this.host.publishEvents(this.log)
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

  // Joins the overtake into a recent one of the same car. Also updates it in the banner.
  private joinOvertake(event: DetectedEvent, show: boolean): boolean {
    const index = this.log.findIndex(
      (entry) =>
        entry.type === 'overtake' &&
        entry.car?.carIdx === event.car?.carIdx &&
        event.sessionTimeSec >= entry.sessionTimeSec &&
        event.sessionTimeSec - entry.sessionTimeSec <= OVERTAKE_MERGE_SEC
    )
    if (index === -1) return false
    const merged = mergeOvertake(this.log[index], event)
    this.log = this.log.map((entry, i) => (i === index ? merged : entry))
    this.bannerQueue = this.bannerQueue.map((entry) => (entry.id === merged.id ? merged : entry))
    if (this.state.banner?.id === merged.id) this.update({ banner: merged })
    else if (show) this.enqueueBanner(merged)
    return true
  }

  // Shows a logged event in the banner graphic. Waits behind banners that are already queued.
  showEvent(id: number): DirectorState {
    const event = this.log.find((entry) => entry.id === id)
    if (this.state.active && event && this.state.onAir.banner) this.enqueueBanner(event)
    return this.state
  }

  clearEvents(): void {
    this.log = []
    this.host.publishEvents(this.log)
  }

  start(): void {
    this.host.openWindow(() => this.stop())
    if (this.state.active) return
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
    if (!this.state.active || !isBroadcastGraphicId(id)) return this.state
    if (id === 'banner' && !onAir) this.clearBanners()
    const next = { ...this.state.onAir, [id]: onAir }
    this.host.saveOnAir(next)
    return this.update({ onAir: next })
  }

  // Same car twice or null clears the pair.
  setBattle(pair: BattlePair | null): DirectorState {
    if (!this.state.active) return this.state
    const valid =
      pair && Number.isInteger(pair.aCarIdx) && Number.isInteger(pair.bCarIdx) && pair.aCarIdx !== pair.bCarIdx
    const battle = valid ? { aCarIdx: pair.aCarIdx, bCarIdx: pair.bCarIdx } : null
    this.host.setSimBattles(battle, this.state.focusCarIdx)
    return this.update({ battle })
  }

  setBattleTrendVisible(visible: boolean): DirectorState {
    if (!this.state.active) return this.state
    return this.update({ battleTrendVisible: visible })
  }

  setGapsTrendVisible(visible: boolean): DirectorState {
    if (!this.state.active) return this.state
    return this.update({ gapsTrendVisible: visible })
  }

  // null clears the focus driver.
  setFocusCar(carIdx: number | null): DirectorState {
    if (!this.state.active) return this.state
    const focusCarIdx = Number.isInteger(carIdx) ? carIdx : null
    this.host.setSimBattles(this.state.battle, focusCarIdx)
    return this.update({ focusCarIdx })
  }

  // Driver of the lower third graphic. null clears it.
  setLowerThirdCar(carIdx: number | null): DirectorState {
    if (!this.state.active) return this.state
    return this.update({ lowerThirdCarIdx: Number.isInteger(carIdx) ? carIdx : null })
  }

  // null clears the favorite.
  setFavoriteCar(carIdx: number | null): DirectorState {
    if (!this.state.active) return this.state
    return this.update({ favoriteCarIdx: Number.isInteger(carIdx) ? carIdx : null })
  }

  // null = strongest class.
  setTowerClass(classId: number | null): DirectorState {
    if (!this.state.active) return this.state
    return this.update({ towerClassId: Number.isInteger(classId) ? classId : null })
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
    if (this.state.overlaysHidden) this.host.setOverlaysHidden(false)
    this.host.setSimBattles(null, null)
    this.host.setSimEnabled(false)
    this.clearBanners()
    this.detector.reset()
    this.overtakeCooldown.reset()
    this.log = []
    this.host.publishEvents(this.log)
    this.state = inactiveDirectorState()
    this.host.publish(this.state)
  }

  // The favorite drives the car or is the other car, e.g. the passed one.
  private isFavoriteEvent(event: DetectedEvent, settings: DirectorSettings['favorite']): boolean {
    const favorite = this.state.favoriteCarIdx
    if (favorite === null || event.type === 'flag' || !settings[event.type]) return false
    if (event.car?.carIdx === favorite || event.otherCar?.carIdx === favorite) return true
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

  private showNextBanner(): void {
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

  private update(patch: Partial<DirectorState>): DirectorState {
    this.state = { ...this.state, ...patch }
    this.host.publish(this.state)
    return this.state
  }
}
