import { useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import { Check, ChevronDown, Copy, FileDown, FileUp, FolderOpen, Pencil, Plus, Trash2, X } from 'lucide-react'
import type { PresetApi } from '../../../preload/index'
import type { PresetImportResult, PresetNotice, PresetState, SimulatorId } from '../../../shared/types'
import { messages } from '../../../shared/messages'
import { DialogModal, TextInputModal } from './Modals'

const m = messages.presets
const simulatorNames = messages.control.simulators

type ModalState =
  | { kind: 'name'; mode: 'create' | 'duplicate' | 'rename' }
  | { kind: 'delete' }
  | { kind: 'conflict'; name: string; existingName: string }
  | { kind: 'message'; title: string; lines: string[] }
  | null

function noticeText(notice: PresetNotice): string {
  return notice.kind === 'fallback' ? m.noticeFallback(notice.activeName) : m.noticeDefaultCreated
}

export type PresetPickerKind = 'overlay' | 'director'

function importResultModal(result: PresetImportResult, kind: PresetPickerKind): ModalState {
  switch (result.status) {
    case 'canceled':
      return null
    case 'conflict':
      return { kind: 'conflict', name: result.name, existingName: result.existingName }
    case 'error':
      return {
        kind: 'message',
        title: m.importFailedTitle,
        lines: [result.reason === 'wrong-kind' ? m.wrongKind[kind] : m.importErrors[result.reason]]
      }
    case 'imported': {
      const lines = [
        result.activated
          ? m.importDone(result.name)
          : m.importDoneOtherSim(result.name, simulatorNames[result.scope as SimulatorId].name)
      ]
      if (result.corrected > 0) lines.push(m.importCorrected(result.corrected))
      return { kind: 'message', title: m.importDoneTitle, lines }
    }
  }
}

interface PresetPickerProps {
  api: PresetApi
  state: PresetState
  kind: PresetPickerKind
  disabled?: boolean
}

export function PresetPicker({ api, state, kind, disabled }: PresetPickerProps) {
  const [modal, setModal] = useState<ModalState>(null)
  const active = state.presets.find((preset) => preset.id === state.activeId)
  const activeName = active?.name ?? ''

  const close = () => setModal(null)

  const handleImport = () => {
    api.import().then((result) => setModal(importResultModal(result, kind)))
  }

  const handleExport = () => {
    api.export(state.activeId).then((result) => {
      if (result === 'failed') setModal({ kind: 'message', title: m.exportFailedTitle, lines: [m.exportFailed] })
    })
  }

  const renderModal = () => {
    if (!modal) return null
    switch (modal.kind) {
      case 'name': {
        const config = {
          create: { title: m.newTitle, initial: '', confirm: m.create, hint: m.newHint },
          duplicate: { title: m.duplicateTitle, initial: m.copyName(activeName), confirm: m.create, hint: undefined },
          rename: { title: m.renameTitle, initial: activeName, confirm: m.save, hint: undefined }
        }[modal.mode]
        return (
          <TextInputModal
            title={config.title}
            label={m.nameLabel}
            hint={config.hint}
            initialValue={config.initial}
            confirmLabel={config.confirm}
            cancelLabel={m.cancel}
            onCancel={close}
            onConfirm={(name) => {
              close()
              if (modal.mode === 'create') api.create(name)
              else if (modal.mode === 'duplicate') api.duplicate(state.activeId, name)
              else api.rename(state.activeId, name)
            }}
          />
        )
      }
      case 'delete': {
        const isLast = state.presets.filter((p) => p.valid).length <= 1
        return (
          <DialogModal
            title={m.deleteTitle}
            lines={isLast ? [m.deleteMessage(activeName), kind === 'director' ? m.deleteLastHintDirector : m.deleteLastHint] : [m.deleteMessage(activeName)]}
            onClose={close}
            actions={[
              { label: m.cancel, variant: 'secondary', onClick: close },
              {
                label: m.deleteConfirm,
                variant: 'danger',
                onClick: () => {
                  close()
                  api.remove(state.activeId)
                }
              }
            ]}
          />
        )
      }
      case 'conflict': {
        const resolve = (choice: 'overwrite' | 'copy' | 'cancel') => {
          close()
          api.resolveImport(choice).then((result) => setModal(importResultModal(result, kind)))
        }
        return (
          <DialogModal
            title={m.importConflictTitle}
            lines={[m.importConflictMessage(modal.name, modal.existingName)]}
            onClose={() => resolve('cancel')}
            actions={[
              { label: m.cancel, variant: 'secondary', onClick: () => resolve('cancel') },
              { label: m.importAsCopy, variant: 'secondary', onClick: () => resolve('copy') },
              { label: m.overwrite, variant: 'danger', onClick: () => resolve('overwrite') }
            ]}
          />
        )
      }
      case 'message':
        return (
          <DialogModal
            title={modal.title}
            lines={modal.lines}
            onClose={close}
            actions={[{ label: m.ok, onClick: close }]}
          />
        )
    }
  }

  const actionGroups: MenuAction[][] = [
    [
      { label: m.newItem, icon: <Plus />, onSelect: () => setModal({ kind: 'name', mode: 'create' }) },
      { label: m.duplicateItem, icon: <Copy />, onSelect: () => setModal({ kind: 'name', mode: 'duplicate' }) },
      { label: m.renameItem, icon: <Pencil />, onSelect: () => setModal({ kind: 'name', mode: 'rename' }) }
    ],
    [
      { label: m.importItem, icon: <FileDown />, onSelect: handleImport },
      { label: m.exportItem, icon: <FileUp />, onSelect: handleExport },
      { label: m.openFolderItem, icon: <FolderOpen />, onSelect: () => api.openFolder() }
    ],
    [{ label: m.deleteItem, icon: <Trash2 />, danger: true, onSelect: () => setModal({ kind: 'delete' }) }]
  ]

  return (
    <div className="preset-picker">
      {state.notices.map((notice, index) => (
        <div key={index} className="update-banner">
          <span>{noticeText(notice)}</span>
          <button
            type="button"
            className="overlay-in-line-button"
            title={m.dismiss}
            aria-label={m.dismiss}
            onClick={() => api.dismissNotices()}
          >
            <X />
          </button>
        </div>
      ))}
      <PresetMenu
        state={state}
        activeName={activeName}
        actionGroups={actionGroups}
        disabled={disabled}
        onOpen={() => api.refresh()}
        onActivate={(id) => api.activate(id)}
      />
      {renderModal()}
    </div>
  )
}

interface MenuAction {
  label: string
  icon: ReactNode
  danger?: boolean
  onSelect: () => void
}

interface PresetMenuProps {
  state: PresetState
  activeName: string
  actionGroups: MenuAction[][]
  disabled?: boolean
  onOpen: () => void
  onActivate: (id: string) => void
}

// One menu for picking a preset and for all preset actions. Keyboard focus moves into the menu (menu button pattern).
function PresetMenu({ state, activeName, actionGroups, disabled, onOpen, onActivate }: PresetMenuProps) {
  const [open, setOpen] = useState(false)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuId = useId()

  const close = (focusTrigger: boolean) => {
    setOpen(false)
    if (focusTrigger) triggerRef.current?.focus()
  }

  const openMenu = () => {
    setOpen(true)
    onOpen()
  }

  useEffect(() => {
    if (disabled) setOpen(false)
  }, [disabled])

  useEffect(() => {
    if (!open) return
    const handlePointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const handleBlur = () => setOpen(false)
    window.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('blur', handleBlur)
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('blur', handleBlur)
    }
  }, [open])

  const items = (): HTMLButtonElement[] =>
    Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[data-menu-item]:not(:disabled)') ?? [])

  useLayoutEffect(() => {
    if (!open) return
    const active = menuRef.current?.querySelector<HTMLButtonElement>('[aria-checked="true"]')
    ;(active ?? items()[0])?.focus()
  }, [open])

  const moveFocus = (step: 1 | -1 | 'first' | 'last') => {
    const list = items()
    if (list.length === 0) return
    const current = list.indexOf(document.activeElement as HTMLButtonElement)
    const next =
      step === 'first' ? 0 : step === 'last' ? list.length - 1 : (current + step + list.length) % list.length
    list[next].focus()
  }

  const handleMenuKeyDown = (e: KeyboardEvent) => {
    const keys: Record<string, () => void> = {
      ArrowDown: () => moveFocus(1),
      ArrowUp: () => moveFocus(-1),
      Home: () => moveFocus('first'),
      End: () => moveFocus('last'),
      Escape: () => close(true)
    }
    if (e.key === 'Tab') {
      setOpen(false)
      return
    }
    const action = keys[e.key]
    if (!action) return
    e.preventDefault()
    // Stops a surrounding modal from closing too.
    e.stopPropagation()
    action()
  }

  const handleTriggerKeyDown = (e: KeyboardEvent) => {
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault()
      openMenu()
    }
  }

  const focusOnHover = (e: { currentTarget: HTMLButtonElement }) => {
    if (!e.currentTarget.disabled) e.currentTarget.focus({ preventScroll: true })
  }

  return (
    <div ref={rootRef} className={`preset-menu-root ${open ? 'open' : ''}`}>
      <button
        ref={triggerRef}
        type="button"
        className="preset-trigger"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => (open ? close(false) : openMenu())}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="preset-trigger-label">{m.heading}</span>
        <span className="preset-trigger-name">{activeName}</span>
        <ChevronDown className="dropdown-chevron" />
      </button>
      {open && (
        <div ref={menuRef} id={menuId} className="preset-menu" role="menu" aria-label={m.menuLabel} onKeyDown={handleMenuKeyDown}>
          <div className="preset-menu-presets" role="group" aria-label={m.listLabel}>
            {state.presets.map((preset) => {
              const fileName = `${preset.fileStem}.${state.scope}.yairo`
              const isActive = preset.id === state.activeId
              return (
                <button
                  key={preset.id}
                  type="button"
                  role="menuitemradio"
                  aria-checked={isActive}
                  data-menu-item
                  tabIndex={-1}
                  disabled={!preset.valid}
                  className="preset-menu-item preset-menu-preset"
                  title={fileName}
                  onPointerMove={focusOnHover}
                  onClick={() => {
                    close(true)
                    if (!isActive) onActivate(preset.id)
                  }}
                >
                  <span className="preset-menu-check">{isActive && <Check />}</span>
                  <span className="preset-menu-text">
                    <span className="preset-menu-name">{preset.valid ? preset.name : m.invalidFile}</span>
                    <span className="preset-menu-file">{fileName}</span>
                  </span>
                </button>
              )
            })}
          </div>
          {actionGroups.map((group, index) => (
            <div key={index} className="preset-menu-group" role="group">
              <div className="preset-menu-separator" role="separator" />
              {group.map((action) => (
                <button
                  key={action.label}
                  type="button"
                  role="menuitem"
                  data-menu-item
                  tabIndex={-1}
                  className={`preset-menu-item ${action.danger ? 'danger' : ''}`}
                  onPointerMove={focusOnHover}
                  onClick={() => {
                    close(true)
                    action.onSelect()
                  }}
                >
                  {action.icon}
                  {action.label}
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
