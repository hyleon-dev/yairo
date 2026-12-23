import { useState } from 'react'
import { Check, Link } from 'lucide-react'
import { OVERLAY_SERVER_PORT } from '../../../shared/types'
import { messages } from '../../../shared/messages'
import { BROADCAST_GRAPHICS } from '../../../shared/director'

const m = messages.director

const BASE_URL = `http://127.0.0.1:${OVERLAY_SERVER_PORT}/api/director`

// Keep in sync with src/main/director/directorApi.ts.
const ENDPOINTS: [string, string][] = [
  ['GET /state', 'State, cars and classes as JSON'],
  [`POST /graphic/<${BROADCAST_GRAPHICS.map((graphic) => graphic.id).join('|')}>/<on|off|toggle>`, 'Graphic on/off air'],
  ['POST /camera/<carIdx>', 'Camera to a car'],
  ['POST /camera/number/<number>', 'Camera to a car number'],
  ['POST /camera/favorite', 'Camera to the favorite car'],
  ['POST /camera/<incident|leader|exciting>', 'Special camera (LMU: only leader)'],
  ['POST /sim/ui/<show|hide|toggle>', 'iRacing UI (clean feed)'],
  ['POST /camera/battle/closest', 'Camera to the attacker of the closest battle'],
  ['POST /battle?a=<carIdx>&b=<carIdx>', 'Battle pair (or ?aNumber=..&bNumber=..)'],
  ['POST /battle/clear', 'Clear the battle pair'],
  ['POST /battle/closest', 'Battle pair = closest battle (tower main class, else whole field)'],
  ['POST /focus/<carIdx> | /focus/number/<number> | /focus/clear', 'Driver for the gaps graphic'],
  ['POST /favorite/<carIdx> | /favorite/number/<number> | /favorite/clear', 'Favorite car'],
  ['POST /lowerthird/<carIdx> | /lowerthird/number/<number> | /lowerthird/clear', 'Driver of the lower third'],
  ['POST /pitwindow/<carIdx> | /pitwindow/number/<number> | /pitwindow/clear', 'Car of the pit window (clear = favorite)'],
  ['POST /livelap/<carIdx> | /livelap/number/<number> | /livelap/clear', 'Car of the live lap (clear = camera car)'],
  ['POST /stints/<carIdx> | /stints/number/<number> | /stints/clear', 'Car of the stint history (clear = favorite)'],
  ['POST /history/<carIdx,carIdx> | /history/number/<nr,nr> | /history/auto', 'Cars of the history charts, up to 6'],
  ['POST /event/latest/show', 'Newest event into the banner'],
  ['POST /replay/event/<id> | /replay/latest', 'Event as instant replay (iRacing)'],
  ['POST /replay/highlights', 'Play the ticked events one after the other'],
  ['POST /replay/mark', 'Mark the current moment in the event log'],
  ['POST /replay/live', 'Stop the replay, back to live'],
  ['POST /overlays/<show|hide|toggle>', 'Normal overlays'],
  ['POST /tower/mode/<next|interval|gap|last|best|pits|positions|tires|p2p>', 'Tower value'],
  ['POST /tower/class/<next|classId>', 'Tower main class']
]

export function ApiInfo({ onCopy }: { onCopy: (text: string) => void }) {
  const [copied, setCopied] = useState(false)
  const copy = () => {
    onCopy(BASE_URL)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }
  return (
    <div className="director-api">
      <div className="director-api-base">
        <code>{BASE_URL}</code>
        <button type="button" className="overlay-in-line-button" title={m.copyUrl} onClick={copy}>
          {copied ? <Check style={{ color: 'var(--color-success)' }} /> : <Link />}
        </button>
      </div>
      <details>
        <summary>{m.apiEndpoints}</summary>
        <table className="director-api-table">
          <tbody>
            {ENDPOINTS.map(([path, text]) => (
              <tr key={path}>
                <td>
                  <code>{path}</code>
                </td>
                <td>{text}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </div>
  )
}
