import { useEffect, useState } from 'react'
import { ExternalLink, Plus, X } from 'lucide-react'
import type { DirectorCarStints, DirectorFrame, DirectorSettings } from '../../../shared/director'
import type { SimulatorId } from '../../../shared/types'
import { messages } from '../../../shared/messages'
import { driverIdFromName } from '../../../shared/utils'
import {
  normalizeFeedUrl,
  parseCustomerId,
  VIDEO_FEED_NAME_MAX_LENGTH,
  VIDEO_FEED_URL_MAX_LENGTH,
  VIDEO_FEEDS_MAX,
  type EmbedCheck,
  type VideoFeed
} from '../../../shared/videoFeeds'
import { Dropdown } from '../../control/src/Dropdown'
import { ToggleSwitch } from '../../control/src/Elements'

const m = messages.director

interface VideoFeedControlsProps {
  frame: DirectorFrame | null
  simulator: SimulatorId | null
  stints: DirectorCarStints | null
  feeds: VideoFeed[]
  settings: DirectorSettings['videoFeed']
  onFeeds: (feeds: VideoFeed[]) => void
  onChange: (patch: Partial<DirectorSettings['videoFeed']>) => void
  onCheck: (url: string) => Promise<EmbedCheck>
  onOpen: (url: string) => void
}

export function VideoFeedControls(props: VideoFeedControlsProps) {
  const { frame, simulator, stints, feeds, settings, onFeeds, onChange, onCheck, onOpen } = props
  const [manual, setManual] = useState('')
  const isLmu = simulator === 'lmu'
  const names = knownDrivers(frame, stints, isLmu)
  const cameraDriverId = frame?.cars.find((car) => car.carIdx === frame.camera?.carIdx)?.driverId ?? null
  const full = feeds.length >= VIDEO_FEEDS_MAX

  const add = (driverId: number, simName: string) => {
    if (full || feeds.some((feed) => feed.driverId === driverId)) return
    onFeeds([...feeds, { driverId, simName, name: '', url: '' }])
  }
  const manualName = manual.trim()
  const manualId = isLmu ? (manualName === '' ? null : driverIdFromName(manualName)) : parseCustomerId(manual)
  const canAddManual = !full && manualId !== null && !feeds.some((feed) => feed.driverId === manualId)
  const addManual = () => {
    if (manualId === null || !canAddManual) return
    add(manualId, isLmu ? manualName : (names.get(manualId) ?? ''))
    setManual('')
  }
  const options = [...names]
    .filter(([driverId]) => !feeds.some((feed) => feed.driverId === driverId))
    .map(([driverId, name]) => ({ value: String(driverId), label: name }))

  return (
    <div className="director-fields">
      <ToggleSwitch
        label={m.videoFeedShowName}
        checked={settings.videoFeedName}
        onChange={(videoFeedName) => onChange({ videoFeedName })}
      />
      <ToggleSwitch
        label={m.videoFeedKeepConnected}
        checked={settings.videoFeedKeepConnected}
        onChange={(videoFeedKeepConnected) => onChange({ videoFeedKeepConnected })}
      />
      {settings.videoFeedKeepConnected && <span className="hint">{m.videoFeedKeepConnectedHint}</span>}
      {feeds.length === 0 && <span className="hint">{m.videoFeedNone}</span>}
      <ul className="director-video-feeds">
        {feeds.map((feed) => (
          <FeedRow
            key={feed.driverId}
            feed={feed}
            simName={names.get(feed.driverId) ?? feed.simName}
            onCamera={feed.driverId === cameraDriverId}
            onChange={(patch) => onFeeds(feeds.map((entry) => (entry === feed ? { ...entry, ...patch } : entry)))}
            onRemove={() => onFeeds(feeds.filter((entry) => entry !== feed))}
            onCheck={onCheck}
            onOpen={onOpen}
          />
        ))}
      </ul>
      <div className="director-monitor-row">
        <Dropdown
          ariaLabel={m.videoFeedPick}
          className="director-video-feed-pick"
          value=""
          disabled={full || options.length === 0}
          options={[{ value: '', label: m.videoFeedPick, disabled: true }, ...options]}
          onChange={(value) => add(Number(value), names.get(Number(value)) ?? '')}
        />
        <input
          type="text"
          className="director-video-feed-manual"
          aria-label={isLmu ? m.videoFeedManualName : m.videoFeedManualId}
          placeholder={isLmu ? m.videoFeedManualName : m.videoFeedManualId}
          maxLength={VIDEO_FEED_NAME_MAX_LENGTH}
          value={manual}
          onChange={(event) => setManual(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') addManual()
          }}
        />
        <button type="button" className="director-small-btn" disabled={!canAddManual} onClick={addManual}>
          <Plus />
          {m.videoFeedAdd}
        </button>
      </div>
    </div>
  )
}

