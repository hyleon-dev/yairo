import type { CSSProperties } from 'react'
import { BROADCAST_SCENE_SIZE, type BroadcastGraphicId, type BroadcastSceneId } from '../../../shared/director'
import type { DirectorBridge } from './useDirectorBridge'
import { GraphicSlot } from './GraphicSlot'

interface SceneItem {
  id: BroadcastGraphicId
  // Size inside the scene, 1 = reference size of the graphic.
  scale?: number
}

// Absolute box on the 1920 x 1080 canvas. Its graphics stack in a column,
// so graphics that are off air take no space.
interface SceneZone {
  box: CSSProperties
  align: 'start' | 'center' | 'end'
  bottom?: boolean
  items: SceneItem[]
}

const FULL: CSSProperties = { inset: 0 }

// Positions fit the reference sizes in shared/director.ts. Fullscreen graphics come last, so they are on top.
const SCENES: Record<BroadcastSceneId, SceneZone[]> = {
  race: [
    { box: { left: 0, top: 0 }, align: 'start', items: [{ id: 'tower' }] },
    { box: { top: 16, left: 480, right: 480 }, align: 'center', items: [{ id: 'banner' }] },
    {
      box: { top: 16, right: 16 },
      align: 'end',
      items: [
        { id: 'replay' },
        { id: 'trackmap', scale: 0.5 },
        { id: 'videoFeed', scale: 0.5 },
        { id: 'radio', scale: 0.8 }
      ]
    },
    {
      box: { bottom: 24, left: 400, right: 400 },
      align: 'center',
      bottom: true,
      items: [{ id: 'battle' }, { id: 'gaps' }, { id: 'lowerThird' }]
    },
    { box: FULL, align: 'center', items: [{ id: 'intro' }] },
    { box: FULL, align: 'start', items: [{ id: 'classification' }] }
  ],
  duel: [
    {
      box: { top: 16, left: 16 },
      align: 'start',
      items: [{ id: 'sessionBar', scale: 0.7 }, { id: 'replay' }, { id: 'radio', scale: 0.8 }]
    },
    {
      box: { top: 16, left: 0, right: 0 },
      align: 'center',
      items: [{ id: 'battle', scale: 1.2 }, { id: 'banner' }, { id: 'lowerThird' }]
    },
    { box: { top: 16, right: 16 }, align: 'end', items: [{ id: 'trackmap', scale: 0.5 }] },
    { box: { bottom: 16, left: 16 }, align: 'start', bottom: true, items: [{ id: 'compare', scale: 0.85 }] },
    { box: { bottom: 16, right: 16 }, align: 'end', bottom: true, items: [{ id: 'laps', scale: 0.85 }] },
    { box: FULL, align: 'center', items: [{ id: 'intro' }] },
    { box: FULL, align: 'start', items: [{ id: 'classification' }] }
  ],
  endurance: [
    { box: { left: 0, top: 0 }, align: 'start', items: [{ id: 'tower' }] },
    { box: { top: 16, left: 400, right: 640 }, align: 'center', items: [{ id: 'sessionBar', scale: 0.8 }, { id: 'banner' }] },
    {
      box: { top: 16, right: 16 },
      align: 'end',
      items: [{ id: 'replay' }, { id: 'classLeaders', scale: 0.9 }, { id: 'trackmap', scale: 0.5 }, { id: 'radio', scale: 0.8 }]
    },
    { box: { bottom: 16, right: 16 }, align: 'end', bottom: true, items: [{ id: 'raceControl', scale: 0.9 }] },
    {
      box: { bottom: 24, left: 400, right: 640 },
      align: 'center',
      bottom: true,
      items: [
        { id: 'battle', scale: 0.85 },
        { id: 'gaps', scale: 0.75 },
        { id: 'lowerThird', scale: 0.9 },
        { id: 'cameraCar', scale: 0.8 }
      ]
    },
    { box: FULL, align: 'center', items: [{ id: 'intro' }] },
    { box: FULL, align: 'start', items: [{ id: 'classification' }] }
  ]
}

const ALIGN: Record<SceneZone['align'], string> = { start: 'flex-start', center: 'center', end: 'flex-end' }

interface SceneViewProps {
  id: BroadcastSceneId
  scale: number
  bridge: DirectorBridge
  cameraWindow: boolean
}

export function SceneView({ id, scale, bridge, cameraWindow }: SceneViewProps) {
  return (
    <div className="bc-scene" style={{ ...BROADCAST_SCENE_SIZE, zoom: scale }}>
      {SCENES[id].map((zone, index) => {
        const centered = zone.box === FULL && zone.align === 'center'
        return (
          <div
            key={index}
            className="bc-scene-zone"
            style={{
              ...zone.box,
              alignItems: ALIGN[zone.align],
              justifyContent: centered ? 'center' : zone.bottom ? 'flex-end' : 'flex-start'
            }}
          >
            {zone.items.map((item) => (
              <div key={item.id} style={item.scale ? { zoom: item.scale } : undefined}>
                <GraphicSlot id={item.id} bridge={bridge} cameraWindow={cameraWindow} />
              </div>
            ))}
          </div>
        )
      })}
    </div>
  )
}
