import { useContext } from 'react'
import {
  OVERLAY_SETTING_RANGES as RANGES,
  SIM_FEATURES,
  type AnyOverlaySettings,
  type AvgLapTimeOverlaySettings, type BestLapTimeOverlaySettings,
  type DeltaBarOverlaySettings,
  type FlagsOverlaySettings,
  type FuelOverlaySettings,
  type LastLapTimeOverlaySettings,
  type OverlayConfig,
  type RelativeOverlaySettings,
  type StandingsOverlaySettings,
  type StintOverlaySettings,
  type TelemetryOverlaySettings,
  type TiresOverlaySettings
} from '../../../shared/types'
import {messages} from '../../../shared/messages'
import {ToggleSwitch, SuffixNumberInput, NumberInput, SimHints} from "./Elements";
import { SimulatorContext } from './simulatorContext'

const m = messages.overlaySettings

interface Props {
  overlay: OverlayConfig
  settings: AnyOverlaySettings | undefined
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}

// Every overlay has at least the "scale" setting (size in %).
// Overlay-specific settings (e.g. driver count for the Relative overlay) are
// added here based on overlay.id.
export function OverlaySettingsPanel({overlay, settings, onChange}: Props) {
  if (!settings) return null

  return (
      <div className="overlay-settings-root">
        <span className="multi-settings-row">
          <label className="overlay-setting">
            <SuffixNumberInput
                value={Math.round(settings.scale * 100)}
                suffix={m.scaleUnit}
                min={Math.round(RANGES.scale.min * 100)}
                max={Math.round(RANGES.scale.max * 100)}
                step={5}
                onChange={(value) => onChange({scale: value / 100})}
            />
            <span className="overlay-setting-label">{m.scale}</span>
          </label>
          {
            // delta-bar has no panel background at all. Opacity would be a dead control there.
          }
          {overlay.id !== 'delta-bar' && (
              <label className="overlay-setting">
                <SuffixNumberInput
                    value={Math.round(settings.opacity * 100)}
                    suffix={m.opacityUnit}
                    min={Math.round(RANGES.opacity.min * 100)}
                    max={Math.round(RANGES.opacity.max * 100)}
                    step={5}
                    onChange={(value) => onChange({opacity: value / 100})}
                />
                <span className="overlay-setting-label">{m.opacity}</span>
              </label>
          )}
        </span>

        {overlay.id === 'relative' && (
            <RelativeSettings settings={settings as RelativeOverlaySettings} onChange={onChange}/>
        )}

        {overlay.id === 'standings' && (
            <StandingsSettings settings={settings as StandingsOverlaySettings} onChange={onChange}/>
        )}

        {overlay.id === 'tires' && (
            <TiresSettings settings={settings as TiresOverlaySettings} onChange={onChange}/>
        )}

        {overlay.id === 'telemetry' && (
            <TelemetrySettings settings={settings as TelemetryOverlaySettings} onChange={onChange}/>
        )}

        {overlay.id === 'fuel' && (
            <FuelSettings settings={settings as FuelOverlaySettings} onChange={onChange}/>
        )}

        {overlay.id === 'flags' && (
            <FlagsSettings settings={settings as FlagsOverlaySettings} onChange={onChange}/>
        )}

        {overlay.id === 'delta-bar' && (
            <DeltaBarSettings settings={settings as DeltaBarOverlaySettings} onChange={onChange}/>
        )}
      </div>
  )
}

