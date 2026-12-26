import { useEffect, useState } from 'react'
import { IPC, wsUrl, type TrackShape } from '../../../shared/types'
import {
  inactiveDirectorState,
  type DirectorCarStints,
  type DirectorEvent,
  type DirectorFrame,
  type DirectorHistory,
  type DirectorSettings,
  type DirectorState
} from '../../../shared/director'
import type { VideoFeed } from '../../../shared/videoFeeds'

const RECONNECT_DELAY_MS = 2000

// The server writes { channel, payload } in this order, so frames can be found without parsing.
const FRAME_PREFIX = `{"channel":"${IPC.DIRECTOR_FRAME}"`

export interface DirectorBridge {
  state: DirectorState
  frame: DirectorFrame | null
  settings: DirectorSettings | null
  // Newest first.
  events: DirectorEvent[]
  // LMU only, null for iRacing (bundled maps by trackId).
  trackShape: TrackShape | null
  // Stints of the chosen car (state.stintsCarIdx, else the favorite).
  stints: DirectorCarStints | null
  history: DirectorHistory | null
  videoFeeds: VideoFeed[]
}

// Broadcast graphics only run as OBS/browser pages, so data always comes via WebSocket.
// Reconnects on its own, e.g. when the app starts after OBS.
export function useDirectorBridge(): DirectorBridge {
  const [state, setState] = useState<DirectorState>(inactiveDirectorState())
  const [frame, setFrame] = useState<DirectorFrame | null>(null)
  const [settings, setSettings] = useState<DirectorSettings | null>(null)
  const [events, setEvents] = useState<DirectorEvent[]>([])
  const [trackShape, setTrackShape] = useState<TrackShape | null>(null)
  const [stints, setStints] = useState<DirectorCarStints | null>(null)
  const [history, setHistory] = useState<DirectorHistory | null>(null)
  const [videoFeeds, setVideoFeeds] = useState<VideoFeed[]>([])

  useEffect(() => {
    let socket: WebSocket | null = null
    let reconnectTimer: ReturnType<typeof setTimeout> | undefined
    let disposed = false
    // Only the newest frame is parsed and drawn per animation frame. A page that is slower
    // than the data (e.g. many OBS sources in one process) then skips frames instead of lagging behind.
    let pendingFrame: string | null = null
    let frameRequest: number | undefined

    const applyFrame = () => {
      frameRequest = undefined
      if (disposed || pendingFrame === null) return
      const data = pendingFrame
      pendingFrame = null
      setFrame((JSON.parse(data) as { payload: DirectorFrame | null }).payload)
    }

    const connect = () => {
      const current = new WebSocket(wsUrl(window.location.host, 'director'))
      socket = current
      current.addEventListener('message', (event) => {
        // Events of an old socket, e.g. after the StrictMode remount in dev, must not touch the state.
        if (disposed || current !== socket) return
        const data = event.data as string
        if (data.startsWith(FRAME_PREFIX)) {
          pendingFrame = data
          frameRequest ??= requestAnimationFrame(applyFrame)
          return
        }
        const { channel, payload } = JSON.parse(data) as { channel: string; payload: unknown }
        if (channel === IPC.DIRECTOR_STATE) setState(payload as DirectorState)
        else if (channel === IPC.DIRECTOR_SETTINGS) setSettings(payload as DirectorSettings)
        else if (channel === IPC.DIRECTOR_EVENTS) setEvents(payload as DirectorEvent[])
        else if (channel === IPC.DIRECTOR_TRACK_SHAPE) setTrackShape(payload as TrackShape | null)
        else if (channel === IPC.DIRECTOR_STINTS) setStints(payload as DirectorCarStints | null)
        else if (channel === IPC.DIRECTOR_HISTORY) setHistory(payload as DirectorHistory | null)
        else if (channel === IPC.DIRECTOR_VIDEO_FEEDS) setVideoFeeds(payload as VideoFeed[])
      })
      current.addEventListener('close', () => {
        if (disposed || current !== socket) return
        pendingFrame = null
        setState(inactiveDirectorState())
        setFrame(null)
        reconnectTimer = setTimeout(connect, RECONNECT_DELAY_MS)
      })
    }

    connect()
    return () => {
      disposed = true
      clearTimeout(reconnectTimer)
      if (frameRequest !== undefined) cancelAnimationFrame(frameRequest)
      socket?.close()
    }
  }, [])

  return { state, frame, settings, events, trackShape, stints, history, videoFeeds }
}
