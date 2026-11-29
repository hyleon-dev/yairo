import { useState } from 'react'
import { Check, Link } from 'lucide-react'
import { OVERLAY_SERVER_PORT } from '../../../shared/types'
import {
  BROADCAST_SCENE_SIZE,
  BROADCAST_SCENES,
  broadcastScenePath,
  sourceScaleKey,
  type BroadcastSceneId,
  type DirectorSettings
} from '../../../shared/director'
import { messages } from '../../../shared/messages'
import { SizeCalculator, scaledSize } from './SizeCalculator'

const m = messages.director

function sceneUrl(id: BroadcastSceneId): string {
  return `http://127.0.0.1:${OVERLAY_SERVER_PORT}${broadcastScenePath(id)}`
}

export function ScenesList({ settings }: { settings: DirectorSettings | null }) {
  const [copiedId, setCopiedId] = useState<BroadcastSceneId | null>(null)

  const copyUrl = (id: BroadcastSceneId) => {
    void window.overlayApi.copyToClipboard(sceneUrl(id))
    setCopiedId(id)
    setTimeout(() => setCopiedId((current) => (current === id ? null : current)), 1500)
  }

  return (
    <div className="director-graphics">
      {BROADCAST_SCENES.map((scene) => {
        const url = sceneUrl(scene.id)
        const key = sourceScaleKey(scene.id, 'scene')
        const percent = settings?.sourceScale[key] ?? 100
        const { width, height } = BROADCAST_SCENE_SIZE
        return (
          <div key={scene.id} className="director-graphic">
            <div className="director-graphic-top">
              <span className="director-graphic-name">{scene.name}</span>
            </div>
            <div className="director-graphic-source">
              <span className="director-graphic-size" title={m.sizeHint}>
                {scaledSize(width, height, percent)}
                {percent !== 100 && <small> ({percent} %)</small>}
              </span>
              <SizeCalculator
                name={scene.name}
                width={width}
                height={height}
                percent={percent}
                onPercent={(value) => window.overlayApi.director.setSettings('sourceScale', { [key]: value })}
              />
              <button
                type="button"
                className="overlay-in-line-button"
                title={`${m.copyUrl}: ${url}`}
                onClick={() => copyUrl(scene.id)}
              >
                {copiedId === scene.id ? <Check style={{ color: 'var(--color-success)' }} /> : <Link />}
              </button>
            </div>
            <div className="director-scene-desc">{scene.description}</div>
          </div>
        )
      })}
    </div>
  )
}
