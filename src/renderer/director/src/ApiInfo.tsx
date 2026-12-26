import { useState } from 'react'
import { Check, Link } from 'lucide-react'
import { OVERLAY_SERVER_PORT } from '../../../shared/types'
import { messages } from '../../../shared/messages'
import { BROADCAST_GRAPHICS } from '../../../shared/director'
import {
  apiFieldHint,
  CAMERA_API_TARGETS,
  GRAPHIC_API_FIELDS,
  SETTINGS_API_FIELDS,
  STATE_API_FIELDS,
  type ApiFields
} from '../../../shared/directorApi'

const m = messages.director

const BASE_URL = `http://127.0.0.1:${OVERLAY_SERVER_PORT}/api/director`

// Keep the actions in sync with src/main/director/directorApi.ts.
const ENDPOINTS: [string, string][] = [
  ['GET | PATCH /graphic/<id>', 'One graphic: on air and all its settings'],
  ['GET | PATCH /graphic', 'Several graphics at once, e.g. {"tower": {"onAir": true}, "battle": {"onAir": false}}'],
  ['GET | PATCH /settings', 'Settings that belong to no single graphic, e.g. {"events": {"bannerSec": 8}}'],
  ['GET | PATCH /state', 'Current state. Changes favorite, rivals, camera hold and normal overlays.'],
  ['GET /cars', 'Cars and classes'],
  ['GET /events', 'Event log, newest first'],
  ['GET /preset', 'Director presets'],
  ['POST /preset/<name>', 'Switch the director preset'],
  ['POST /camera', `Camera to {"car": "7"} or {"target": "${CAMERA_API_TARGETS.join('" | "')}"} (LMU: no incident and exciting)`],
  ['POST /event/latest/show', 'Newest event into the banner'],
  ['POST /replay/event/<id> | /replay/latest', 'Event as instant replay (iRacing)'],
  ['POST /replay/highlights', 'Play the ticked events one after the other'],
  ['POST /replay/mark', 'Mark the current moment in the event log'],
  ['POST /replay/live', 'Stop the replay, back to live'],
  ['POST /obs/scene/<name>', 'OBS scene on air, name URL-encoded']
]

const FIELD_LISTS: [string, ApiFields][] = [
  ['/state', STATE_API_FIELDS],
  ...BROADCAST_GRAPHICS.map(({ id }): [string, ApiFields] => [`/graphic/${id}`, GRAPHIC_API_FIELDS[id]]),
  ['/settings', SETTINGS_API_FIELDS]
]

function ApiTable({ rows }: { rows: [string, string][] }) {
  return (
    <table className="director-api-table">
      <tbody>
        {rows.map(([name, text]) => (
          <tr key={name}>
            <td>
              <code>{name}</code>
            </td>
            <td>{text}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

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
        <ApiTable rows={ENDPOINTS} />
      </details>
      <details>
        <summary>{m.apiFields}</summary>
        <span className="hint">{m.apiFieldsHint}</span>
        {FIELD_LISTS.map(([path, fields]) => (
          <details key={path} className="director-api-fields">
            <summary>
              <code>{path}</code>
            </summary>
            <ApiTable rows={Object.entries(fields).map(([name, field]) => [name, apiFieldHint(field)])} />
          </details>
        ))}
      </details>
    </div>
  )
}
