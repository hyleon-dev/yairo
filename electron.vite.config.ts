import { basename, dirname, resolve } from 'path'
import { defineConfig, externalizeDepsPlugin } from 'electron-vite'
import react from '@vitejs/plugin-react'
import type { Plugin } from 'vite'
import { NEWS_IMAGE_SOURCES } from './src/shared/links'
import { OVERLAY_SERVER_PORT } from './src/shared/types'

const SERVER = `127.0.0.1:${OVERLAY_SERVER_PORT}`

const DEFAULT_CSP = {
  'default-src': ["'none'"],
  'script-src': ["'self'"],
  // React and the color filters set style attributes.
  'style-src': ["'self'", "'unsafe-inline'"],
  'img-src': ["'self'", 'data:'],
  'font-src': ["'self'", 'data:'],
  'connect-src': ["'self'", `ws://${SERVER}`, `ws://localhost:${OVERLAY_SERVER_PORT}`],
  'worker-src': ["'self'"],
  'base-uri': ["'none'"],
  'form-action': ["'none'"]
}

// What a page needs beyond the default, by its folder in src/renderer.
const EXTRA_CSP: Record<string, Partial<Record<keyof typeof DEFAULT_CSP | 'frame-src', string[]>>> = {
  // News images and the preview of an own setup cover.
  control: { 'img-src': [`http://${SERVER}`, ...NEWS_IMAGE_SOURCES] },
  // Webcam pages of the video feed.
  broadcast: { 'frame-src': ['http:', 'https:'] }
}

// Only in the build. The dev server needs inline scripts.
function contentSecurityPolicy(): Plugin {
  return {
    name: 'yairo-csp',
    apply: 'build',
    transformIndexHtml(_html, { filename }) {
      const policy: Record<string, string[]> = { ...DEFAULT_CSP }
      for (const [directive, sources] of Object.entries(EXTRA_CSP[basename(dirname(filename))] ?? {})) {
        policy[directive] = [...(policy[directive] ?? []), ...sources]
      }
      const content = Object.entries(policy)
        .map(([directive, sources]) => [directive, ...sources].join(' '))
        .join('; ')
      return [{ tag: 'meta', attrs: { 'http-equiv': 'Content-Security-Policy', content }, injectTo: 'head-prepend' }]
    }
  }
}

export default defineConfig({
  main: {
    plugins: [externalizeDepsPlugin()],
    build: {
      rollupOptions: {
        input: {
          index: resolve(__dirname, 'src/main/index.ts'),
          // Exclusive worker-thread for the sim connection,
          // needs own file because new Worker(...) expects a file path at runtime
          simWorker: resolve(__dirname, 'src/main/simWorker.ts')
        }
      }
    }
  },
  preload: {
    plugins: [externalizeDepsPlugin()]
  },
  renderer: {
    root: 'src/renderer',
    plugins: [react(), contentSecurityPolicy()],
    build: {
      rollupOptions: {
        input: {
          control: resolve(__dirname, 'src/renderer/control/index.html'),
          overlay: resolve(__dirname, 'src/renderer/overlay/index.html'),
          director: resolve(__dirname, 'src/renderer/director/index.html'),
          // OBS browser sources of the TV director, only served via overlayServer.ts
          broadcast: resolve(__dirname, 'src/renderer/broadcast/index.html'),
          // OBS browser source that covers the car setup, only served via overlayServer.ts
          setupCover: resolve(__dirname, 'src/renderer/setup-cover/index.html')
        }
      }
    }
  }
})
