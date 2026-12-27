import { IPC, wsUrl, type AppConfig, type SetupCoverState } from '../../../shared/types'
import { registerServiceWorker } from '../../overlay/src/serverPage'
import { DEFAULT_COVER_IMAGE, SetupCover } from './cover'
import './page.css'

const RECONNECT_MS = 1000

const element = document.getElementById('cover')!
const cover = new SetupCover(element)
let imageUrl: string | null | undefined
let wasLost = false

function connect(): void {
  const socket = new WebSocket(wsUrl(window.location.host, 'setup'))
  socket.addEventListener('message', (event) => {
    const { channel, payload } = JSON.parse(event.data as string) as { channel: string; payload: unknown }
    switch (channel) {
      case IPC.SETUP_VISIBLE:
        element.classList.toggle('visible', payload === true)
        // An update may have changed the code, but loading while the setup is open would reveal it.
        if (wasLost && payload !== true) window.location.reload()
        break
      case IPC.SETUP_COVER: {
        const url = (payload as SetupCoverState).customImage ?? DEFAULT_COVER_IMAGE
        if (url !== imageUrl) cover.setImage(url)
        imageUrl = url
        break
      }
      case IPC.CONFIG_UPDATED:
        cover.setAccentColor((payload as AppConfig).accentColor)
        break
    }
  })
  // Keeps the last state while YAiRO is away, so a restart does not reveal the setup.
  socket.addEventListener('close', () => {
    wasLost = true
    setTimeout(connect, RECONNECT_MS)
  })
}

registerServiceWorker()
connect()
