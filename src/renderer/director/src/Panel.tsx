import { useState, type ReactNode } from 'react'
import { ChevronRight } from 'lucide-react'
import { InfoHint } from '../../control/src/Elements'
import { messages } from '../../../shared/messages'

const m = messages.director

const OPEN_KEY = (id: string) => `director.panel.${id}.open`

interface PanelProps {
  title: string
  // Shown behind an info button next to the title.
  info?: string
  actions?: ReactNode
  className?: string
  // With an id the panel can be folded. The state is kept in localStorage.
  collapsibleId?: string
  children: ReactNode
}

export function Panel({ title, info, actions, className, collapsibleId, children }: PanelProps) {
  const [open, setOpen] = useState(() => !collapsibleId || localStorage.getItem(OPEN_KEY(collapsibleId)) === '1')

  const toggle = () => {
    if (!collapsibleId) return
    localStorage.setItem(OPEN_KEY(collapsibleId), open ? '0' : '1')
    setOpen(!open)
  }

  return (
    <section className={`director-panel${collapsibleId ? ' collapsible' : ''}${open ? ' open' : ''} ${className ?? ''}`}>
      <div className="director-panel-head">
        {collapsibleId ? (
          <button type="button" className="director-panel-toggle" aria-expanded={open} onClick={toggle}>
            <ChevronRight className="director-panel-chevron" />
            <h2>{title}</h2>
          </button>
        ) : (
          <h2>{title}</h2>
        )}
        {info && <InfoHint text={info} />}
        {actions && open && <div className="director-panel-actions">{actions}</div>}
      </div>
      {open && children}
    </section>
  )
}

// One label + control row in a settings list.
export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="director-field">
      <span className="director-field-label">{label}</span>
      {children}
    </label>
  )
}

export function TrendToggle({ visible, title, onChange }: { visible: boolean; title: string; onChange: (visible: boolean) => void }) {
  return (
    <button
      type="button"
      className={`director-air-btn director-trend-btn ${visible ? 'on-air' : ''}`}
      title={title}
      onClick={() => onChange(!visible)}
    >
      {visible ? m.trendShown : m.trendHidden}
    </button>
  )
}
