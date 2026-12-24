import path from 'node:path'

const root = path.join(__dirname, '..', '..')
const dataDir = path.join(__dirname, 'data')

export const assetsDir = path.join(root, 'resources', 'trackmap-assets')
export const manualFile = path.join(dataDir, 'manual-tracks.json')
export const overrideFile = path.join(dataDir, 'calibration-overrides.json')
export const manifestFile = path.join(dataDir, 'tracks-manifest.json')
export const shippedFile = path.join(root, 'src', 'renderer', 'overlay', 'src', 'trackmaps', 'data.json')
export const probeCacheFile = path.join(assetsDir, 'probe-cache.json')
