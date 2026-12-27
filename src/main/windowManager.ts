import { app, BrowserWindow, screen } from 'electron'
import { join } from 'path'
import { pathToFileURL } from 'url'
import { is } from './utils'
import { OVERLAY_WINDOW_ARG, type OverlayBounds, type OverlayConfig, type OverlayId } from '../shared/types'

import icon from '../../resources/icon.png?asset'

const PRELOAD_PATH = join(__dirname, '../preload/index.js')

const MIN_CONTENT_DIMENSION = 20
// An overlay counts as visible if at least this much of it is on a display.
const MIN_VISIBLE_PX = 40

function intersects(a: OverlayBounds, b: OverlayBounds, minPx: number): boolean {
  const width = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)
  const height = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)
  return width >= Math.min(minPx, a.width) && height >= Math.min(minPx, a.height)
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, Math.max(min, max)))
}

// Moves bounds onto the primary display if no display shows enough of them.
// Only the window is moved. The saved position stays, e.g. for a monitor that is unplugged for now.
function fitOntoDisplays(bounds: OverlayBounds): OverlayBounds {
  if (screen.getAllDisplays().some((display) => intersects(bounds, display.workArea, MIN_VISIBLE_PX))) return bounds
  const area = screen.getPrimaryDisplay().workArea
  return {
    ...bounds,
    x: clamp(bounds.x, area.x, area.x + area.width - bounds.width),
    y: clamp(bounds.y, area.y, area.y + area.height - bounds.height)
  }
}

function bringToFront(win: BrowserWindow): void {
  if (win.isMinimized()) win.restore()
  win.focus()
}

type RendererEntry = 'control' | 'overlay' | 'director'

export class WindowManager {
  controlWindow: BrowserWindow | null = null
  directorWindow: BrowserWindow | null = null
  private overlayWindows = new Map<OverlayId, BrowserWindow>()
  private editMode = false
  // Set by the TV director. New overlay windows start hidden too.
  private overlaysHidden = false

  // --- Control Center -----------------------------------------------

  createControlWindow(
    bounds?: OverlayBounds | null,
    onBoundsChanged?: (bounds: OverlayBounds) => void
  ): BrowserWindow {
    const MIN_CONTROL_WINDOW_WIDTH = 660
    const MIN_CONTROL_WINDOW_HEIGHT = 640
    const DEFAULT_CONTROL_WINDOW_WIDTH = 960
    const DEFAULT_CONTROL_WINDOW_HEIGHT = 760

    const win = new BrowserWindow({
      x: bounds?.x,
      y: bounds?.y,
      width: bounds?.width ?? DEFAULT_CONTROL_WINDOW_WIDTH,
      height: bounds?.height ?? DEFAULT_CONTROL_WINDOW_HEIGHT,
      minWidth: MIN_CONTROL_WINDOW_WIDTH,
      minHeight: MIN_CONTROL_WINDOW_HEIGHT,
      title: 'iRacing Overlay - Control Center',
      autoHideMenuBar: true,
      icon,
      webPreferences: {
        preload: PRELOAD_PATH,
        sandbox: true
      }
    })

    this.loadRenderer(win, 'control')

    win.on('closed', () => {
      this.controlWindow = null
      // Control Center is the main window: closing it should quit the
      // whole app (including all overlay windows), not just this one window.
      app.quit()
    })

    // Persist position/size after a manual move/resize
    const reportBounds = () => onBoundsChanged?.(win.getBounds())
    win.on('moved', reportBounds)
    win.on('resized', reportBounds)

    this.controlWindow = win
    return win
  }

  focusControlWindow(): void {
    if (this.controlWindow) bringToFront(this.controlWindow)
  }

  // --- TV director --------------------------------------------------

  // Focuses the open window instead of opening a second one.
  openDirectorWindow(
    bounds: OverlayBounds | null,
    onBoundsChanged: (bounds: OverlayBounds) => void,
    onClosed: () => void
  ): void {
    const existing = this.directorWindow
    if (existing && !existing.isDestroyed()) {
      bringToFront(existing)
      return
    }

    const MIN_WIDTH = 720
    const MIN_HEIGHT = 560
    const win = new BrowserWindow({
      ...(bounds ? fitOntoDisplays(bounds) : { width: 1440, height: 900 }),
      minWidth: MIN_WIDTH,
      minHeight: MIN_HEIGHT,
      title: 'YAiRO - TV Director',
      autoHideMenuBar: true,
      icon,
      webPreferences: {
        preload: PRELOAD_PATH,
        sandbox: true
      }
    })

    this.loadRenderer(win, 'director')

    const reportBounds = () => onBoundsChanged(win.getBounds())
    win.on('moved', reportBounds)
    win.on('resized', reportBounds)
    win.on('closed', () => {
      this.directorWindow = null
      onClosed()
    })

    this.directorWindow = win
  }

  // Hides or shows all open overlay windows. Closed (disabled) overlays stay closed.
  setOverlaysHidden(hidden: boolean): void {
    this.overlaysHidden = hidden
    for (const win of this.overlayWindows.values()) {
      if (win.isDestroyed()) continue
      if (hidden) win.hide()
      else win.showInactive()
    }
  }

  // --- Overlays -------------------------------------------------------