function RelativeSettings({
                            settings,
                            onChange
                          }: {
  settings: RelativeOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  return (
      <>
      <span className="multi-settings-row">
      <label className="overlay-setting">
        <NumberInput
            min={RANGES.driversAhead.min}
            max={RANGES.driversAhead.max}
            value={settings.driversAhead}
            onChange={(value) => onChange({driversAhead: value})}
        />
        <span className="overlay-setting-label">{m.driversAhead}</span>
      </label>
      <label className="overlay-setting">
        <NumberInput
            min={RANGES.driversBehind.min}
            max={RANGES.driversBehind.max}
            value={settings.driversBehind}
            onChange={(value) => onChange({driversBehind: value})}
        />
        <span className="overlay-setting-label">{m.driversBehind}</span>
      </label>
      </span>
        <span className="multi-settings-row">
      <DriverRatingSettings settings={settings} onChange={onChange}/>
      </span>
      <StintSettings settings={settings} onChange={onChange}/>
      <span className="multi-settings-row">
        <AvgLapTimeSettings settings={settings} onChange={onChange}/>
        <LastLapTimeSettings settings={settings} onChange={onChange}/>
      </span>
      </>
  )
}

function StandingsSettings({
                             settings,
                             onChange
                           }: {
  settings: StandingsOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  return (
      <>
        <span className="multi-settings-row">
          <label className="overlay-setting">
          <NumberInput
              min={RANGES.topCount.min}
              max={RANGES.topCount.max}
              value={settings.topCount}
              onChange={(value) => onChange({topCount: value})}
          />
          <span className="overlay-setting-label">{m.topCount}</span>
        </label>
        <label className="overlay-setting">
          <NumberInput
              min={RANGES.driversAhead.min}
              max={RANGES.driversAhead.max}
              value={settings.driversAhead}
              onChange={(value) => onChange({driversAhead: value})}
          />
          <span className="overlay-setting-label">{m.driversAhead}</span>
        </label>
        <label className="overlay-setting">
          <NumberInput
              min={RANGES.driversBehind.min}
              max={RANGES.driversBehind.max}
              value={settings.driversBehind}
              onChange={(value) => onChange({driversBehind: value})}
          />
          <span className="overlay-setting-label">{m.driversBehind}</span>
        </label>
        </span>
        <span className="multi-settings-row">
        <ToggleSwitch
            checked={settings.showNationFlag}
            onChange={(checked) => onChange({showNationFlag: checked})}
            label={m.showNationFlag}
        />
        <ToggleSwitch
            checked={settings.showManufacturerLogo}
            onChange={(checked) => onChange({showManufacturerLogo: checked})}
            label={m.showManufacturerLogo}
        />
        </span>
        <span className="multi-settings-row">
          <DriverRatingSettings settings={settings} onChange={onChange}/>
        </span>
        <StintSettings settings={settings} onChange={onChange}/>
        <span className="multi-settings-row">
          <AvgLapTimeSettings settings={settings} onChange={onChange}/>
          <BestLapTimeSettings settings={settings} onChange={onChange}/>
          <LastLapTimeSettings settings={settings} onChange={onChange}/>
        </span>
        <PitStopsAndPenaltiesSettings settings={settings} onChange={onChange}/>
        <ToggleSwitch
          checked={settings.showRealTime}
          onChange={(checked) => onChange({showRealTime: checked})}
          label={m.showRealTime}
        />
      </>
  )
}

function PitStopsAndPenaltiesSettings({
                                        settings,
                                        onChange
                                      }: {
  settings: StandingsOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  const features = SIM_FEATURES[useContext(SimulatorContext)]
  if (!features.pitStopCounts && !features.penaltyFlags) return null
  return (
      <span className="multi-settings-row">
        {features.pitStopCounts && (
            <ToggleSwitch
                checked={settings.showPitStops}
                onChange={(checked) => onChange({showPitStops: checked})}
                label={m.showPitStops}
            />
        )}
        {features.penaltyFlags && (
            <ToggleSwitch
                checked={settings.showPenalties}
                onChange={(checked) => onChange({showPenalties: checked})}
                label={m.showPenalties}
            />
        )}
      </span>
  )
}

// iR/SR toggle independently in both Standings AND Relative.
// Both settings types share the same two fields (DriverRatingOverlaySettings).
// So there is one shared small panel for both.
function DriverRatingSettings({
                                settings,
                                onChange
                              }: {
  settings: RelativeOverlaySettings | StandingsOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  const simulator = useContext(SimulatorContext)
  if (!SIM_FEATURES[simulator].driverRatings) return null

  return (
      <>
        <ToggleSwitch
            checked={settings.showIRating}
            onChange={(checked) => onChange({showIRating: checked})}
            label={m.showIRating}
        />
        {settings.showIRating &&
            <ToggleSwitch
                checked={settings.showIRatingChange}
                onChange={(checked) => onChange({showIRatingChange: checked})}
                label={m.showIRatingChange}
            />}
        <ToggleSwitch
            checked={settings.showSafetyRating}
            onChange={(checked) => onChange({showSafetyRating: checked})}
            label={m.showSafetyRating}
        />
      </>
  )
}

function TiresSettings({
                         settings,
                         onChange
                       }: {
  settings: TiresOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  return (
      <ToggleSwitch
          checked={settings.showWearPct}
          onChange={(checked) => onChange({showWearPct: checked})}
          label={m.showWearPct}
      />
  )
}

function TelemetrySettings({
                             settings,
                             onChange
                           }: {
  settings: TelemetryOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  return (
      <ToggleSwitch
          checked={settings.showRpmNumber}
          onChange={(checked) => onChange({showRpmNumber: checked})}
          label={m.showRpmNumber}
      />
  )
}

function FlagsSettings({
                         settings,
                         onChange
                       }: {
  settings: FlagsOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  return (
      <ToggleSwitch
          checked={settings.showLabel}
          onChange={(checked) => onChange({showLabel: checked})}
          label={m.showLabel}
      />
  )
}

function FuelSettings({
                        settings,
                        onChange
                      }: {
  settings: FuelOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  return (
      <ToggleSwitch
          checked={settings.showLapHistory}
          onChange={(checked) => onChange({showLapHistory: checked})}
          label={m.showLapHistory}
      />
  )
}

function StintSettings({
                         settings,
                         onChange
                       }: {
  settings: StintOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  return (
      <span className="setting-with-hint">
        <ToggleSwitch
            checked={settings.showStint}
            onChange={(checked) => onChange({showStint: checked})}
            label={m.showStint}
        />
        <SimHints hints={m.showStintHints}/>
      </span>
  )
}

function AvgLapTimeSettings({
                              settings,
                              onChange
                            }: {
  settings: AvgLapTimeOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  return (
      <ToggleSwitch
          checked={settings.showAvgLapTime}
          onChange={(checked) => onChange({showAvgLapTime: checked})}
          label={m.showAvgLapTime}
      />
  )
}

function BestLapTimeSettings({
                               settings,
                               onChange
                             }: {
  settings: BestLapTimeOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  return (
      <ToggleSwitch
          checked={settings.showBestLapTime}
          onChange={(checked) => onChange({showBestLapTime: checked})}
          label={m.showBestLapTime}
      />
  )
}

function LastLapTimeSettings({
                               settings,
                               onChange
                             }: {
  settings: LastLapTimeOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  return (
      <ToggleSwitch
          checked={settings.showLastLapTime}
          onChange={(checked) => onChange({showLastLapTime: checked})}
          label={m.showLastLapTime}
      />
  )
}

// Stored as one total-seconds float (targetLapTimeSec), like every other lap
// time in the codebase. Split into min/sec/ms here only for the three input
// fields. <= 0 (all three at 0) means "not set".
// Global setting (see App.tsx). Shared by every overlay that compares against
// the best lap or this target lap time (Lap Timer, Delta Bar, ...).
export function TargetLapTimeInputs({
                                targetLapTimeSec,
                                onChange
                              }: {
  targetLapTimeSec: number
  onChange: (targetLapTimeSec: number) => void
}) {
  const totalMs = Math.max(0, Math.round(targetLapTimeSec * 1000))
  const minutes = Math.floor(totalMs / 60000)
  const seconds = Math.floor((totalMs % 60000) / 1000)
  const millis = totalMs % 1000

  const update = (patch: Partial<{ minutes: number; seconds: number; millis: number }>) => {
    const nextMinutes = patch.minutes ?? minutes
    const nextSeconds = patch.seconds ?? seconds
    const nextMillis = patch.millis ?? millis
    onChange(nextMinutes * 60 + nextSeconds + nextMillis / 1000)
  }

  return (
      <span className="multi-settings-row target-time-row">
      <label className="overlay-setting">
        <NumberInput min={0} max={999} value={minutes} onChange={(value) => update({minutes: value})}/>
        <span className="overlay-setting-label">:</span>
      </label>
      <label className="overlay-setting">
        <NumberInput min={0} max={59} value={seconds} onChange={(value) => update({seconds: value})}/>
        <span className="overlay-setting-label">.</span>
      </label>
      <label className="overlay-setting">
        <NumberInput min={0} max={999} value={millis} onChange={(value) => update({millis: value})}/>
        <span className="overlay-setting-label">{m.targetTime}</span>
      </label>
      <button
          type="button"
          className="overlay-in-line-button"
          title={m.resetTargetTime}
          aria-label={m.resetTargetTime}
          onClick={() => onChange(0)}
      >
        {m.resetTargetTime_short}
      </button>
      </span>
  )
}

function DeltaBarSettings({
                            settings,
                            onChange
                          }: {
  settings: DeltaBarOverlaySettings
  onChange: (patch: Partial<AnyOverlaySettings>) => void
}) {
  return (
      <>
        <label className="overlay-setting">
          <SuffixNumberInput
              value={settings.barWidthPx}
              suffix={m.barWidthUnit}
              min={RANGES.barWidthPx.min}
              max={RANGES.barWidthPx.max}
              step={10}
              onChange={(value) => onChange({barWidthPx: value})}
          />
          <span className="overlay-setting-label">{m.barWidth}</span>
        </label>
        <ToggleSwitch
            checked={settings.showDeltaNumber}
            onChange={(checked) => onChange({showDeltaNumber: checked})}
            label={m.showDeltaNumber}
        />
      </>
  )
}
