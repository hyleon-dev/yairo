import type { CSSProperties } from 'react'

// Delay index for the staggered slide-in (--i in broadcast.css). `max` caps the delay.
export function stagger(index: number, max = Infinity): CSSProperties {
  return { '--i': Math.min(index, max) } as CSSProperties
}
