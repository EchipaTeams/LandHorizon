import Lenis from 'lenis'
import 'lenis/dist/lenis.css'
import { gsap, ScrollTrigger, prefersReducedMotion } from './gsap'

/**
 * Smooth scroll (the Chloris feel). Driven by GSAP's ticker so ScrollTrigger animations stay in sync.
 * Not started for reduced-motion users; touch keeps native scrolling.
 */
let current: Lenis | null = null

/** The running Lenis instance (null for reduced motion), for code that scrolls the page itself, e.g. the scroll rail. */
export const getLenis = () => current

export function startSmoothScroll() {
  if (prefersReducedMotion()) return () => {}
  const lenis = new Lenis({
    autoRaf: false,
    lerp: 0.1,
    // In-page links (#checks, #faq…) glide too, and stop below the fixed nav
    anchors: { offset: -96 },
  })
  lenis.on('scroll', ScrollTrigger.update)
  const tick = (time: number) => lenis.raf(time * 1000)
  gsap.ticker.add(tick)
  gsap.ticker.lagSmoothing(0)
  current = lenis
  return () => {
    gsap.ticker.remove(tick)
    lenis.destroy()
    if (current === lenis) current = null
  }
}