  createOverlayWindow(
    config: OverlayConfig,
    onBoundsChanged?: (id: OverlayId, bounds: OverlayConfig['bounds']) => void
  ): BrowserWindow {
    const existing = this.overlayWindows.get(config.id)
    if (existing && !existing.isDestroyed()) return existing

    const bounds = fitOntoDisplays(config.bounds)
    const win = new BrowserWindow({
      ...bounds,
      show: !this.overlaysHidden,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      alwaysOnTop: true,
      skipTaskbar: true,
      resizable: false,
      fullscreenable: false,
      // Overlay should stay on top of fullscreen games:
      focusable: false,
      webPreferences: {
        preload: PRELOAD_PATH,
        additionalArguments: [OVERLAY_WINDOW_ARG],
        sandbox: true
      }
    })

    // "screen-saver" level sits above most exclusive fullscreen applications.
    win.setAlwaysOnTop(true, 'screen-saver')
    win.setIgnoreMouseEvents(true, { forward: true }) // default: click-through

    win.loadURL(this.rendererUrl('overlay', { overlay: config.id }))

    win.on('closed', () => {
      this.overlayWindows.delete(config.id)
    })

    // Report the new position back after a drag in edit mode, so it can be persisted.
    // Outside edit mode, a size change can only come from setOverlayContentSize() (auto-fit).
    // That shouldn't be persisted as if the user had chosen that size.
    const reportBounds = () => {
      if (!this.editMode) return
      onBoundsChanged?.(config.id, win.getBounds())
    }
    win.on('moved', reportBounds)
    win.on('resized', reportBounds)

    this.overlayWindows.set(config.id, win)
    return win
  }

  closeOverlayWindow(id: OverlayId): void {
    const win = this.overlayWindows.get(id)
    win?.close()
  }

  getOverlayWindow(id: OverlayId): BrowserWindow | undefined {
    return this.overlayWindows.get(id)
  }

  getAllOverlayWindows(): BrowserWindow[] {
    return Array.from(this.overlayWindows.values())
  }

  // Same as getAllOverlayWindows(), but keeps the id association
  getAllOverlayEntries(): Array<{ id: OverlayId; window: BrowserWindow }> {
    return Array.from(this.overlayWindows.entries()).map(([id, window]) => ({ id, window }))
  }

  // Globally controls whether overlays let mouse clicks through (live mode)
  // or capture them (edit mode, for dragging).
  // Overlays are never resizable by mouse. Position only changes via drag
  // (-webkit-app-region: drag) or the scale setting.
  setEditMode(enabled: boolean): void {
    this.editMode = enabled
    for (const win of this.overlayWindows.values()) {
      win.setIgnoreMouseEvents(!enabled, { forward: true })
      // Make focusable in edit mode. Otherwise windows are hard to grab on Windows.
      win.setFocusable(enabled)
    }
  }

  setOverlayBounds(id: OverlayId, bounds: OverlayConfig['bounds']): void {
    const win = this.overlayWindows.get(id)
    win?.setBounds(bounds)
  }

  // For a preset or simulator switch. Moves the window into view if its saved position is off all displays.
  // Only the position changes. Auto-fit sets the size, and the content does not report again if its size stays the same.
  placeOverlay(id: OverlayId, bounds: OverlayConfig['bounds']): void {
    const win = this.overlayWindows.get(id)
    if (!win || win.isDestroyed()) return
    const { width, height } = win.getBounds()
    win.setBounds(fitOntoDisplays({ x: bounds.x, y: bounds.y, width, height }))
  }

  // Uses the real window size of open overlays, since auto-fit can differ from the saved size.
  centeredBounds(overlay: OverlayConfig): OverlayBounds {
    const win = this.overlayWindows.get(overlay.id)
    const { width, height } = win && !win.isDestroyed() ? win.getBounds() : overlay.bounds
    const area = screen.getPrimaryDisplay().workArea
    return {
      x: area.x + Math.round((area.width - width) / 2),
      y: area.y + Math.round((area.height - height) / 2),
      width,
      height
    }
  }

  // Resizes an overlay window to the actual rendered size of its content.
  // This way, e.g. Standings with many drivers isn't cut off.
  // Only active in live mode. Edit mode intentionally freezes the size, so
  // continuous auto-fit reports don't fight the user dragging the window around.
  // `force` overrides that for a scale change (see useReportContentSize.ts).
  // Changing the scale setting changes the content's actual rendered size,
  // even while in edit mode. So the window needs to follow along live,
  // otherwise it drifts out of sync with the visibly (re-)scaled content.
  setOverlayContentSize(id: OverlayId, width: number, height: number, force = false): void {
    const win = this.overlayWindows.get(id)
    if (!win || win.isDestroyed()) return
    if (this.editMode && !force) return
    // Ignore degenerate reports (e.g. a transient 0x0 layout measurement during
    // a session change). Applying one would shrink the window until it's invisible.
    // Static content may not trigger another resize report, so it could stay
    // stuck that way until edit mode is toggled.
    if (width < MIN_CONTENT_DIMENSION || height < MIN_CONTENT_DIMENSION) return

    const bounds = win.getBounds()
    if (bounds.width === width && bounds.height === height) return

    win.setBounds({ x: bounds.x, y: bounds.y, width, height })
  }

  // --- shared loading logic for the two renderer bundles --------------

  private loadRenderer(win: BrowserWindow, entry: RendererEntry, params?: Record<string, string>) {
    win.loadURL(this.rendererUrl(entry, params))
  }

  private rendererUrl(entry: RendererEntry, params?: Record<string, string>): string {
    const query = params ? '?' + new URLSearchParams(params).toString() : ''

    if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
      // electron-vite's dev server has root=src/renderer (see electron.vite.config.ts),
      // so paths are relative to that: /<entry>/index.html
      return `${process.env['ELECTRON_RENDERER_URL']}/${entry}/index.html${query}`
    }

    return pathToFileURL(join(__dirname, `../renderer/${entry}/index.html`)).href + query
  }
}
