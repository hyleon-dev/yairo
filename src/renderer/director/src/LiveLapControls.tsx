import {
  DIRECTOR_SETTING_RANGES,
  LIVE_LAP_REFERENCES,
  type DirectorFrame,
  type DirectorSettings,
  type LiveLapReference
} from '../../../shared/director'
import { formatDelta, formatLapTime, formatRunningTime } from '../../../shared/directorFormat'
import { messages } from '../../../shared/messages'
import { Dropdown } from '../../control/src/Dropdown'
import { NumberInput } from '../../control/src/Elements'
import { Field } from './Panel'

const m = messages.director
const CAMERA_VALUE = 'camera'

interface LiveLapControlsProps {
  frame: DirectorFrame | null
  settings: DirectorSettings['liveLap']
  carIdx: number | null
  onCar: (carIdx: number | null) => void
  onChange: (patch: Partial<DirectorSettings['liveLap']>) => void
}

export function LiveLapControls({ frame, settings, carIdx, onCar, onChange }: LiveLapControlsProps) {
  const cameraCar = frame?.cars.find((car) => car.carIdx === frame.camera?.carIdx)
  const lap = frame?.liveLap ?? null
  const holdRange = DIRECTOR_SETTING_RANGES.liveLapHoldSec
  const options = [
    { value: CAMERA_VALUE, label: m.liveLapCamera(cameraCar?.code ?? null) },
    ...(frame?.cars ?? [])
      .filter((car) => car.status !== 'out')
      .map((car) => ({ value: String(car.carIdx), label: `P${car.classPosition || car.position || '–'} ${car.code} ${car.name}` }))
  ]
  const ideal = (frame?.classes ?? []).filter((entry) => entry.idealLapSec !== null)

  return (
    <div className="director-fields">
      <Field label={m.liveLapCar}>
        <Dropdown
          ariaLabel={m.liveLapCar}
          value={carIdx === null ? CAMERA_VALUE : String(carIdx)}
          options={options}
          onChange={(value) => onCar(value === CAMERA_VALUE ? null : Number(value))}
        />
      </Field>

      {lap ? (
        <div className="director-live-lap">
          <strong className={lap.finished ? 'director-live-finished' : ''}>{formatRunningTime(lap.lapTimeSec)}</strong>
          <span className={lap.deltaSec !== null && lap.deltaSec <= 0 ? 'director-live-faster' : 'director-live-slower'}>
            {formatDelta(lap.deltaSec)}
          </span>
          {lap.projectedClassPosition !== null && <span>{m.liveLapProjected(lap.projectedClassPosition)}</span>}
          <small className="hint director-live-reference">
            {lap.referenceLapSec !== null
              ? m.liveLapReferenceInfo(formatLapTime(lap.referenceLapSec), lap.reference === 'own')
              : m.liveLapNoReference}
          </small>
          <span className="director-live-sectors">
            {lap.sectors.map((sector, index) => (
              <span key={index} className={`director-live-sector ${sector.color ?? ''}`}>
                {sector.time !== null ? formatLapTime(sector.time) : '–'}
              </span>
            ))}
          </span>
        </div>
      ) : (
        <span className="hint">{m.liveLapNone}</span>
      )}

      <Field label={m.liveLapReference}>
        <Dropdown
          ariaLabel={m.liveLapReference}
          value={settings.liveLapReference}
          options={LIVE_LAP_REFERENCES.map((reference) => ({ value: reference, label: m.liveLapReferences[reference] }))}
          onChange={(value) => onChange({ liveLapReference: value as LiveLapReference })}
        />
      </Field>
      <Field label={m.liveLapHoldSec}>
        <NumberInput
          value={settings.liveLapHoldSec}
          min={holdRange?.min}
          max={holdRange?.max}
          onChange={(liveLapHoldSec) => onChange({ liveLapHoldSec })}
        />
      </Field>

      {ideal.length > 0 && (
        <>
          <span className="director-subheading">{m.liveLapIdeal}</span>
          <div className="director-classes">
            {ideal.map((entry) => (
              <div key={entry.classId} className="director-class-row">
                <span className="director-class-color" style={{ background: entry.colorHex }} />
                <span className="director-class-sim">{entry.className}</span>
                <span className="director-num">{formatLapTime(entry.idealLapSec ?? 0)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
