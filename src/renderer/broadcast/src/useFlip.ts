import { useLayoutEffect, useRef, type RefObject } from 'react'

const FLIP_DURATION_MS = 400
const FLIP_EASING = 'cubic-bezier(0.2, 0.8, 0.2, 1)'

// FLIP technique: children with data-flip-key slide from their old to their new place.
// Uses offsetTop, so a running slide does not count as a move.
export function useFlip(container: RefObject<HTMLElement>): void {
  const lastTops = useRef(new Map<string, number>())

  useLayoutEffect(() => {
    const root = container.current
    if (!root) return
    const tops = new Map<string, number>()
    for (const el of root.querySelectorAll<HTMLElement>('[data-flip-key]')) {
      const key = el.dataset.flipKey!
      const top = el.offsetTop
      tops.set(key, top)
      const last = lastTops.current.get(key)
      if (last === undefined || last === top) continue
      el.animate([{ transform: `translateY(${last - top}px)` }, { transform: 'none' }], {
        duration: FLIP_DURATION_MS,
        easing: FLIP_EASING,
        composite: 'add'
      })
    }
    lastTops.current = tops
  })
}
