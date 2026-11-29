import { useEffect, useState } from 'react'
import {
  DEFAULT_OVERLAY_SETTINGS,
  DEFAULT_SIMULATOR,
  IPC,
  overlaySettingsChannel,
  wsUrl,
  type AnyOverlaySettings,
  type AppConfig,
  type ColorCorrectionMode,
  type ConnectionStatus,
  type FlagsData,
  type OverlayId,
  type RelativeData,
  type SimulatorId,
  type StandingsData,
  type TelemetryData,
  type TrackMapData,
  type TrackShape
} from '../../../shared/types'
import { hexToRgbTriplet } from '../../../shared/color'
import { COLOR_CORRECTION_FILTER_SVG_ID, COLOR_CORRECTION_FILTER_SVG_MARKUP, colorCorrectionFilterId } from '../../../shared/colorCorrectionFilters'

export interface OverlayBridgeState {
  telemetry: TelemetryData | null
  standings: StandingsData | null
  relative: RelativeData | null
  trackMap: TrackMapData | null
  trackShape: TrackShape | null
  flags: FlagsData | null
  editMode: boolean
  settings: AnyOverlaySettings
  // s, <= 0 = no target set. Global (part of AppConfig), see its doc comment in shared/types.ts.
  targetLapTimeSec: number
  // Selected sim from the config. Payloads carry their own sim, this covers the time without data.
  simulator: SimulatorId
  connected: boolean
}

// Applied directly here, not returned as state. This way every overlay
// window picks up a live accent color change without every overlay's App
// needing its own effect for it.
function applyAccentColor(hex: string): void {
  document.documentElement.style.setProperty('--color-accent', hex)
  document.documentElement.style.setProperty('--color-accent-rgb', hexToRgbTriplet(hex))
}

// Only ever called from subscribeViaElectron, the real overlay window this
// user is looking at. Deliberately never called from subscribeViaWebSocket.
// This way a stream viewer hitting the OBS/browser URL keeps seeing normal
// colors.
function applyColorCorrectionMode(mode: ColorCorrectionMode): void {
  if (!document.getElementById(COLOR_CORRECTION_FILTER_SVG_ID)) {
    document.body.insertAdjacentHTML('beforeend', COLOR_CORRECTION_FILTER_SVG_MARKUP)
  }
  document.documentElement.style.filter = mode === 'none' ? '' : `url(#${colorCorrectionFilterId(mode)})`
}

// Overlays run either as Electron BrowserWindow (window.overlayApi via
// contextBridge) or as plain browser page (see overlayServer.ts).
// For a browser page, window.overlayApi doesn't exist, so the data is instead
// pulled via WebSocket. This branch decides once on mount which channel to use.
export function useOverlayBridge(overlayId: OverlayId): OverlayBridgeState {
  const [telemetry, setTelemetry] = useState<TelemetryData | null>(null)
  const [standings, setStandings] = useState<StandingsData | null>(null)
  const [relative, setRelative] = useState<RelativeData | null>(null)
  const [trackMap, setTrackMap] = useState<TrackMapData | null>(null)
  const [trackShape, setTrackShape] = useState<TrackShape | null>(null)
  const [flags, setFlags] = useState<FlagsData | null>(null)
  const [editMode, setEditMode] = useState(false)
  const [settings, setSettings] = useState<AnyOverlaySettings>(DEFAULT_OVERLAY_SETTINGS[overlayId])
  const [targetLapTimeSec, setTargetLapTimeSec] = useState(0)
  const [simulator, setSimulator] = useState<SimulatorId>(DEFAULT_SIMULATOR)
  const [connected, setConnected] = useState(false)

  useEffect(() => {
    const setters = {
      setTelemetry, setStandings, setRelative, setTrackMap, setTrackShape, setFlags, setEditMode, setSettings, setTargetLapTimeSec,
      setSimulator, setConnected
    }
    return window.overlayApi
      ? subscribeViaElectron(overlayId, setters)
      : subscribeViaWebSocket(overlayId, setters)
  }, [overlayId])

  return { telemetry, standings, relative, trackMap, trackShape, flags, editMode, settings, targetLapTimeSec, simulator, connected }
}

interface Setters {
  setTelemetry: (d: TelemetryData | null) => void
  setStandings: (d: StandingsData | null) => void
  setRelative: (d: RelativeData | null) => void
  setTrackMap: (d: TrackMapData | null) => void
  setTrackShape: (d: TrackShape | null) => void
  setFlags: (d: FlagsData | null) => void
  setEditMode: (v: boolean) => void
  setSettings: (s: AnyOverlaySettings) => void
  setTargetLapTimeSec: (v: number) => void
  setSimulator: (v: SimulatorId) => void
  setConnected: (v: boolean) => void
}

