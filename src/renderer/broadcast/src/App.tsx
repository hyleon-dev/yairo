import { useEffect, useState } from 'react'
import {
  BROADCAST_GRAPHICS,
  BROADCAST_SCENE_SIZE,
  BROADCAST_SCENES,
  fitScale,
  graphicAlign,
  type AlignX,
  type AlignY
} from '../../../shared/director'
import { useDirectorBridge } from './useDirectorBridge'
import { GraphicSlot, useCameraWindow } from './GraphicSlot'
import { SceneView } from './SceneView'

const params = new URLSearchParams(window.location.search)
const graphic = BROADCAST_GRAPHICS.find((entry) => entry.id === params.get('graphic'))
const scene = BROADCAST_SCENES.find((entry) => entry.id === params.get('scene'))

const JUSTIFY: Record<AlignX, string> = { left: 'flex-start', center: 'center', right: 'flex-end' }
const ALIGN_ITEMS: Record<AlignY, string> = { top: 'flex-start', middle: 'center', bottom: 'flex-end' }

function useViewport(): { width: number; height: number } {
  const [viewport, setViewport] = useState({ width: window.innerWidth, height: window.innerHeight })
  useEffect(() => {
    const update = () => setViewport({ width: window.innerWidth, height: window.innerHeight })
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])
  return viewport
}

export default function App() {
  const bridge = useDirectorBridge()
  const cameraWindow = useCameraWindow(bridge)
  const viewport = useViewport()

  if (scene) {
    return (
      <div className="bc-root" style={{ justifyContent: 'center', alignItems: 'center' }}>
        <SceneView id={scene.id} scale={fitScale(viewport, BROADCAST_SCENE_SIZE)} bridge={bridge} cameraWindow={cameraWindow} />
      </div>
    )
  }
  if (!graphic) return null

  // The root fills the OBS source. The graphic is zoomed so its reference box fits in, then aligned in it.
  const align = graphicAlign(bridge.settings, graphic.id)
  return (
    <div className="bc-root" style={{ justifyContent: JUSTIFY[align.x], alignItems: ALIGN_ITEMS[align.y] }}>
      <div style={{ zoom: fitScale(viewport, graphic) }}>
        <GraphicSlot id={graphic.id} bridge={bridge} cameraWindow={cameraWindow} />
      </div>
    </div>
  )
}
