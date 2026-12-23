import { useContext, type ReactNode } from 'react'
import {
  OVERLAY_SETTING_RANGES as RANGES,
  SIM_FEATURES,
  type AnyOverlaySettings,
  type DeltaBarOverlaySettings,
  type FlagsOverlaySettings,
  type FuelOverlaySettings,
  type OverlayId,
  type RelativeOverlaySettings,
  type StandingsOverlaySettings,
  type TelemetryOverlaySettings,
  type TiresOverlaySettings
} from '../../../shared/types'
import type { Hint } from '../../../shared/messages'
import { messages } from '../../../shared/messages'
import { Checkbox, NumberInput, SimHints, SuffixNumberInput } from './Elements'
import { SimulatorContext } from './simulatorContext'

const m = messages.overlaySettings

type Change = (patch: Partial<AnyOverlaySettings>) => void

interface Props {
  overlayId: OverlayId
  settings: AnyOverlaySettings
  onChange: Change
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="cc-group">
      <h3 className="cc-group-title">{title}</h3>
      {children}
    </section>
  )
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="cc-field">
      <span className="cc-field-label">{label}</span>
      {children}
    </label>
  )
}

function Check({
  checked,
  label,
  hints,
  disabled,
  onChange
}: {
  checked: boolean
  label: string
  hints?: readonly Hint[]
  disabled?: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <span className="cc-check">
      <Checkbox checked={checked} label={label} disabled={disabled} onChange={onChange} />
      {hints && <SimHints hints={hints} />}
    </span>
  )
}

const percent = (value: number) => Math.round(value * 100)

export function OverlaySettingsPanel({ overlayId, settings, onChange }: Props) {
  const simulator = useContext(SimulatorContext)
  const features = SIM_FEATURES[simulator]
  const checks = showChecks(overlayId, settings, onChange, features)

  return (
    <div className="cc-settings">
      <Group title={m.groupAppearance}>
        <div className="cc-fields">
          <Field label={m.scale}>
            <SuffixNumberInput
              value={percent(settings.scale)}
              suffix={m.scaleUnit}
              min={percent(RANGES.scale.min)}
              max={percent(RANGES.scale.max)}
              step={5}
              onChange={(value) => onChange({ scale: value / 100 })}
            />
          </Field>
          {/* The delta bar has no panel background, opacity would do nothing there. */}
          {overlayId !== 'delta-bar' && (
            <Field label={m.opacity}>
              <SuffixNumberInput
                value={percent(settings.opacity)}
                suffix={m.opacityUnit}
                min={percent(RANGES.opacity.min)}
                max={percent(RANGES.opacity.max)}
                step={5}
                onChange={(value) => onChange({ opacity: value / 100 })}
              />
            </Field>
          )}
          {overlayId === 'delta-bar' && (
            <Field label={m.barWidth}>
              <SuffixNumberInput
                value={(settings as DeltaBarOverlaySettings).barWidthPx}
                suffix={m.barWidthUnit}
                min={RANGES.barWidthPx.min}
                max={RANGES.barWidthPx.max}
                step={10}
                onChange={(value) => onChange({ barWidthPx: value })}
              />
            </Field>
          )}
        </div>
      </Group>

      {(overlayId === 'relative' || overlayId === 'standings') && (
        <Group title={m.groupDrivers}>
          <div className="cc-fields">
            {overlayId === 'standings' && (
              <Field label={m.topCount}>
                <NumberInput
                  min={RANGES.topCount.min}
                  max={RANGES.topCount.max}
                  value={(settings as StandingsOverlaySettings).topCount}
                  onChange={(value) => onChange({ topCount: value })}
                />
              </Field>
            )}
            <Field label={m.driversAhead}>
              <NumberInput
                min={RANGES.driversAhead.min}
                max={RANGES.driversAhead.max}
                value={(settings as RelativeOverlaySettings).driversAhead}
                onChange={(value) => onChange({ driversAhead: value })}
              />
            </Field>
            <Field label={m.driversBehind}>
              <NumberInput
                min={RANGES.driversBehind.min}
                max={RANGES.driversBehind.max}
                value={(settings as RelativeOverlaySettings).driversBehind}
                onChange={(value) => onChange({ driversBehind: value })}
              />
            </Field>
          </div>
        </Group>
      )}

      {checks.length > 0 && (
        <Group title={m.groupShow}>
          <div className="cc-checks">{checks}</div>
        </Group>
      )}
    </div>
  )
}

