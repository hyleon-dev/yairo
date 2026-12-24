import { describe, expect, it } from 'vitest'
import { collectShapes, extractActivePath, firstLoop, MARKER_COLOR, parseSvg, parseTurnLabels, pathHash, sanitizeStartFinishMarkup, wrapSvg } from './svg'

const sanitize = (inner: string, prefix?: string) => sanitizeStartFinishMarkup(wrapSvg(inner), prefix)

describe('extractActivePath', () => {
  it('takes the first subpath and cleans line breaks', () => {
    const svg = '<svg><path class="a" d="M0,0\r\n\tL100,0 L100,100 L0,100z M5,5 L6,6z"/><path d="M1,1 L2,2"/></svg>'
    expect(extractActivePath(svg)).toBe('M0,0 L100,0 L100,100 L0,100Z')
  })

  it('does not mix up d and id', () => {
    expect(extractActivePath('<svg><path id="track" d="M0,0L100,0L100,100L0,100z"/></svg>')).toBe('M0,0L100,0L100,100L0,100Z')
  })

  it('gives null without a usable path', () => {
    expect(extractActivePath('<svg><rect/></svg>')).toBeNull()
    expect(extractActivePath('<svg><path d="M0,0 L1,1 &quot;onload=alert(1)"/></svg>')).toBeNull()
  })

  it('hashes without regard to whitespace runs', () => {
    expect(pathHash('M0,0  L1,1Z')).toBe(pathHash('M0,0 L1,1Z '))
    expect(pathHash('M0,0 L1,1Z')).toHaveLength(12)
  })
})

describe('firstLoop', () => {
  it('drops the second edge of the track', () => {
    expect(firstLoop('M0,0h10v10h-10m2,-8h6v6h-6Z')).toBe('M0,0h10v10h-10Z')
    expect(firstLoop('m0,0h10v10h-10Z')).toBe('m0,0h10v10h-10Z')
  })
})

describe('sanitizeStartFinishMarkup', () => {
  it('removes active content', () => {
    const { markup, warnings } = sanitize(
      '<script>alert(1)</script><foreignObject><div/></foreignObject><a href="https://x.y"><path d="M0 0"/></a>' +
        '<rect onload="x()" width="1" height="2" fill="url(https://x.y)"/><use href="https://x.y#a"/><title>Text</title>'
    )
    expect(markup).toBe('<rect width="1" height="2"/><use/>')
    expect(warnings).toHaveLength(3)
  })

  it('keeps only simple class rules', () => {
    const css = '@import url(x.css);.cls-1{fill:#D82520;behavior:url(x)}body{fill:red}.b{stroke:#d82520;stroke-linecap:round}'
    expect(sanitize(`<style>${css}</style>`).markup).toBe(
      `<style>.cls-1{fill:${MARKER_COLOR}}.b{stroke:${MARKER_COLOR};stroke-linecap:round}</style>`
    )
  })

  it('moves inline styles to attributes', () => {
    expect(sanitize('<path d="M0 0" style="fill: #D82520;"/>').markup).toBe(`<path d="M0 0" fill="${MARKER_COLOR}"/>`)
  })

  it('reports unknown colors', () => {
    expect(sanitize('<rect fill="#00ff00"/>').warnings).toEqual(['start-finish.svg has an unexpected color: #00ff00'])
  })

  it('adds the prefix to ids, classes and references', () => {
    const inner = '<style>.a{fill:none}</style><symbol id="s" viewBox="0 0 1 1"><rect class="a"/></symbol><use xlink:href="#s"/>'
    expect(sanitize(inner, 't1-').markup).toBe(
      '<style>.t1-a{fill:none}</style><symbol id="t1-s" viewBox="0 0 1 1"><rect class="t1-a"/></symbol><use xlink:href="#t1-s"/>'
    )
  })

  it('does not change its own output', () => {
    const once = sanitize('<g><path d="M0 0" style="fill:#d82520"/><line x1="1" x2="2"/></g>').markup
    expect(sanitize(once).markup).toBe(once)
  })
})

describe('collectShapes', () => {
  it('resolves symbols and nested transforms', () => {
    const svg = wrapSvg(
      '<defs><symbol id="line" viewBox="0 0 10 70"><rect width="10" height="70"/></symbol></defs>' +
        '<g transform="translate(100 0)"><use width="10" height="70" transform="translate(10 20) scale(1 .5)" xlink:href="#line"/></g>'
    )
    const [shape] = collectShapes(parseSvg(svg))
    expect(Math.min(...shape.map((p) => p.x))).toBeCloseTo(110)
    expect(Math.max(...shape.map((p) => p.x))).toBeCloseTo(120)
    expect(Math.max(...shape.map((p) => p.y))).toBeCloseTo(55)
  })

  it('ignores background rectangles', () => {
    expect(collectShapes(parseSvg(wrapSvg('<rect width="1920" height="1080"/>')))).toEqual([])
  })
})

describe('parseTurnLabels', () => {
  it('reads all position variants and skips names', () => {
    const labels = parseTurnLabels(
      wrapSvg(
        '<text transform="translate(10 20)">1</text><text transform="matrix(1 0 0 1 30 40)"><tspan x="0">2</tspan></text>' +
          '<g transform="translate(5 5)"><text x="1" y="2">3a</text></g><text x="1" y="1">Karussell</text>'
      )
    )
    expect(labels).toEqual([
      { num: 1, label: '1', x: 10, y: 20 },
      { num: 2, label: '2', x: 30, y: 40 },
      { num: 3, label: '3a', x: 6, y: 7 }
    ])
  })
})