// Current driver of every car, plus all drivers of the car in the stint history.
function knownDrivers(frame: DirectorFrame | null, stints: DirectorCarStints | null, isLmu: boolean): Map<number, string> {
  const drivers = [
    ...(frame?.cars ?? []).map((car) => ({ id: car.driverId, name: car.name })),
    ...(stints?.drivers ?? []).map((driver) => ({ id: driver.driverId, name: driver.driverName }))
  ]
  const names = new Map<number, string>()
  for (const { id, name } of drivers) {
    // iRacing AI drivers have no customer ID of their own.
    if (id !== null && (isLmu ? id < 0 : id > 0) && !names.has(id)) names.set(id, name)
  }
  return new Map([...names].sort(([, a], [, b]) => a.localeCompare(b)))
}

interface FeedRowProps {
  feed: VideoFeed
  simName: string
  onCamera: boolean
  onChange: (patch: Partial<VideoFeed>) => void
  onRemove: () => void
  onCheck: (url: string) => Promise<EmbedCheck>
  onOpen: (url: string) => void
}

type UrlStatus = EmbedCheck | 'invalid' | 'checking' | null

function FeedRow({ feed, simName, onCamera, onChange, onRemove, onCheck, onOpen }: FeedRowProps) {
  const [name, setName] = useState(feed.name)
  const [url, setUrl] = useState(feed.url)
  const [status, setStatus] = useState<UrlStatus>(null)
  useEffect(() => setName(feed.name), [feed.name])
  useEffect(() => setUrl(feed.url), [feed.url])

  // The answer of an older address must not overwrite the status of the current one.
  useEffect(() => {
    if (status !== 'checking') return
    let current = true
    void onCheck(feed.url).then((result) => {
      if (current) setStatus(result)
    })
    return () => {
      current = false
    }
  }, [status, feed.url])

  const saveUrl = () => {
    const clean = normalizeFeedUrl(url)
    if (clean === null) {
      setStatus('invalid')
      return
    }
    setUrl(clean)
    if (clean !== feed.url) {
      onChange({ url: clean })
      setStatus(clean === '' ? null : 'checking')
    } else if (status === 'invalid') setStatus(null)
  }
  const label = simName || m.videoFeedUnknown

  return (
    <li>
      <div className="director-video-feed-head">
        <span>{label}</span>
        <span className="hint">{feed.driverId > 0 ? m.videoFeedId(feed.driverId) : m.videoFeedLmu}</span>
        {onCamera && <span className="hint">{m.videoFeedOnCamera}</span>}
        <button
          type="button"
          className="overlay-in-line-button"
          title={m.videoFeedRemove}
          aria-label={m.videoFeedRemove}
          onClick={onRemove}
        >
          <X />
        </button>
      </div>
      <div className="director-video-feed-inputs">
        <input
          type="text"
          className="director-video-feed-name"
          aria-label={m.videoFeedNameLabel}
          title={m.videoFeedNameLabel}
          placeholder={simName || m.videoFeedNamePlaceholder}
          maxLength={VIDEO_FEED_NAME_MAX_LENGTH}
          value={name}
          onChange={(event) => setName(event.target.value)}
          onBlur={() => {
            const clean = name.trim()
            setName(clean)
            if (clean !== feed.name) onChange({ name: clean })
          }}
          onKeyDown={blurOnEnter}
        />
        <input
          type="text"
          className="director-video-feed-url"
          aria-label={m.videoFeedUrl}
          placeholder={m.videoFeedUrl}
          maxLength={VIDEO_FEED_URL_MAX_LENGTH}
          value={url}
          onChange={(event) => setUrl(event.target.value)}
          onBlur={saveUrl}
          onKeyDown={blurOnEnter}
        />
        <button
          type="button"
          className="overlay-in-line-button"
          title={m.videoFeedOpen}
          aria-label={m.videoFeedOpen}
          disabled={feed.url === ''}
          onClick={() => onOpen(feed.url)}
        >
          <ExternalLink />
        </button>
      </div>
      {status !== null && (
        <span className={`hint ${status === 'ok' || status === 'checking' ? '' : 'director-warning'}`} role="status">
          {m.videoFeedStatus[status]}
        </span>
      )}
    </li>
  )
}

function blurOnEnter(event: React.KeyboardEvent<HTMLInputElement>): void {
  if (event.key === 'Enter') event.currentTarget.blur()
}
