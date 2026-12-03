import { useEffect, useRef } from 'react'
import { getLenis } from '../lib/lenis'

/**
 * One tick per section, top to bottom (since 2026-11-24; before, 11 decorative ticks that didn't match anything).
 * `label` is what shows on hover; the nav's own names where the section has a nav link.
 */
const SECTIONS = [
  { selector: '#top', label: 'Top' },
  { selector: 'section[aria-labelledby="blind-title"]', label: 'Hidden risks' },
  { selector: '#checks', label: 'What we check' },
  { selector: '#how', label: 'How it works' },
  { selector: '#who', label: "Who it's for" },
  { selector: '#data', label: 'Data' },
  { selector: '#faq', label: 'FAQ' },
  { selector: 'section[aria-labelledby="cta-title"]', label: 'Get started' },
]
/** A section "starts" when its top reaches this far below the top of the screen (the fixed nav, like anchor links) */
const NAV_OFFSET = 96
/** Hovering or clicking within this many px of a tick counts as that tick */
const TICK_REACH = 14

/** Position in the document, ignoring transforms (the "Four answers" sheet is moved by a scroll animation) */
function docTop(el: HTMLElement) {
  let y = 0
  for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop
  return y
}

/**
 * Replaces the hidden browser scrollbar (desktop). Evenly spaced ticks, one per section; the bar lands exactly on a
 * section's tick when that section reaches the top, and travels between ticks while you scroll through it. The tick
 * it reaches grows a little and turns green. Hover a tick to see the section's name, click it to jump there; drag to
 * scroll. No background of its own (dark marks on cream, pale ticks + lime bar over dark sections, switched by reading
 * what is behind the rail). Written straight to the DOM on scroll (no React re-render). Decorative for screen readers:
 * the nav, keyboard and wheel scrolling are untouched.
 */
