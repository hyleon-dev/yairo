// Same width as the video feed border of the TV director, for a 1080p source.
const BORDER_PX = 4
const REFERENCE_HEIGHT = 1080
const DIRECTIONS = 32

function createLayer(width: number, height: number): CanvasRenderingContext2D {
  const layer = document.createElement('canvas')
  layer.width = width
  layer.height = height
  return layer.getContext('2d')!
}

// Draws the border along the inner edge of the visible image parts, so it needs no room around them.
export function drawImageBorder(canvas: HTMLCanvasElement, image: HTMLImageElement, color: string): void {
  const width = Math.round(canvas.clientWidth * window.devicePixelRatio)
  const height = Math.round(canvas.clientHeight * window.devicePixelRatio)
  if (width === 0 || height === 0) return
  canvas.width = width
  canvas.height = height

  // Same placement as "object-fit: contain".
  const scale = Math.min(width / image.naturalWidth, height / image.naturalHeight)
  const drawnWidth = image.naturalWidth * scale
  const drawnHeight = image.naturalHeight * scale
  const shape = createLayer(width, height)
  shape.drawImage(image, (width - drawnWidth) / 2, (height - drawnHeight) / 2, drawnWidth, drawnHeight)

  // Only what stays covered when the shape moves in every direction is further inside than the border.
  const inside = createLayer(width, height)
  inside.drawImage(shape.canvas, 0, 0)
  inside.globalCompositeOperation = 'destination-in'
  const border = BORDER_PX * (height / REFERENCE_HEIGHT)
  for (let i = 0; i < DIRECTIONS; i++) {
    const angle = (i / DIRECTIONS) * 2 * Math.PI
    inside.drawImage(shape.canvas, Math.cos(angle) * border, Math.sin(angle) * border)
  }

  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = color
  ctx.fillRect(0, 0, width, height)
  ctx.globalCompositeOperation = 'destination-in'
  ctx.drawImage(shape.canvas, 0, 0)
  ctx.globalCompositeOperation = 'destination-out'
  ctx.drawImage(inside.canvas, 0, 0)
}