function subscribeViaElectron(
  overlayId: OverlayId,
  {
    setTelemetry, setStandings, setRelative, setTrackMap, setTrackShape, setFlags, setEditMode, setSettings, setTargetLapTimeSec,
    setSimulator, setConnected
  }: Setters
): () => void {
  const unsubTelemetry = window.overlayApi.onTelemetry(setTelemetry)
  const unsubStandings = window.overlayApi.onStandings(setStandings)
  const unsubRelative = window.overlayApi.onRelative(setRelative)
  const unsubTrackMap = window.overlayApi.onTrackMap(setTrackMap)
  const unsubTrackShape = window.overlayApi.onTrackShape(setTrackShape)
  const unsubFlags = window.overlayApi.onFlags(setFlags)
  const unsubConfig = window.overlayApi.onConfigUpdated((cfg: AppConfig) => {
    setEditMode(cfg.editMode)
    applyAccentColor(cfg.accentColor)
    applyColorCorrectionMode(cfg.colorCorrectionMode)
    setTargetLapTimeSec(cfg.targetLapTimeSec)
    setSimulator(cfg.simulator)
  })
  const unsubSettings = window.overlayApi.onOverlaySettings(overlayId, setSettings)
  const unsubConnection = window.overlayApi.onConnectionStatus((status: ConnectionStatus) => {
    setConnected(status.connected)
    if (!status.connected) {
      setTelemetry(null)
      setStandings(null)
      setRelative(null)
      setTrackMap(null)
      setFlags(null)
    }
  })

  window.overlayApi.getConfig().then((cfg) => {
    setEditMode(cfg.editMode)
    applyAccentColor(cfg.accentColor)
    applyColorCorrectionMode(cfg.colorCorrectionMode)
    setTargetLapTimeSec(cfg.targetLapTimeSec)
    setSimulator(cfg.simulator)
  })
  window.overlayApi.getOverlaySettings(overlayId).then(setSettings)
  window.overlayApi.getTrackShape().then(setTrackShape)
  window.overlayApi.getConnectionStatus().then((status) => setConnected(status.connected))

  return () => {
    unsubTelemetry()
    unsubStandings()
    unsubRelative()
    unsubTrackMap()
    unsubTrackShape()
    unsubFlags()
    unsubConfig()
    unsubSettings()
    unsubConnection()
  }
}

function subscribeViaWebSocket(
    overlayId: OverlayId,
    {
      setTelemetry, setStandings, setRelative, setTrackMap, setTrackShape, setFlags, setEditMode, setSettings, setTargetLapTimeSec,
      setSimulator, setConnected
    }: Setters
): () => void {
  // No edit mode/dragging in the browser
  setEditMode(false)

  const settingsChannel = overlaySettingsChannel(overlayId)
  const socket = new WebSocket(wsUrl(window.location.host, 'overlay'))

  socket.addEventListener('message', (event) => {
    const {channel, payload} = JSON.parse(event.data as string) as { channel: string; payload: unknown }
    switch (channel) {
      case IPC.TELEMETRY_UPDATE:
        setTelemetry(payload as TelemetryData)
        break
      case IPC.STANDINGS_UPDATE:
        setStandings(payload as StandingsData)
        break
      case IPC.RELATIVE_UPDATE:
        setRelative(payload as RelativeData)
        break
      case IPC.TRACKMAP_UPDATE:
        setTrackMap(payload as TrackMapData)
        break
      case IPC.TRACK_SHAPE_UPDATE:
        setTrackShape(payload as TrackShape | null)
        break
      case IPC.FLAGS_UPDATE:
        setFlags(payload as FlagsData)
        break
      case IPC.CONNECTION_STATUS:
        setConnected((payload as ConnectionStatus).connected)
        if (!(payload as ConnectionStatus).connected) {
          setTelemetry(null)
          setStandings(null)
          setRelative(null)
          setTrackMap(null)
          setFlags(null)
        }
        break
      case IPC.CONFIG_UPDATED:
        // accentColor is a branding choice. It is applied for OBS/browser
        // viewers too. colorCorrectionMode is a personal accessibility
        // setting. It is intentionally NOT applied here, see
        // applyColorCorrectionMode()'s doc comment above.
        applyAccentColor((payload as AppConfig).accentColor)
        setTargetLapTimeSec((payload as AppConfig).targetLapTimeSec)
        setSimulator((payload as AppConfig).simulator)
        break
      case settingsChannel:
        setSettings(payload as AnyOverlaySettings)
        break
    }
  })

  return () => socket.close()
}
