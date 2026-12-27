// For pages of the local server, in OBS or a browser.

const RETRY_MS = 1000

// Lets the page load on its own when OBS starts before YAiRO, see public/service-worker.js.
export function registerServiceWorker(): void {
  void navigator.serviceWorker?.register('/service-worker.js')
}

// When YAiRO is back after a restart, the page loads again, because an update may have changed its code.
export function connectToServer(url: string, onMessage: (data: string) => void, onLost: () => void): () => void {
  let socket: WebSocket
  let retryTimer: ReturnType<typeof setTimeout> | undefined
  let lost = false
  let closed = false

  const connect = () => {
    socket = new WebSocket(url)
    socket.addEventListener('open', () => {
      if (lost && !closed) window.location.reload()
    })
    socket.addEventListener('message', (event) => {
      if (!lost && !closed) onMessage(event.data as string)
    })
    socket.addEventListener('close', () => {
      if (closed) return
      lost = true
      onLost()
      retryTimer = setTimeout(connect, RETRY_MS)
    })
  }

  connect()
  return () => {
    closed = true
    clearTimeout(retryTimer)
    socket.close()
  }
}
