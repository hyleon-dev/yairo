import {
  DIRECTOR_SETTING_RANGES,
  TOWER_CLASS_VIEWS,
  availableTowerModes,
  type DirectorFrame,
  type DirectorSettings,
  type TowerMode
} from '../../../shared/director'
import { messages } from '../../../shared/messages'
import { Dropdown } from '../../control/src/Dropdown'
import { NumberInput, ToggleSwitch } from '../../control/src/Elements'
import { Field } from './Panel'

const m = messages.director

interface TowerControlsProps {
  settings: DirectorSettings['tower']
  frame: DirectorFrame | null
  // null = strongest class.
  classId: number | null
  onClass: (classId: number | null) => void
  onChange: (patch: Partial<DirectorSettings['tower']>) => void
}

// Keeps the selected mode in the list, also when its data is gone.
function towerModeOptions(frame: DirectorFrame | null, selected: TowerMode): TowerMode[] {
  const modes = availableTowerModes(frame)
  return modes.includes(selected) ? modes : [...modes, selected]
}

export function TowerControls({ settings, frame, classId, onClass, onChange }: TowerControlsProps) {
  const range = (key: string) => DIRECTOR_SETTING_RANGES[key]
  const classes = frame?.classes ?? []
  const multiclass = classes.length > 1
  const shownClassId = classes.some((entry) => entry.classId === classId) ? classId : (classes[0]?.classId ?? null)

  return (
    <div className="director-fields">
      <Field label={m.towerMode}>
        <Dropdown
          ariaLabel={m.towerMode}
          value={settings.mode}
          options={towerModeOptions(frame, settings.mode).map((mode) => ({ value: mode, label: m.towerModes[mode] }))}
          onChange={(mode) => onChange({ mode: mode as DirectorSettings['tower']['mode'] })}
        />
      </Field>
      <ToggleSwitch
        label={m.towerHeader}
        checked={settings.towerHeader}
        onChange={(towerHeader) => onChange({ towerHeader })}
      />
      <ToggleSwitch label={m.towerSof} checked={settings.towerSof} onChange={(towerSof) => onChange({ towerSof })} />
      <ToggleSwitch
        label={m.towerElapsed}
        checked={settings.towerElapsed}
        onChange={(towerElapsed) => onChange({ towerElapsed })}
      />
      <ToggleSwitch
        label={m.towerLapsToGo}
        checked={settings.towerLapsToGo}
        onChange={(towerLapsToGo) => onChange({ towerLapsToGo })}
      />
      {settings.towerLapsToGo && (
        <Field label={m.towerLapsToGoFrom}>
          <NumberInput
            value={settings.towerLapsToGoFrom}
            min={range('towerLapsToGoFrom')?.min}
            max={range('towerLapsToGoFrom')?.max}
            onChange={(towerLapsToGoFrom) => onChange({ towerLapsToGoFrom })}
          />
        </Field>
      )}
      <ToggleSwitch
        label={m.towerReplayBadge}
        checked={settings.towerReplayBadge}
        onChange={(towerReplayBadge) => onChange({ towerReplayBadge })}
      />
      <ToggleSwitch
        label={m.towerTeamNames}
        checked={settings.towerTeamNames}
        onChange={(towerTeamNames) => onChange({ towerTeamNames })}
      />
      <ToggleSwitch label={m.towerLapFlyout} checked={settings.lapFlyout} onChange={(lapFlyout) => onChange({ lapFlyout })} />
      {settings.lapFlyout && (
        <Field label={m.towerLapFlyoutSec}>
          <NumberInput
            value={settings.lapFlyoutSec}
            min={range('lapFlyoutSec')?.min}
            max={range('lapFlyoutSec')?.max}
            onChange={(lapFlyoutSec) => onChange({ lapFlyoutSec })}
          />
        </Field>
      )}
      <Field label={m.towerMaxRows}>
        <NumberInput
          value={settings.maxRows}
          min={range('maxRows')?.min}
          max={range('maxRows')?.max}
          onChange={(maxRows) => onChange({ maxRows })}
        />
      </Field>
      {multiclass && shownClassId !== null && (
        <>
          <Field label={m.towerClassView}>
            <Dropdown
              ariaLabel={m.towerClassView}
              value={settings.classView}
              options={TOWER_CLASS_VIEWS.map((view) => ({ value: view, label: m.towerClassViews[view] }))}
              onChange={(view) => onChange({ classView: view as DirectorSettings['tower']['classView'] })}
            />
          </Field>
          <Field label={m.towerClass}>
            <Dropdown
              ariaLabel={m.towerClass}
              value={String(shownClassId)}
              options={classes.map((entry) => ({ value: String(entry.classId), label: entry.className }))}
              onChange={(value) => onClass(Number(value))}
            />
          </Field>
          {settings.classView === 'mixed' && (
            <Field label={m.towerOtherClassCars}>
              <NumberInput
                value={settings.otherClassCars}
                min={range('otherClassCars')?.min}
                max={range('otherClassCars')?.max}
                onChange={(otherClassCars) => onChange({ otherClassCars })}
              />
            </Field>
          )}
          <ToggleSwitch
            label={m.towerRotation}
            checked={settings.classRotation}
            onChange={(classRotation) => onChange({ classRotation })}
          />
          <Field label={m.towerRotationSec}>
            <NumberInput
              value={settings.classRotationSec}
              min={range('classRotationSec')?.min}
              max={range('classRotationSec')?.max}
              onChange={(classRotationSec) => onChange({ classRotationSec })}
            />
          </Field>
        </>
      )}
    </div>
  )
}
