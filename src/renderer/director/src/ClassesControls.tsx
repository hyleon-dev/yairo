import { useState } from 'react'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { CLASS_NAME_MAX_LENGTH, type DirectorClass, type DirectorClassConfig } from '../../../shared/director'
import { moveClass } from '../../../shared/directorClasses'
import { messages } from '../../../shared/messages'

const m = messages.director

interface ClassesControlsProps {
  // In shown order, config already applied.
  classes: DirectorClass[]
  config: DirectorClassConfig
  onChange: (config: DirectorClassConfig) => void
}

export function ClassesControls({ classes, config, onChange }: ClassesControlsProps) {
  // Text while typing, so the saved round trip does not move the cursor.
  const [drafts, setDrafts] = useState<Record<string, string>>({})
  if (classes.length === 0) return <p className="hint">{m.noData}</p>

  const sessionOrder = classes.map((entry) => entry.simName)
  const move = (simName: string, delta: -1 | 1) =>
    onChange({ ...config, order: moveClass(config, sessionOrder, simName, delta) })
  const rename = (simName: string, name: string) => {
    setDrafts((current) => ({ ...current, [simName]: name }))
    const names = { ...config.names, [simName]: name }
    if (name.trim() === '') delete names[simName]
    onChange({ ...config, names })
  }
  const endEdit = (simName: string) =>
    setDrafts((current) => Object.fromEntries(Object.entries(current).filter(([key]) => key !== simName)))

  return (
    <div className="director-classes">
      {classes.map((entry, index) => (
        <div key={entry.simName} className="director-class-row">
          <span className="director-class-pos">{index + 1}</span>
          <span className="director-class-color" style={{ background: entry.colorHex }} />
          <span className="director-class-sim" title={entry.simName}>
            {entry.simName}
          </span>
          <input
            type="text"
            className="director-class-name"
            aria-label={m.classesName(entry.simName)}
            placeholder={entry.simName}
            maxLength={CLASS_NAME_MAX_LENGTH}
            value={drafts[entry.simName] ?? config.names[entry.simName] ?? ''}
            onChange={(event) => rename(entry.simName, event.target.value)}
            onBlur={() => endEdit(entry.simName)}
          />
          <button
            type="button"
            className="overlay-in-line-button"
            title={m.classesUp}
            disabled={index === 0}
            onClick={() => move(entry.simName, -1)}
          >
            <ChevronUp />
          </button>
          <button
            type="button"
            className="overlay-in-line-button"
            title={m.classesDown}
            disabled={index === classes.length - 1}
            onClick={() => move(entry.simName, 1)}
          >
            <ChevronDown />
          </button>
        </div>
      ))}
    </div>
  )
}
