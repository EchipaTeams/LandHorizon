import { useEffect, useLayoutEffect, useRef, type PointerEvent, type ReactNode } from 'react'
import { gsap, prefersReducedMotion } from '../lib/gsap'

/** Phone only: the report column as a paper sheet over the full-screen map. Two heights: down (it shows its top, down to
 *  the element marked data-peek-end, so the map stays big) and up (just under the top bar). Drag it by its top (anything
 *  marked data-grab; anywhere while it is down) or tap the handle. GSAP moves it, so a drag can catch it mid-way.
 *  onPeek reports the height it shows when down: the map keeps the plot, the tools and the flood player above it. */
export function Sheet({ open, onOpen, onPeek, children }: { open: boolean; onOpen: (open: boolean) => void; onPeek: (px: number) => void; children: ReactNode }) {
  const el = useRef<HTMLElement>(null)
  const peek = useRef(0)
  const opened = useRef(open)
  opened.current = open
  const drag = useRef<{ id: number; y0: number; from: number; t: number; last: number; v: number; on: boolean } | null>(null)
  const dragged = useRef(false)
  const downY = () => el.current!.offsetHeight - peek.current
  const settle = (up: boolean) =>
    gsap.to(el.current, { y: up ? 0 : downY(), duration: prefersReducedMotion() ? 0 : 0.6, ease: 'expo.out', overwrite: true })

  // The content decides the peek: measure on any change inside, and on resize; move only when it changed
  useLayoutEffect(() => {
    const s = el.current!
    const measure = () => {
      const end = s.querySelector('[data-peek-end]')
      const px = Math.round(end ? end.getBoundingClientRect().bottom - s.getBoundingClientRect().top + 28 : 180)
      if (px === peek.current) return
      const first = peek.current === 0
      peek.current = px
      onPeek(px)
      if (opened.current) return
      if (first) gsap.set(s, { y: downY() })
      else settle(false)
    }
    measure()
    const mo = new MutationObserver(measure)
    mo.observe(s, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['data-peek-end', 'class'] })
    addEventListener('resize', measure)
    return () => (mo.disconnect(), removeEventListener('resize', measure))
    // Set up once; it reads the latest state from refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const first = useRef(true)
  useEffect(() => {
    if (first.current) return void (first.current = false)
    settle(open)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  function down(e: PointerEvent) {
    if (e.button !== 0 || (open && !(e.target as Element).closest('[data-grab]'))) return
    drag.current = { id: e.pointerId, y0: e.clientY, from: gsap.getProperty(el.current, 'y') as number, t: e.timeStamp, last: e.clientY, v: 0, on: false }
  }
  function move(e: PointerEvent) {
    const d = drag.current
    if (!d || d.id !== e.pointerId) return
    const dy = e.clientY - d.y0
    if (!d.on) {
      if (Math.abs(dy) < 8) return // a tap, or the start of a sideways swipe between answers
      d.on = true
      el.current!.setPointerCapture(e.pointerId)
      gsap.killTweensOf(el.current)
    }
    if (e.timeStamp > d.t) d.v = (e.clientY - d.last) / (e.timeStamp - d.t)
    d.t = e.timeStamp
    d.last = e.clientY
    gsap.set(el.current, { y: gsap.utils.clamp(0, downY(), d.from + dy) })
  }
  function up(cancelled: boolean) {
    const d = drag.current
    drag.current = null
    if (!d?.on) return
    dragged.current = true
    setTimeout(() => (dragged.current = false))
    // A flick decides by its direction; a slow drag by where it was let go
    const y = gsap.getProperty(el.current, 'y') as number
    const to = cancelled ? open : Math.abs(d.v) > 0.4 ? d.v < 0 : y < downY() / 2
    if (to === open) settle(open)
    else onOpen(to)
  }

  return (
    <aside
      ref={el}
      aria-label="Report"
      data-open={open}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={() => up(false)}
      onPointerCancel={() => up(true)}
      // A drag must not end as a tap on whatever it started on
      onClickCapture={(e) => dragged.current && (e.stopPropagation(), e.preventDefault())}
      // Tabbing into the hidden part brings the sheet up
      onFocus={(e) => !open && e.target.getBoundingClientRect().bottom > innerHeight && onOpen(true)}
      className={`lh-sheet group/sheet absolute inset-x-0 bottom-0 z-20 flex h-[calc(100dvh-76px)] flex-col rounded-t-[22px] bg-paper text-forest shadow-[0_-1px_0_rgba(13,46,35,0.08),0_-18px_40px_-20px_rgba(8,32,25,0.55)] ${open ? '' : 'touch-pan-x'}`}
    >
      <button
        type="button"
        data-grab
        onClick={() => onOpen(!open)}
        aria-expanded={open}
        aria-label={open ? 'Show the map' : 'Show the whole report'}
        className="relative z-[1] -mb-4 grid h-11 w-full shrink-0 cursor-grab touch-none place-items-start justify-center rounded-t-[22px] pt-3"
      >
        <span aria-hidden="true" className={`h-1 w-10 rounded-full transition-colors duration-200 ${open ? 'bg-forest/30' : 'bg-forest/20'}`} />
      </button>
      {children}
      {/* Down, the sheet ends at the screen's edge: whatever follows the peek fades out in its margin instead of being cut */}
      <span
        aria-hidden="true"
        style={{ top: 'calc(var(--peek, 180px) - 28px)' }}
        className={`pointer-events-none absolute inset-x-0 z-[1] h-7 bg-linear-to-b from-paper/0 to-paper transition-opacity duration-300 ${open ? 'opacity-0' : 'opacity-100'}`}
      />
    </aside>
  )
}