export function ScrollRail() {
  const wrap = useRef<HTMLDivElement>(null)
  const rail = useRef<HTMLDivElement>(null)
  const thumb = useRef<HTMLSpanElement>(null)
  const label = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const r = rail.current
    const t = thumb.current
    const w = wrap.current
    const lab = label.current
    if (!r || !t || !w || !lab) return

    let raf = 0
    // Measured on load, resize and whenever the page height changes; nothing is measured per frame
    let ticks: HTMLElement[] = []
    let tickY: number[] = [] // tick centres, px from the rail top
    let starts: number[] = [] // scroll position where each section starts
    let thumbH = 0
    let io: IntersectionObserver | undefined
    const dark = new Set<Element>() // dark sections under the rail's centre right now
    const maxScroll = () => document.documentElement.scrollHeight - window.innerHeight

    const measure = () => {
      ticks = Array.from(r.querySelectorAll<HTMLElement>('[data-tick]'))
      tickY = ticks.map((el) => el.offsetTop + el.offsetHeight / 2)
      thumbH = t.offsetHeight
      // No background of its own: light marks while a dark section is behind the rail's centre. An observer whose
      // root is that one point reports it, instead of a hit test (elementsFromPoint) on every scroll frame.
      const box = w.getBoundingClientRect()
      const cx = Math.round(box.left + box.width / 2)
      const cy = Math.round(box.top + box.height / 2)
      io?.disconnect()
      dark.clear()
      io = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (e.isIntersecting) dark.add(e.target)
            else dark.delete(e.target)
          }
          const tone = dark.size ? 'dark' : 'light'
          if (w.dataset.tone !== tone) w.dataset.tone = tone
        },
        { rootMargin: `${-cy}px ${cx - window.innerWidth}px ${cy - window.innerHeight}px ${-cx}px` },
      )
      document.querySelectorAll('.on-dark').forEach((el) => !w.contains(el) && io!.observe(el))
      const max = maxScroll()
      let prev = 0
      starts = SECTIONS.map(({ selector }, i) => {
        const el = document.querySelector<HTMLElement>(selector)
        const y = i === 0 || !el ? prev : Math.min(Math.max(docTop(el) - NAV_OFFSET, prev), max)
        prev = y
        return y
      })
    }

    /** Scroll position → place on the rail (0 = first tick, 1 = last), section by section */
    const railPos = (y: number) => {
      const n = starts.length - 1
      if (n < 1) return 0
      for (let i = 0; i < n; i++) {
        const a = starts[i]
        const b = starts[i + 1]
        if (y < b || i === n - 1) {
          const f = b > a ? Math.min(Math.max((y - a) / (b - a), 0), 1) : 1
          return (i + f) / n
        }
      }
      return 1
    }
    /** And back: place on the rail → scroll position (for dragging) */
    const scrollFor = (pos: number) => {
      const n = starts.length - 1
      const x = Math.min(Math.max(pos, 0), 1) * n
      const i = Math.min(Math.floor(x), n - 1)
      return starts[i] + (x - i) * (starts[i + 1] - starts[i])
    }
    const posAt = (clientY: number) => {
      const top = r.getBoundingClientRect().top
      const first = tickY[0]
      const last = tickY[tickY.length - 1]
      return (clientY - top - first) / (last - first)
    }
    /** The tick under the pointer, if it's close enough */
    const tickAt = (clientY: number) => {
      const y = clientY - r.getBoundingClientRect().top
      let best = -1
      let dist = Infinity
      tickY.forEach((ty, i) => {
        const d = Math.abs(ty - y)
        if (d < dist) {
          dist = d
          best = i
        }
      })
      return dist <= TICK_REACH ? best : -1
    }

    const update = () => {
      raf = 0
      const pos = railPos(window.scrollY)
      const barY = tickY[0] + pos * (tickY[tickY.length - 1] - tickY[0])
      t.style.transform = `translateY(${(barY - thumbH / 2).toFixed(1)}px)`
      // The tick the bar reaches grows a little (wider and thicker) and turns green (lime on dark sections), then
      // eases back as the bar moves on. --e drives the colour in the tick class below.
      let glow = 0
      ticks.forEach((el, i) => {
        const k = Math.max(0, 1 - Math.abs(tickY[i] - barY) / 26)
        const e = k * k * (3 - 2 * k) // smoothstep, so the swell starts and ends softly
        el.style.transform = `scale(${(1 + e * 0.9).toFixed(3)}, ${(1 + e * 1.6).toFixed(3)})`
        el.style.opacity = (0.85 + e * 0.15).toFixed(3)
        el.style.setProperty('--e', e.toFixed(3))
        glow = Math.max(glow, e)
      })
      // The bar lights up on each tick (colour + glow read --glow in its class)
      t.style.setProperty('--glow', glow.toFixed(3))
    }
    const schedule = () => {
      if (!raf) raf = requestAnimationFrame(update)
    }
    const remeasure = () => {
      measure()
      schedule()
    }

    // Hover: name of the tick under the pointer, in a small label to its left
    const showLabel = (i: number) => {
      if (i < 0) {
        lab.dataset.show = 'false'
        return
      }
      lab.textContent = SECTIONS[i].label
      lab.style.transform = `translateY(${(tickY[i] - lab.offsetHeight / 2).toFixed(1)}px)`
      lab.dataset.show = 'true'
    }

    // Click a tick to jump to its section; click elsewhere or drag to scroll, like a scrollbar
    let dragging = false
    let moved = false
    const go = (y: number, immediate: boolean) => {
      const lenis = getLenis()
      if (lenis) lenis.scrollTo(y, { immediate })
      else window.scrollTo({ top: y, behavior: immediate ? 'instant' : 'smooth' })
    }
    const down = (e: PointerEvent) => {
      dragging = true
      moved = false
      r.setPointerCapture(e.pointerId)
    }
    const move = (e: PointerEvent) => {
      if (dragging) {
        moved = true
        showLabel(-1)
        go(scrollFor(posAt(e.clientY)), true)
      } else showLabel(tickAt(e.clientY))
    }
    const up = (e: PointerEvent) => {
      if (dragging && !moved) {
        const i = tickAt(e.clientY)
        go(i >= 0 ? starts[i] : scrollFor(posAt(e.clientY)), false)
      }
      dragging = false
    }
    const leave = () => {
      if (!dragging) showLabel(-1)
    }

    measure()
    update()
    // Page height changes (images and fonts loading, FAQ answers opening) move the sections: measure again
    const ro = new ResizeObserver(remeasure)
    ro.observe(document.body)
    window.addEventListener('scroll', schedule, { passive: true })
    window.addEventListener('resize', remeasure)
    r.addEventListener('pointerdown', down)
    r.addEventListener('pointermove', move)
    r.addEventListener('pointerup', up)
    r.addEventListener('pointercancel', up)
    r.addEventListener('pointerleave', leave)
    return () => {
      ro.disconnect()
      io?.disconnect()
      window.removeEventListener('scroll', schedule)
      window.removeEventListener('resize', remeasure)
      r.removeEventListener('pointerdown', down)
      r.removeEventListener('pointermove', move)
      r.removeEventListener('pointerup', up)
      r.removeEventListener('pointercancel', up)
      r.removeEventListener('pointerleave', leave)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    // Centred in the 24 px gap between the framed sections (hero photo, "Four answers" sheet, data panel) and the
    // screen edge: rail centre 12 px from the edge (3 + 5 + 4), so the 14 px bar keeps 5 px on each side.
    <div
      ref={wrap}
      aria-hidden="true"
      data-tone="light"
      className="group fixed right-[3px] top-1/2 z-40 hidden -translate-y-1/2 px-[5px] py-3 lg:block"
    >
      <div ref={rail} className="relative h-[340px] w-2 cursor-pointer touch-none select-none">
        {/* A wider, invisible hit area, so the thin rail is easy to hover and click */}
        <span className="absolute -inset-x-2 inset-y-[-8px]" />
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-between">
          {SECTIONS.map(({ label: name }) => (
            <span
              key={name}
              data-tick
              // Darker since 2026-11-24 (forest 75% at 85% opacity = 4.3:1 on cream; was 2:1). --e (0–1, set while the
              // bar passes) mixes in green-mid, or lime on dark sections. No CSS transition: --e changes every frame.
              className="h-px w-2 rounded-full will-change-transform [background-color:color-mix(in_oklab,rgb(13_46_35/0.75),var(--color-green-mid)_calc(var(--e,0)*100%))] group-data-[tone=dark]:[background-color:color-mix(in_oklab,rgb(238_242_234/0.7),var(--color-lime)_calc(var(--e,0)*100%))]"
            />
          ))}
        </div>
        <span
          ref={thumb}
          className="pointer-events-none absolute left-1/2 top-0 h-1 w-3.5 -translate-x-1/2 rounded-full will-change-transform [--hot:var(--color-lime)] [--rest:var(--color-forest)] [background-color:color-mix(in_oklab,var(--rest),var(--hot)_calc(var(--glow,0)*55%))] [box-shadow:0_0_calc(1px+var(--glow,0)*5px)_rgb(197_245_74/calc(var(--glow,0)*0.45))] group-data-[tone=dark]:[--hot:#e4ffa0] group-data-[tone=dark]:[--rest:var(--color-lime)]"
        />
        {/* Section name on hover, to the left of the tick */}
        <span
          ref={label}
          data-show="false"
          className="pointer-events-none absolute right-[calc(100%+12px)] top-0 whitespace-nowrap rounded-md bg-paper px-2.5 py-1 text-[0.8125rem] font-medium text-forest shadow-[0_6px_20px_-8px_rgba(8,32,25,0.35),0_0_0_1px_rgba(13,46,35,0.08)] transition-opacity duration-150 data-[show=false]:opacity-0"
        />
      </div>
    </div>
  )
}
