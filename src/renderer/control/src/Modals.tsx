import { useEffect, useId, useState, type FormEvent } from 'react'
import { PRESET_NAME_MAX_LENGTH } from '../../../shared/types'

export interface ModalAction {
  label: string
  onClick: () => void
  variant?: 'primary' | 'secondary' | 'danger'
}

function useEscape(onEscape: () => void): void {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onEscape()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [onEscape])
}

function buttonClass(variant: ModalAction['variant']): string | undefined {
  if (variant === 'secondary') return 'secondary-btn'
  if (variant === 'danger') return 'danger-btn'
  return undefined
}

// Escape and a click on the backdrop run onClose.
export function DialogModal({
  title,
  lines,
  actions,
  onClose
}: {
  title: string
  lines: string[]
  actions: ModalAction[]
  onClose: () => void
}) {
  const titleId = useId()
  useEscape(onClose)

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div
        className="modal dialog-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id={titleId}>{title}</h3>
        {lines.map((line) => (
          <p key={line}>{line}</p>
        ))}
        <div className="dialog-modal-actions">
          {actions.map((action, index) => (
            <button
              key={action.label}
              type="button"
              className={buttonClass(action.variant)}
              autoFocus={index === actions.length - 1}
              onClick={action.onClick}
            >
              {action.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

export function TextInputModal({
  title,
  label,
  hint,
  initialValue,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel
}: {
  title: string
  label: string
  hint?: string
  initialValue: string
  confirmLabel: string
  cancelLabel: string
  onConfirm: (value: string) => void
  onCancel: () => void
}) {
  const titleId = useId()
  const [value, setValue] = useState(initialValue)
  useEscape(onCancel)

  const trimmed = value.trim()
  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (trimmed) onConfirm(trimmed)
  }

  return (
    <div className="modal-backdrop" onClick={onCancel}>
      <form
        className="modal dialog-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSubmit}
      >
        <h3 id={titleId}>{title}</h3>
        <label className="dialog-modal-field">
          <span>{label}</span>
          <input
            type="text"
            value={value}
            maxLength={PRESET_NAME_MAX_LENGTH}
            autoFocus
            onFocus={(e) => e.target.select()}
            onChange={(e) => setValue(e.target.value)}
          />
        </label>
        {hint && <p className="dialog-modal-hint">{hint}</p>}
        <div className="dialog-modal-actions">
          <button type="button" className="secondary-btn" onClick={onCancel}>
            {cancelLabel}
          </button>
          <button type="submit" disabled={!trimmed}>
            {confirmLabel}
          </button>
        </div>
      </form>
    </div>
  )
}
