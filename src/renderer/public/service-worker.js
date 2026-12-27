// While YAiRO is not running, a page gets this answer and loads again once YAiRO is there.
// The error page of the browser waits up to 30 minutes between two tries.
const WAITING_PAGE = `<!DOCTYPE html>
<title>Waiting for YAiRO</title>
<script>
  const connect = () => {
    const socket = new WebSocket('ws://' + location.host + '/?scope=setup')
    socket.onopen = () => location.reload()
    socket.onclose = () => setTimeout(connect, 1000)
  }
  connect()
</script>`

self.addEventListener('install', () => self.skipWaiting())

self.addEventListener('fetch', (event) => {
  if (event.request.mode !== 'navigate') return
  event.respondWith(
    fetch(event.request).catch(() => new Response(WAITING_PAGE, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }))
  )
})
