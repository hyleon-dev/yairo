import { useState } from 'react'
import { Copy, FolderOpen, Import, Pencil, Plus, Trash2, Upload, X } from 'lucide-react'
import type { PresetApi } from '../../../preload/index'
import type { PresetImportResult, PresetInfo, PresetNotice, PresetState, SimulatorId } from '../../../shared/types'
import { messages } from '../../../shared/messages'
import { DialogModal, TextInputModal } from './Modals'
import { Dropdown } from './Dropdown'

const m = messages.presets
const simulatorNames = messages.control.simulators

type ModalState =
  | { kind: 'name'; mode: 'create' | 'duplicate' | 'rename' }
  | { kind: 'delete' }
  | { kind: 'conflict'; name: string; existingName: string }
  | { kind: 'message'; title: string; lines: string[] }
  | null

function optionLabel(preset: PresetInfo, duplicateNames: Set<string>): string {
  if (!preset.valid) return m.invalidFile(preset.fileStem)
  return duplicateNames.has(preset.name.toLowerCase()) ? `${preset.name} (${preset.fileStem})` : preset.name
}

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

  const nameCounts = new Map<string, number>()
  for (const preset of state.presets.filter((p) => p.valid)) {
    const key = preset.name.toLowerCase()
    nameCounts.set(key, (nameCounts.get(key) ?? 0) + 1)
  }
  const duplicateNames = new Set([...nameCounts].filter(([, count]) => count > 1).map(([name]) => name))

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

  const iconButtons = [
    { label: m.newBtn, icon: <Plus />, onClick: () => setModal({ kind: 'name', mode: 'create' }) },
    { label: m.duplicateBtn, icon: <Copy />, onClick: () => setModal({ kind: 'name', mode: 'duplicate' }) },
    { label: m.renameBtn, icon: <Pencil />, onClick: () => setModal({ kind: 'name', mode: 'rename' }) },
    { label: m.deleteBtn, icon: <Trash2 />, onClick: () => setModal({ kind: 'delete' }) },
    { label: m.importBtn, icon: <Import />, onClick: handleImport },
    { label: m.exportBtn, icon: <Upload />, onClick: handleExport },
    { label: m.openFolderBtn, icon: <FolderOpen />, onClick: () => api.openFolder() }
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
      <Dropdown
        ariaLabel={m.selectLabel}
        disabled={disabled}
        value={state.activeId}
        options={state.presets.map((preset) => ({
          value: preset.id,
          label: optionLabel(preset, duplicateNames),
          disabled: !preset.valid
        }))}
        onOpen={() => api.refresh()}
        onChange={(id) => api.activate(id)}
      />
      <div className="preset-actions">
        {iconButtons.map((button) => (
          <button
            key={button.label}
            type="button"
            className="overlay-in-line-button preset-icon-button"
            title={button.label}
            aria-label={button.label}
            disabled={disabled}
            onClick={button.onClick}
          >
            {button.icon}
          </button>
        ))}
      </div>
      {renderModal()}
    </div>
  )
}
