import gsap from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import { SplitText } from 'gsap/SplitText'
import { useGSAP } from '@gsap/react'

gsap.registerPlugin(useGSAP, ScrollTrigger, SplitText)
// Headings change height when the web fonts arrive: measure the scroll triggers again then. Not fonts.ready alone:
// it resolved at 1 ms, before the Fontshare fonts started loading, so the page shrank ~680 px after the last refresh
document.fonts.ready.then(() => ScrollTrigger.refresh())
document.fonts.addEventListener('loadingdone', () => ScrollTrigger.refresh())

export const prefersReducedMotion = () =>
  typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches

export { gsap, ScrollTrigger, SplitText, useGSAP }
