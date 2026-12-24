import { createHash } from 'node:crypto'
import { XMLParser } from 'fast-xml-parser'
import {
  applyMatrix,
  densify,
  IDENTITY,
  multiply,
  parsePoints,
  parseTransform,
  samplePath,
  splitSubpaths,
  viewBoxMatrix,
  type Matrix
} from './geometry'
import type { Point, TurnLabel } from './types'

export interface XmlNode {
  // '#text' for text nodes.
  tag: string
  attrs: Record<string, string>
  children: XmlNode[]
  text: string
}

const parser = new XMLParser({
  preserveOrder: true,
  ignoreAttributes: false,
  attributeNamePrefix: '',
  parseTagValue: false,
  parseAttributeValue: false,
  trimValues: false
})

type RawNode = Record<string, unknown>

function toNode(raw: RawNode): XmlNode {
  const tag = Object.keys(raw).find((key) => key !== ':@') ?? '#text'
  const attrs = (raw[':@'] ?? {}) as Record<string, string>
  if (tag === '#text') return { tag, attrs: {}, children: [], text: String(raw[tag]) }
  return { tag, attrs, children: (raw[tag] as RawNode[]).map(toNode), text: '' }
}

export function parseSvg(svg: string): XmlNode {
  const start = svg.search(/<svg[\s>]/)
  if (start < 0) throw new Error('no <svg> element')
  const root = (parser.parse(svg.slice(start)) as RawNode[]).map(toNode).find((node) => node.tag === 'svg')
  if (!root) throw new Error('no <svg> element')
  return root
}

function textContent(node: XmlNode): string {
  return node.tag === '#text' ? node.text : node.children.map(textContent).join('')
}

// --- Active path ---

const PATH_DATA = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,+\-\s]+$/

