/// <reference types="vite/client" />
import { DEFAULT_ACCENT_COLOR } from '../../../shared/types'
import { drawImageBorder } from './imageBorder'
import './cover.css'

// Empty if the file is missing at build time. The cover is plain black then.
const images = import.meta.glob<string>('../../../../resources/setup-cover.{webp,png,jpg,jpeg}', {
  eager: true,
  query: '?url',
  import: 'default'
})

export const DEFAULT_COVER_IMAGE: string | null = Object.values(images)[0] ?? null

// Image and border of the cover, for the OBS page and the preview in the Control Center.
export class SetupCover {
  private readonly canvas = document.createElement('canvas')
  private readonly observer = new ResizeObserver(() => this.drawBorder())
  private image: HTMLImageElement | null = null
  private pending: HTMLImageElement | null = null
  private accentColor = DEFAULT_ACCENT_COLOR

  constructor(private readonly container: HTMLElement) {
    container.classList.add('setup-cover')
    this.observer.observe(container)
  }

  // Keeps the old image until the new one is loaded. null = black.
  setImage(url: string | null): void {
    this.pending = null
    if (url === null) {
      this.show(null)
      return
    }
    const image = document.createElement('img')
    this.pending = image
    image.alt = ''
    image.addEventListener('load', () => {
      if (this.pending === image) this.show(image)
    })
    image.addEventListener('error', () => {
      if (this.pending === image) this.show(null)
    })
    image.src = url
  }

  setAccentColor(color: string): void {
    if (color === this.accentColor) return
    this.accentColor = color
    this.drawBorder()
  }

  destroy(): void {
    this.pending = null
    this.observer.disconnect()
    this.container.replaceChildren()
  }

  private show(image: HTMLImageElement | null): void {
    this.pending = null
    this.image = image
    // Black only as a fallback, transparent parts of the image stay transparent.
    this.container.classList.toggle('has-image', image !== null)
    this.container.replaceChildren(...(image ? [image, this.canvas] : []))
    this.drawBorder()
  }

  private drawBorder(): void {
    if (this.image) drawImageBorder(this.canvas, this.image, this.accentColor)
  }
}
