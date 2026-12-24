import { sanitizeStartFinishMarkup, wrapSvg } from './svg'
import { tagsOf, trackTitle } from './report'
import type { Manifest, TrackResult } from './types'

// One HTML file without external resources. The page places the dots with the browser's
// own path functions and the same formula as TrackMapOverlay.tsx.
export function buildPreview(results: TrackResult[], previousManifest: Manifest): string {
  const tracks = results
    .filter((result) => result.shape)
    .map((result) => {
      const { record, status, calibration, previous, warnings, turns } = result
      const shape = result.shape!
      const reference = calibration?.auto ? { path: shape.path, ...calibration.auto } : previous
      return {
        id: record.trackId,
        title: trackTitle(record),
        status,
        info: [status, calibration?.method, calibration?.confidence, `direction ${shape.direction}`, `offset ${shape.offset}`]
          .filter(Boolean)
          .join(', '),
        tags: tagsOf(result, previousManifest),
        warnings,
        path: shape.path,
        direction: shape.direction,
        offset: shape.offset,
        fit: shape.fit ?? { scale: 1, x: 0, y: 0, marker: '' },
        marker: shape.startFinishMarkup
          ? sanitizeStartFinishMarkup(wrapSvg(shape.startFinishMarkup), `t${record.trackId}-`).markup
          : '',
        turns: turns.map(({ label, x, y }) => ({ label, x: Math.round(x), y: Math.round(y) })),
        old: reference ? { path: reference.path, direction: reference.direction, offset: reference.offset } : null
      }
    })
  // A "<" could close the script element.
  const data = JSON.stringify(tracks).replace(/</g, '\\u003c')
  return PAGE.replace('__DATA__', () => data)
}

const PAGE = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>YAiRO track map preview</title>
<style>
  body { margin: 0; background: #0f0f10; color: #ededed; font: 14px "Segoe UI", sans-serif; }
  header { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; gap: 8px 16px; align-items: center; padding: 12px 16px; background: #18181a; border-bottom: 1px solid rgba(237, 237, 237, 0.08); }
  label { display: flex; gap: 4px; align-items: center; }
  input[type=search] { padding: 4px 8px; background: #0f0f10; color: inherit; border: 1px solid #3a3a3d; border-radius: 4px; font: inherit; }
  .legend { color: #a0a0a5; }
  main { display: grid; grid-template-columns: repeat(auto-fill, minmax(440px, 1fr)); gap: 16px; padding: 16px; }
  article { background: #18181a; border-radius: 8px; padding: 12px; min-height: 320px; scroll-margin-top: 80px; }
  article:target { outline: 2px solid #ededed; }
  article[hidden] { display: none; }
  h2 { margin: 0 0 4px; font-size: 14px; font-weight: 600; }
  p { margin: 0 0 4px; font-size: 12px; color: #a0a0a5; }
  p.warning { color: #e5b84b; }
  svg { display: block; width: 100%; }
  .outline { fill: none; stroke: #6d6d72; stroke-linejoin: round; }
  .turn { fill: #a0a0a5; font-size: 40px; }
  .zero { fill: #35c46a; }
  .next { fill: #ffffff; }
  .old { fill: none; stroke: #e0483e; stroke-width: 8; }
</style>
</head>
<body>
<header>
  <span id="count"></span>
  <label><input type="checkbox" value="new"> New</label>
  <label><input type="checkbox" value="changed"> Changed</label>
  <label><input type="checkbox" value="review"> Review</label>
  <label><input type="checkbox" value="medium"> One signal</label>
  <label><input type="checkbox" value="removed"> Removed</label>
  <label><input type="checkbox" value="excluded"> Excluded</label>
  <input type="search" placeholder="ID or name">
  <span class="legend">Green: 0 %. White: 1 % to 5 %, in driving direction. Red ring: 0 % without the override or before this run</span>
</header>
<main></main>
<script type="application/json" id="data">__DATA__</script>
<script>
const NS = 'http://www.w3.org/2000/svg'
const tracks = JSON.parse(document.getElementById('data').textContent)
const main = document.querySelector('main')
const search = document.querySelector('input[type=search]')
const boxes = [...document.querySelectorAll('input[type=checkbox]')]

function svgElement(name, attributes, parent) {
  const element = document.createElementNS(NS, name)
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value)
  parent.append(element)
  return element
}

function fitted(track, point) {
  return { x: point.x * track.fit.scale + track.fit.x, y: point.y * track.fit.scale + track.fit.y }
}

function pointAt(track, path, shape, lapDistPct) {
  return fitted(track, path.getPointAtLength(((1 + shape.offset + shape.direction * lapDistPct) % 1) * path.getTotalLength()))
}

function draw(article, track) {
  const svg = svgElement('svg', { viewBox: '0 0 1920 1080' }, article)
  const path = svgElement('path', {
    d: track.path,
    class: 'outline',
    transform: 'translate(' + track.fit.x + ' ' + track.fit.y + ') scale(' + track.fit.scale + ')',
    'stroke-width': 30 / track.fit.scale
  }, svg)
  svgElement('g', { transform: track.fit.marker }, svg).innerHTML = track.marker
  for (const turn of track.turns) svgElement('text', { ...fitted(track, turn), class: 'turn' }, svg).textContent = turn.label
  for (let step = 5; step >= 0; step--) {
    const point = pointAt(track, path, track, step / 100)
    svgElement('circle', { cx: point.x, cy: point.y, r: step === 0 ? 22 : 10, class: step === 0 ? 'zero' : 'next' }, svg)
  }
  if (track.old) {
    const oldPath = document.createElementNS(NS, 'path')
    oldPath.setAttribute('d', track.old.path)
    const point = pointAt(track, oldPath, track.old, 0)
    const now = pointAt(track, path, track, 0)
    if (track.old.direction !== track.direction || Math.hypot(point.x - now.x, point.y - now.y) > 10) {
      svgElement('circle', { cx: point.x, cy: point.y, r: 34, class: 'old' }, svg)
    }
  }
}

// Cards are drawn when they come near the viewport.
const observer = new IntersectionObserver((entries) => {
  for (const { isIntersecting, target } of entries) {
    if (!isIntersecting) continue
    observer.unobserve(target)
    draw(target, target.track)
  }
}, { rootMargin: '800px' })

for (const track of tracks) {
  const article = document.createElement('article')
  article.id = 'track-' + track.id
  article.track = track
  const add = (tag, text, className) => {
    const element = document.createElement(tag)
    element.textContent = text
    if (className) element.className = className
    article.append(element)
  }
  add('h2', track.id + ' ' + track.title)
  add('p', track.info)
  for (const warning of track.warnings) add('p', warning, 'warning')
  main.append(article)
  observer.observe(article)
}

function filter() {
  const wanted = boxes.filter((box) => box.checked).map((box) => box.value)
  const text = search.value.trim().toLowerCase()
  let count = 0
  for (const article of main.children) {
    const { id, title, tags, status } = article.track
    const visible =
      (wanted.length === 0 || wanted.some((value) => value === status || tags.includes(value))) &&
      (text === '' || String(id) === text || title.toLowerCase().includes(text))
    article.hidden = !visible
    if (visible) count++
  }
  document.getElementById('count').textContent = count + ' of ' + tracks.length
}
boxes.forEach((box) => box.addEventListener('change', filter))
search.addEventListener('input', filter)
filter()
// The cards did not exist when the browser first looked for the link target.
if (location.hash) document.querySelector(location.hash)?.scrollIntoView()
</script>
</body>
</html>
`