// All loops of the first path: the outer edge of the track and the areas it encloses.
export function extractOutline(svg: string): string | null {
  const tag = /<path\b[^>]*>/.exec(svg)?.[0]
  return (tag && /\sd\s*=\s*(["'])([\s\S]*?)\1/.exec(tag)?.[2]) || null
}

// Reads the raw text on purpose. An XML parser can change the whitespace,
// and the result must stay identical to the paths already shipped.
export function extractActivePath(svg: string): string | null {
  const d = extractOutline(svg)
  if (!d) return null
  const path = d.split(/[zZ]/)[0].replace(/\r?\n/g, ' ').replace(/\t/g, '') + 'Z'
  return path.length > 20 && PATH_DATA.test(path) ? path : null
}

// A few maps draw both edges of the track as two loops. One loop is enough for a lap.
export function firstLoop(path: string): string {
  const second = path.slice(1).search(/m/i)
  return second < 0 ? path : `${path.slice(0, second + 1).trim()}Z`
}

export function activePathWarnings(svg: string): string[] {
  const warnings: string[] = []
  const count = (svg.match(/<path\b/g) ?? []).length
  if (count > 1) warnings.push(`active.svg has ${count} paths, only the first is used`)
  if (/\stransform\s*=/.test(svg)) warnings.push('active.svg uses a transform, which is ignored')
  return warnings
}

export function pathHash(path: string): string {
  return createHash('sha1').update(path.replace(/\s+/g, ' ').trim()).digest('hex').slice(0, 12)
}

// --- Start/finish markup ---

export const MARKER_COLOR = 'oklch(80.1701% 0.156063 81.056275)'
const CDN_MARKER_COLOR = /#d82520\b/gi

const ELEMENTS = new Set([
  'g', 'path', 'rect', 'polygon', 'polyline', 'line', 'circle', 'ellipse', 'defs', 'style', 'symbol', 'use'
])
const SILENTLY_REMOVED = new Set(['title', 'desc', 'metadata'])
const STYLE_PROPERTIES = new Set([
  'fill', 'fill-rule', 'stroke', 'stroke-width', 'stroke-linecap', 'stroke-linejoin', 'stroke-miterlimit', 'opacity'
])
const ATTRIBUTES = new Set([
  ...STYLE_PROPERTIES, 'id', 'class', 'd', 'x', 'y', 'width', 'height', 'rx', 'ry', 'cx', 'cy', 'r', 'points',
  'x1', 'y1', 'x2', 'y2', 'transform', 'viewBox', 'preserveAspectRatio', 'clip-rule'
])
const HREF_ATTRIBUTES = new Set(['href', 'xlink:href'])

export interface SanitizedMarkup {
  markup: string
  warnings: string[]
}

function parseDeclarations(css: string): [string, string][] {
  return css
    .split(';')
    .map((declaration) => {
      const colon = declaration.indexOf(':')
      return [declaration.slice(0, colon).trim().toLowerCase(), declaration.slice(colon + 1).trim()] as [string, string]
    })
    .filter(([property, value]) => STYLE_PROPERTIES.has(property) && isSafeValue(value))
}

const isSafeValue = (value: string): boolean => value !== '' && !/url\s*\(|[<>\\@]/i.test(value)
const escapeAttribute = (value: string): string =>
  value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

// The markup goes into the overlay as raw HTML, so only known elements and attributes pass.
// The prefix keeps ids and classes apart when several tracks share one page.
export function sanitizeStartFinishMarkup(svg: string, prefix = ''): SanitizedMarkup {
  const warnings = new Set<string>()

  const cleanValue = (property: string, value: string): string => {
    const cleaned = value.replace(CDN_MARKER_COLOR, MARKER_COLOR)
    if ((property === 'fill' || property === 'stroke') && cleaned !== 'none' && cleaned !== MARKER_COLOR) {
      warnings.add(`start-finish.svg has an unexpected color: ${cleaned}`)
    }
    return cleaned
  }

  const cleanStyle = (css: string): string =>
    [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/([^{};]+)\{([^{}]*)\}/g)]
      .map(([, selectorText, body]) => {
        const selectors = selectorText.split(',').map((selector) => selector.trim())
        const declarations = parseDeclarations(body)
        if (!selectors.every((s) => /^\.[\w-]+$/.test(s)) || declarations.length === 0) return ''
        const rules = declarations.map(([property, value]) => `${property}:${cleanValue(property, value)}`).join(';')
        return `${selectors.map((s) => `.${prefix}${s.slice(1)}`).join(',')}{${rules}}`
      })
      .join('')

  const cleanAttributes = (attrs: Record<string, string>): string => {
    const result: Record<string, string> = {}
    for (const [name, value] of Object.entries(attrs)) {
      if (HREF_ATTRIBUTES.has(name)) {
        if (/^#[\w-]+$/.test(value)) result[name] = `#${prefix}${value.slice(1)}`
      } else if (name === 'id') {
        result.id = prefix + value
      } else if (name === 'class') {
        result.class = value.trim().split(/\s+/).map((c) => prefix + c).join(' ')
      } else if (ATTRIBUTES.has(name) && isSafeValue(value)) {
        result[name] = cleanValue(name, value)
      }
    }
    // Inline styles win over attributes, so they are applied last.
    for (const [property, value] of parseDeclarations(attrs.style ?? '')) result[property] = cleanValue(property, value)
    return Object.entries(result).map(([name, value]) => ` ${name}="${escapeAttribute(value)}"`).join('')
  }

  const serialize = (node: XmlNode): string => {
    if (node.tag === '#text') return ''
    if (!ELEMENTS.has(node.tag)) {
      if (!SILENTLY_REMOVED.has(node.tag)) warnings.add(`start-finish.svg: removed <${node.tag}>`)
      return ''
    }
    if (node.tag === 'style') {
      const css = cleanStyle(textContent(node))
      return css ? `<style>${css}</style>` : ''
    }
    const children = node.children.map(serialize).join('')
    const open = `<${node.tag}${cleanAttributes(node.attrs)}`
    return children ? `${open}>${children}</${node.tag}>` : `${open}/>`
  }

  return { markup: parseSvg(svg).children.map(serialize).join(''), warnings: [...warnings] }
}

export const wrapSvg = (markup: string): string => `<svg viewBox="0 0 1920 1080">${markup}</svg>`

// --- Start/finish shapes ---

const MAX_SHAPE_SIZE = 500
const VIEW_WIDTH = 1920
const VIEW_HEIGHT = 1080

function ellipsePoints(cx: number, cy: number, rx: number, ry: number): Point[] {
  return Array.from({ length: 64 }, (_, i) => {
    const angle = (i / 64) * Math.PI * 2
    return { x: cx + rx * Math.cos(angle), y: cy + ry * Math.sin(angle) }
  })
}

function basicShapes(node: XmlNode): Point[][] {
  const num = (name: string): number => parseFloat(node.attrs[name] ?? '0') || 0
  switch (node.tag) {
    case 'path':
      return node.attrs.d ? splitSubpaths(samplePath(node.attrs.d)) : []
    case 'rect': {
      const [x, y, w, h] = [num('x'), num('y'), num('width'), num('height')]
      return [densify([{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], true)]
    }
    case 'polygon':
      return [densify(parsePoints(node.attrs.points ?? ''), true)]
    case 'polyline':
      return [densify(parsePoints(node.attrs.points ?? ''), false)]
    case 'line':
      return [densify([{ x: num('x1'), y: num('y1') }, { x: num('x2'), y: num('y2') }], false)]
    case 'circle':
      return [ellipsePoints(num('cx'), num('cy'), num('r'), num('r'))]
    case 'ellipse':
      return [ellipsePoints(num('cx'), num('cy'), num('rx'), num('ry'))]
    default:
      return []
  }
}

function boxSize(points: Point[]): number {
  const xs = points.map((p) => p.x)
  const ys = points.map((p) => p.y)
  return Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys))
}

const MAX_USE_DEPTH = 5

// Outlines of all drawn shapes in the 1920x1080 space, one entry per subpath.
export function collectShapes(root: XmlNode): Point[][] {
  const byId = new Map<string, XmlNode>()
  const index = (node: XmlNode): void => {
    if (node.attrs.id) byId.set(node.attrs.id, node)
    node.children.forEach(index)
  }
  index(root)

  const shapes: Point[][] = []
  const visit = (node: XmlNode, parent: Matrix, depth: number): void => {
    if (node.tag === 'defs' || node.tag === 'symbol') return
    const matrix = multiply(parent, parseTransform(node.attrs.transform))
    if (node.tag === 'use') {
      const target = byId.get((node.attrs.href ?? node.attrs['xlink:href'] ?? '').replace(/^#/, ''))
      if (!target || depth >= MAX_USE_DEPTH) return
      const size = (name: 'width' | 'height', full: number): number => {
        const value = node.attrs[name]
        if (!value) return full
        return value.endsWith('%') ? (parseFloat(value) / 100) * full : parseFloat(value)
      }
      const box = {
        x: parseFloat(node.attrs.x ?? '0'),
        y: parseFloat(node.attrs.y ?? '0'),
        width: size('width', VIEW_WIDTH),
        height: size('height', VIEW_HEIGHT)
      }
      if (target.tag === 'symbol') {
        const inner = multiply(matrix, viewBoxMatrix(target.attrs.viewBox, box, target.attrs.preserveAspectRatio))
        target.children.forEach((child) => visit(child, inner, depth + 1))
      } else {
        visit(target, multiply(matrix, [1, 0, 0, 1, box.x, box.y]), depth + 1)
      }
      return
    }
    for (const points of basicShapes(node)) {
      if (points.length > 1) shapes.push(points.map((p) => applyMatrix(matrix, p)))
    }
    node.children.forEach((child) => visit(child, matrix, depth))
  }
  root.children.forEach((child) => visit(child, IDENTITY, 0))
  // Background rectangles are much larger than any marker.
  return shapes.filter((points) => boxSize(points) <= MAX_SHAPE_SIZE)
}

// --- Turn numbers ---

export function parseTurnLabels(svg: string): TurnLabel[] {
  const labels: TurnLabel[] = []
  const visit = (node: XmlNode, parent: Matrix): void => {
    const matrix = multiply(parent, parseTransform(node.attrs.transform))
    if (node.tag !== 'text') {
      node.children.forEach((child) => visit(child, matrix))
      return
    }
    const label = textContent(node).trim()
    const num = parseInt(label, 10)
    if (Number.isNaN(num)) return
    const position = { x: parseFloat(node.attrs.x ?? '0') || 0, y: parseFloat(node.attrs.y ?? '0') || 0 }
    labels.push({ num, label, ...applyMatrix(matrix, position) })
  }
  visit(parseSvg(svg), IDENTITY)
  return labels
}
