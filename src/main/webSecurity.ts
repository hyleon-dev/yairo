import { app, session } from 'electron'

// The windows show only our own pages, so everything beyond that is blocked.
export function hardenWebContents(): void {
  // No page of the app needs a permission, e.g. microphone or location.
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, callback) => callback(false))
  session.defaultSession.setPermissionCheckHandler(() => false)
}

app.on('web-contents-created', (_evt, contents) => {
  contents.on('will-navigate', (event) => {
    // The dev server reloads the page after a change.
    if (event.url !== contents.getURL()) event.preventDefault()
  })
  contents.on('will-attach-webview', (event) => event.preventDefault())
  contents.setWindowOpenHandler(() => ({ action: 'deny' }))
})
