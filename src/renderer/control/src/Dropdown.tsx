import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { ChevronDown } from 'lucide-react'

export interface DropdownOption {
  value: string
  label: string
  disabled?: boolean
}

// Closes a menu on a click outside, when the window loses focus and when it gets disabled.
export function useMenuDismiss(
  rootRef: RefObject<HTMLElement>,
  open: boolean,
  disabled: boolean | undefined,
  setOpen: (open: boolean) => void
): void {
  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const close = () => setOpen(false)
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('blur', close)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('blur', close)
    }
  }, [open])
}

interface Props {
  value: string
  options: DropdownOption[]
  ariaLabel: string
  onChange: (value: string) => void
  onOpen?: () => void
  className?: string
  disabled?: boolean
  // Also calls onChange if the current value is picked again.
  allowReselect?: boolean
}

const LIST_MAX_HEIGHT_PX = 260

// Replaces <select>, because its native popup can't be styled. The list is attached to the trigger.
export function Dropdown({ value, options, ariaLabel, onChange, onOpen, className, disabled, allowReselect }: Props) {
  const [open, setOpen] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  const [highlighted, setHighlighted] = useState(-1)
  const rootRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const listId = useId()

  const selected = options.find((option) => option.value === value)

  const openList = () => {
    const rect = rootRef.current?.getBoundingClientRect()
    if (rect) {
      const spaceBelow = window.innerHeight - rect.bottom
      setOpenUp(spaceBelow < LIST_MAX_HEIGHT_PX && rect.top > spaceBelow)
    }
    setHighlighted(options.findIndex((option) => option.value === value))
    setOpen(true)
    onOpen?.()
  }

  const choose = (option: DropdownOption) => {
    if (option.disabled) return
    setOpen(false)
    if (allowReselect || option.value !== value) onChange(option.value)
  }

  useMenuDismiss(rootRef, open, disabled, setOpen)

  useLayoutEffect(() => {
    if (!open || highlighted < 0) return
    const item = listRef.current?.children[highlighted] as HTMLElement | undefined
    item?.scrollIntoView({ block: 'nearest' })
  }, [open, highlighted])

  const moveHighlight = (step: 1 | -1) => {
    for (let i = 1; i <= options.length; i++) {
      const index = (highlighted + step * i + options.length) % options.length
      if (!options[index].disabled) {
        setHighlighted(index)
        return
      }
    }
  }

  const handleKeyDown = (e: KeyboardEvent) => {
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) {
        e.preventDefault()
        openList()
      }
      return
    }
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault()
        moveHighlight(1)
        break
      case 'ArrowUp':
        e.preventDefault()
        moveHighlight(-1)
        break
      case 'Enter':
      case ' ':
        e.preventDefault()
        if (options[highlighted]) choose(options[highlighted])
        break
      case 'Escape':
        // Stops a surrounding modal from closing too.
        e.preventDefault()
        e.stopPropagation()
        e.nativeEvent.stopImmediatePropagation()
        setOpen(false)
        break
      case 'Tab':
        setOpen(false)
        break
    }
  }

  const stateClass = open ? (openUp ? 'open open-up' : 'open') : ''

  return (
    <div ref={rootRef} className={`dropdown ${stateClass} ${className ?? ''}`}>
      <button
        type="button"
        className="dropdown-trigger"
        role="combobox"
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-controls={listId}
        disabled={disabled}
        aria-activedescendant={open && highlighted >= 0 ? `${listId}-${highlighted}` : undefined}
        onClick={() => (open ? setOpen(false) : openList())}
        onKeyDown={handleKeyDown}
      >
        {/* All labels share one grid cell, so the widest one sets the width. Only the selected one is visible. */}
        <span className="dropdown-value">
          {options.map((option) => (
            <span
              key={option.value}
              className={`dropdown-value-label ${option === selected ? 'selected' : ''}`}
              aria-hidden={option !== selected}
            >
              {option.label}
            </span>
          ))}
        </span>
        <ChevronDown className="dropdown-chevron" />
      </button>
      {open && (
        <ul ref={listRef} id={listId} className="dropdown-list" role="listbox" style={{ maxHeight: LIST_MAX_HEIGHT_PX }}>
          {options.map((option, index) => (
            <li
              key={option.value}
              id={`${listId}-${index}`}
              role="option"
              aria-selected={option.value === value}
              aria-disabled={option.disabled}
              className={[
                'dropdown-option',
                option.value === value ? 'selected' : '',
                index === highlighted ? 'highlighted' : '',
                option.disabled ? 'disabled' : ''
              ].join(' ')}
              onPointerEnter={() => !option.disabled && setHighlighted(index)}
              onClick={() => choose(option)}
            >
              {option.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
