import { useState, type CSSProperties } from 'react'

interface VideoFeedGraphicProps {
  url: string
  // null = without name.
  name: string | null
  classColorHex: string
}

// Page of another site, usually a webcam. Stays hidden until it is loaded.
export function VideoFeedGraphic({ url, name, classColorHex }: VideoFeedGraphicProps) {
  const [loaded, setLoaded] = useState(false)
  return (
    <div className={`bc-video-feed ${loaded ? 'loaded' : ''}`} style={{ '--class-color': classColorHex } as CSSProperties}>
      {/* No pop-ups, no downloads, and the page cannot replace ours. */}
      <iframe
        src={url}
        title="Video feed"
        allow="autoplay"
        sandbox="allow-scripts allow-same-origin"
        onLoad={() => setLoaded(true)}
      />
      {name !== null && <span className="bc-video-feed-name">{name}</span>}
    </div>
  )
}
