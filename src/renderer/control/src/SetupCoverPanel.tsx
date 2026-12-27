import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Check, Link } from 'lucide-react'
import { OVERLAY_SERVER_PORT, type SetupCoverImageError, type SetupCoverState } from '../../../shared/types'
import { messages } from '../../../shared/messages'
import { DEFAULT_COVER_IMAGE, SetupCover } from '../../setup-cover/src/cover'
import { SimHints } from './Elements'
import { PreviewScene } from './OverlayPreview'

const m = messages.setupCover
const mControl = messages.control
const PREVIEW_SIZE_KEY = 'setup-cover-preview-size'
const PREVIEW_SIZE = { min: 20, max: 100 }
const SERVER_URL = `http://127.0.0.1:${OVERLAY_SERVER_PORT}`

function loadPreviewSize(): number {
  const saved = Number(localStorage.getItem(PREVIEW_SIZE_KEY))
  return saved >= PREVIEW_SIZE.min && saved <= PREVIEW_SIZE.max ? saved : PREVIEW_SIZE.max
}

interface PreviewProps {
  imageUrl: string | null
  accentColor: string
  // Between the preview and its size slider.
  children: ReactNode
}

function SetupCoverPreview({ imageUrl, accentColor, children }: PreviewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const coverRef = useRef<SetupCover | null>(null)
  // Only simulates the size of the source in OBS.
  const [size, setSize] = useState(loadPreviewSize)

  useEffect(() => {
    const cover = new SetupCover(containerRef.current!)
    coverRef.current = cover
    return () => cover.destroy()
  }, [])

  useEffect(() => coverRef.current?.setImage(imageUrl), [imageUrl])
  useEffect(() => coverRef.current?.setAccentColor(accentColor), [accentColor])

  const changeSize = (next: number) => {
    setSize(next)
    localStorage.setItem(PREVIEW_SIZE_KEY, String(next))
  }

  return (
    <>
      <figure className="cc-preview" aria-label={m.previewLabel}>
        <PreviewScene />
        <div className="cc-preview-cover" style={{ inset: `${(100 - size) / 2}%` }}>
          <div ref={containerRef} />
        </div>
      </figure>
      {children}
      <div className="cc-option">
        <span className="cc-option-label">
          {m.previewSize}
        </span>
        <div className="cc-cover-size">
          <input
            type="range"
            aria-label={m.previewSize}
            min={PREVIEW_SIZE.min}
            max={PREVIEW_SIZE.max}
            value={size}
            onChange={(e) => changeSize(Number(e.target.value))}
          />
          <span className="cc-cover-size-value">{size}%</span>
        </div>
      </div>
    </>
  )
}

export function SetupCoverPanel({ accentColor }: { accentColor: string }) {
  const [state, setState] = useState<SetupCoverState | null>(null)
  const [error, setError] = useState<SetupCoverImageError | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    window.overlayApi.setupCover.get().then(setState)
  }, [])

  const copyUrl = () => {
    window.overlayApi.copyToClipboard(`${SERVER_URL}/overlays/setup-cover`)
    setCopied(true)
    setTimeout(() => setCopied(false), 1500)
  }

  const chooseImage = () => {
    window.overlayApi.setupCover.chooseImage().then((result) => {
      setState(result.state)
      setError(result.error)
    })
  }

  const resetImage = () => {
    window.overlayApi.setupCover.resetImage().then(setState)
    setError(null)
  }

  const isCustom = state !== null && state.customImage !== null

  return (
    <section className="cc-detail" aria-label={m.name}>
      <div className="cc-detail-head">
        <h2>{m.name}</h2>
        <SimHints hints={m.hints} />
        <div className="cc-detail-actions">
          <button type="button" className="text-btn" onClick={copyUrl}>
            {copied ? <Check /> : <Link />}
            {copied ? mControl.copied : mControl.copyUrl}
          </button>
        </div>
      </div>
      {state && (
        <>
          <SetupCoverPreview
            imageUrl={state.customImage ? SERVER_URL + state.customImage : DEFAULT_COVER_IMAGE}
            accentColor={accentColor}
          >
            <div className="cc-option">
              <span className="cc-option-label">
                {isCustom ? m.customImage : m.defaultImage}
                <span className="cc-option-hint">{m.imageHint}</span>
              </span>
              <div className="cc-cover-actions">
                {isCustom && (
                  <button type="button" className="secondary-btn" onClick={resetImage}>
                    {m.useDefault}
                  </button>
                )}
                <button type="button" className="secondary-btn" onClick={chooseImage}>
                  {m.chooseImage}
                </button>
              </div>
            </div>
            {error && (
              <p className="cc-cover-error" role="alert">
                {m.errors[error]}
              </p>
            )}
          </SetupCoverPreview>
          <p className="cc-cover-text">{m.description}</p>
        </>
      )}
    </section>
  )
}