function showChecks(
  overlayId: OverlayId,
  settings: AnyOverlaySettings,
  onChange: Change,
  features: (typeof SIM_FEATURES)[keyof typeof SIM_FEATURES]
): ReactNode[] {
  switch (overlayId) {
    case 'relative':
    case 'standings': {
      const s = settings as RelativeOverlaySettings & Partial<StandingsOverlaySettings>
      const standings = overlayId === 'standings' ? (settings as StandingsOverlaySettings) : null
      return [
        standings && (
          <Check key="flag" checked={standings.showNationFlag} label={m.showNationFlag} onChange={(v) => onChange({ showNationFlag: v })} />
        ),
        standings && (
          <Check
            key="logo"
            checked={standings.showManufacturerLogo}
            label={m.showManufacturerLogo}
            onChange={(v) => onChange({ showManufacturerLogo: v })}
          />
        ),
        features.driverRatings && (
          <Check key="ir" checked={s.showIRating} label={m.showIRating} onChange={(v) => onChange({ showIRating: v })} />
        ),
        features.driverRatings && (
          <Check
            key="irc"
            checked={s.showIRatingChange}
            label={m.showIRatingChange}
            disabled={!s.showIRating}
            onChange={(v) => onChange({ showIRatingChange: v })}
          />
        ),
        features.driverRatings && (
          <Check key="sr" checked={s.showSafetyRating} label={m.showSafetyRating} onChange={(v) => onChange({ showSafetyRating: v })} />
        ),
        <Check key="stint" checked={s.showStint} label={m.showStint} hints={m.showStintHints} onChange={(v) => onChange({ showStint: v })} />,
        <Check key="avg" checked={s.showAvgLapTime} label={m.showAvgLapTime} onChange={(v) => onChange({ showAvgLapTime: v })} />,
        standings && (
          <Check key="best" checked={standings.showBestLapTime} label={m.showBestLapTime} onChange={(v) => onChange({ showBestLapTime: v })} />
        ),
        <Check key="last" checked={s.showLastLapTime} label={m.showLastLapTime} onChange={(v) => onChange({ showLastLapTime: v })} />,
        standings && features.pitStopCounts && (
          <Check key="pit" checked={standings.showPitStops} label={m.showPitStops} onChange={(v) => onChange({ showPitStops: v })} />
        ),
        standings && features.penaltyFlags && (
          <Check key="pen" checked={standings.showPenalties} label={m.showPenalties} onChange={(v) => onChange({ showPenalties: v })} />
        ),
        standings && (
          <Check key="time" checked={standings.showRealTime} label={m.showRealTime} onChange={(v) => onChange({ showRealTime: v })} />
        )
      ].filter(Boolean)
    }
    case 'tires':
      return [
        <Check
          key="wear"
          checked={(settings as TiresOverlaySettings).showWearPct}
          label={m.showWearPct}
          onChange={(v) => onChange({ showWearPct: v })}
        />
      ]
    case 'telemetry':
      return [
        <Check
          key="rpm"
          checked={(settings as TelemetryOverlaySettings).showRpmNumber}
          label={m.showRpmNumber}
          onChange={(v) => onChange({ showRpmNumber: v })}
        />
      ]
    case 'flags':
      return [
        <Check
          key="label"
          checked={(settings as FlagsOverlaySettings).showLabel}
          label={m.showLabel}
          onChange={(v) => onChange({ showLabel: v })}
        />
      ]
    case 'fuel':
      return [
        <Check
          key="history"
          checked={(settings as FuelOverlaySettings).showLapHistory}
          label={m.showLapHistory}
          onChange={(v) => onChange({ showLapHistory: v })}
        />
      ]
    case 'delta-bar':
      return [
        <Check
          key="number"
          checked={(settings as DeltaBarOverlaySettings).showDeltaNumber}
          label={m.showDeltaNumber}
          onChange={(v) => onChange({ showDeltaNumber: v })}
        />
      ]
    default:
      return []
  }
}
