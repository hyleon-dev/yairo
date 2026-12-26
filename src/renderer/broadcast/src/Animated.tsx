import { useEffect, useState, type AnimationEvent, type ReactNode } from 'react'

type Phase = 'enter' | 'shown' | 'exit' | 'hidden'

interface AnimatedProps {
  show: boolean
  // Stays in the page while hidden, invisible and without taking space.
  keepMounted?: boolean
  className?: string
  children: ReactNode
}

// Shared show/hide wrapper for all broadcast graphics (see broadcast.css, .anim-*).
// Stays mounted until the exit animation is done, so nothing disappears abruptly.
export function Animated({ show, keepMounted, className, children }: AnimatedProps) {
  const [phase, setPhase] = useState<Phase>(show ? 'enter' : 'hidden')

  useEffect(() => {
    if (show) setPhase((current) => (current === 'shown' || current === 'enter' ? current : 'enter'))
    else setPhase((current) => (current === 'hidden' ? current : 'exit'))
  }, [show])

  if (phase === 'hidden' && !keepMounted) return null

  const handleAnimationEnd = (event: AnimationEvent<HTMLDivElement>) => {
    // Animations of child elements bubble up here too.
    if (event.target !== event.currentTarget) return
    setPhase((current) => (current === 'enter' ? 'shown' : current === 'exit' ? 'hidden' : current))
  }

  return (
    <div className={`anim anim-${phase} ${className ?? ''}`} onAnimationEnd={handleAnimationEnd}>
      {children}
    </div>
  )
}
