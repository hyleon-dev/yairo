import type { ReactNode } from 'react'
import { InfoHint } from '../../control/src/Elements'

interface PanelProps {
  title: string
  // Shown behind an info button next to the title.
  info?: string
  actions?: ReactNode
  className?: string
  children: ReactNode
}

export function Panel({ title, info, actions, className, children }: PanelProps) {
  return (
    <section className={`director-panel ${className ?? ''}`}>
      <div className="director-panel-head">
        <h2>{title}</h2>
        {info && <InfoHint text={info} />}
        {actions && <div className="director-panel-actions">{actions}</div>}
      </div>
      {children}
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
