import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { ArrowRight, List, SignIn, X } from '@phosphor-icons/react'
import { getLenis } from '../lib/lenis'
import { prefersReducedMotion } from '../lib/gsap'
import { Logo } from './Logo'
import { Button } from './Button'

const LINKS = [
  { href: '#checks', label: 'What we check' },
  { href: '#how', label: 'How it works' },
  { href: '#who', label: "Who it's for" },
  { href: '#data', label: 'Data' },
  { href: '#faq', label: 'FAQ' },
]

/**
 * Menu link on a phone: glide to the section (Lenis; a jump for reduced motion), then mark where you landed: the
 * section's title gets a lime underline that glows in and fades ("Arrival mark" in styles.css).
 */
function arrive(href: string) {
  const target = document.querySelector<HTMLElement>(href)
  if (!target) return
  history.replaceState(null, '', href)
  const mark = () => {
    const title = target.querySelector('h2')
    if (!title) return
    title.classList.remove('nav-arrived')
    void title.offsetWidth // restart the animation if it's the same title again
    title.classList.add('nav-arrived')
    window.setTimeout(() => title.classList.remove('nav-arrived'), 2400)
  }
  const lenis = getLenis()
  // Both stop 96 px below the top: the page's scroll-padding-top (styles.css), which Lenis respects too
  if (lenis) lenis.scrollTo(target, { duration: 1.1, onComplete: mark })
  else {
    target.scrollIntoView()
    mark()
  }
}

/** How long the menu's closing (the opening in reverse, styles.css) takes */
const CLOSE_MS = 680

export function Nav() {
  const [overPhoto, setOverPhoto] = useState(true)
  const [atTop, setAtTop] = useState(true)
  const [open, setOpen] = useState(false)
  const [closing, setClosing] = useState(false)
  // What to do once the menu has closed (a tapped link's glide); run by the popstate handler below
  const afterClose = useRef<(() => void) | undefined>(undefined)

  // The sheet folds back up into the bar before it goes (then, if a link was tapped, the page glides to it)
  const close = (then?: () => void) => {
    const done = () => {
      setOpen(false)
      setClosing(false)
      // Two frames: the sheet is gone and the page is unlocked before it starts to move
      if (then) requestAnimationFrame(() => requestAnimationFrame(then))
    }
    if (prefersReducedMotion()) return done()
    setClosing(true)
    window.setTimeout(done, CLOSE_MS)
  }

  // The open menu is a history entry, so the phone's back gesture closes it. X, Esc and links close it the same way:
  // they step back, and popstate runs the closing.
  const openMenu = () => {
    history.pushState({ menu: true }, '')
    setOpen(true)
  }
  const requestClose = (then?: () => void) => {
    afterClose.current = then
    if (history.state?.menu) history.back()
    else close(then)
  }
  useEffect(() => {
    if (!open) return
    const onPop = () => {
      const then = afterClose.current
      afterClose.current = undefined
      close(then)
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [open])

  // Flat on the photo at the very top; detaches into a floating bar once the page scrolls
  useEffect(() => {
    const onScroll = () => setAtTop(window.scrollY < 80)
    onScroll()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  // Reading progress on the detached bar: written straight to the line's style, so scrolling never re-renders the nav
  const progress = useRef<HTMLSpanElement>(null)
  useEffect(() => {
    let frame = 0
    const update = () => {
      frame = 0
      const max = document.documentElement.scrollHeight - window.innerHeight
      progress.current?.style.setProperty('scale', `${max > 0 ? Math.min(1, window.scrollY / max) : 0} 1`)
    }
    const onScroll = () => (frame ||= requestAnimationFrame(update))
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      window.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [])

  useEffect(() => {
    const hero = document.getElementById('hero-frame')
    if (!hero) return
    const io = new IntersectionObserver(([entry]) => setOverPhoto(entry.isIntersecting), {
      rootMargin: '-72px 0px 0px 0px',
      threshold: 0,
    })
    io.observe(hero)
    return () => io.disconnect()
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && requestClose()
    document.addEventListener('keydown', onKey)
    // The menu sheet covers the screen: the page behind it doesn't scroll
    const html = document.documentElement
    html.style.overflow = 'hidden'
    getLenis()?.stop()
    return () => {
      document.removeEventListener('keydown', onKey)
      html.style.overflow = ''
      getLenis()?.start()
    }
  }, [open])

  const dark = overPhoto && !open
  const flat = atTop && !open

  return (
    <header className="fixed inset-x-0 top-0 z-50 px-4 pt-4 sm:px-6 lg:pt-6">
      <nav
        aria-label="Main"
        className={`relative z-10 mx-auto flex h-14 items-center justify-between gap-4 border pl-4 pr-2 transition-[max-width,height,padding,background-color,border-color,border-radius,box-shadow,color] ease-(--ease-out-expo) motion-reduce:transition-none sm:h-16 sm:pl-5 ${
          flat ? 'duration-700' : 'duration-300'
        } ${
          dark
            ? 'on-dark border-white/20 bg-forest-deep/60 text-on-dark sm:bg-forest-deep/25 sm:backdrop-blur-xl sm:backdrop-saturate-150'
            : 'border-forest/10 bg-paper text-forest shadow-[0_8px_30px_-12px_rgba(8,32,25,0.25)] sm:bg-paper/90 sm:backdrop-blur-xl'
        } ${
          flat
            ? 'max-w-[1240px] rounded-[14px] lg:h-[88px] lg:max-w-full lg:rounded-none lg:border-transparent lg:bg-transparent lg:px-12 lg:shadow-none lg:backdrop-blur-none lg:backdrop-saturate-100'
            : 'max-w-[1240px] rounded-[14px]'
        }`}
      >
        <div className="flex items-center">
          <a href="#top" className="flex min-h-11 shrink-0 items-center rounded-lg" aria-label="LandHorizon home">
            {/* gap-6 = 24px, the same as wordmark -> divider and divider -> first link */}
            {/* Phones: mark on the left, the wordmark in the middle of the bar, the menu button on the right */}
            <Logo
              className="text-[1.15rem]"
              gap="gap-6"
              wordClassName="max-sm:absolute max-sm:left-1/2 max-sm:-translate-x-1/2"
            />
          </a>
          {/* Divider: 24px to the logo text, 24px to the first link text (12px margin + 12px link padding) */}
          <span aria-hidden="true" className="ml-6 mr-3 hidden h-[22px] w-px bg-current opacity-25 lg:block" />
          <ul className="hidden items-center gap-3 lg:flex">
            {LINKS.map((l) => (
              <li key={l.href}>
                <a
                  href={l.href}
                  className={`nav-link rounded-lg px-3 py-2 text-[1.0625rem] font-medium ${
                    dark ? 'text-on-dark/80 hover:text-white' : 'text-ink-soft hover:text-forest'
                  }`}
                >
                  {l.label}
                </a>
              </li>
            ))}
          </ul>
        </div>

        <div className="ml-auto flex items-center gap-1.5 sm:gap-2">
          <a
            href="/login"
            className={`hidden h-11 items-center gap-2 rounded-full px-4 text-[1.0625rem] font-medium transition-colors duration-200 sm:inline-flex ${
              dark ? 'text-on-dark hover:bg-white/10' : 'text-forest hover:bg-forest/[0.06]'
            }`}
          >
            <SignIn weight="bold" className="size-4" aria-hidden="true" />
            Log in
          </a>
          <span className="hidden sm:block">
            <Button href="/report" variant={dark ? 'lime' : 'forest'}>
              Get report
            </Button>
          </span>
          <button
            type="button"
            className={`grid size-11 cursor-pointer place-items-center rounded-lg lg:hidden ${
              dark ? 'text-on-dark hover:bg-white/10' : 'text-forest hover:bg-forest/[0.06]'
            }`}
            aria-expanded={open}
            aria-controls="mobile-menu"
            aria-label={open ? 'Close menu' : 'Open menu'}
            onClick={() => (open ? requestClose() : openMenu())}
          >
            {open ? <X weight="bold" className="size-5" /> : <List weight="bold" className="size-5" />}
          </button>
        </div>

        {/* Dotted survey line under the flat nav, aligned with the hero content edges */}
        <span
          aria-hidden="true"
          className={`dots-x pointer-events-none absolute inset-x-12 bottom-0 hidden text-white/30 transition-opacity motion-reduce:transition-none lg:block ${
            flat ? 'opacity-100 duration-700' : 'opacity-0 duration-300'
          }`}
        />

        {/* Reading progress along the bottom edge of the detached bar (inside its 14 px corners). Phones and tablets only:
            on desktop the scroll rail on the right already shows where you are. */}
        <span
          aria-hidden="true"
          className={`pointer-events-none absolute inset-x-[14px] bottom-0 h-0.5 overflow-hidden rounded-full transition-opacity lg:hidden motion-reduce:transition-none ${
            flat || open ? 'opacity-0 duration-200' : 'opacity-100 delay-150 duration-500'
          } ${dark ? 'bg-white/15' : 'bg-forest/10'}`}
        >
          <span ref={progress} className={`block h-full origin-left rounded-full ${dark ? 'bg-lime' : 'bg-forest'}`} style={{ scale: '0 1' }} />
        </span>
      </nav>

      {/* Phones and tablets: a full-screen sheet under the bar. Big numbered links like a survey index, the two
          actions at the bottom where the thumb is. Opens with a short reveal ("Menu sheet" in styles.css). */}
      <div
        id="mobile-menu"
        hidden={!open}
        className={`menu-sheet ${closing ? 'is-closing' : ''} fixed inset-0 flex flex-col overflow-y-auto bg-paper px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-24 text-forest sm:px-6 lg:hidden`}
      >
        <ul>
          {LINKS.map((l, i) => (
            <li key={l.href} style={{ '--i': i } as CSSProperties} className="border-b border-dotted border-forest/30">
              <a
                href={l.href}
                onClick={(e) => {
                  e.preventDefault()
                  requestClose(() => arrive(l.href))
                }}
                className="flex items-center gap-4 py-4 active:opacity-70">
                <span className="tabular w-6 text-[0.8125rem] font-medium text-ink-mute">{String(i + 1).padStart(2, '0')}</span>
                <span className="font-display text-[2rem] leading-tight">{l.label}</span>
                <ArrowRight weight="bold" className="ml-auto size-5 text-green-mid" aria-hidden="true" />
              </a>
            </li>
          ))}
        </ul>
        <div className="menu-actions mt-auto grid gap-2 pt-10" style={{ '--i': LINKS.length } as CSSProperties}>
          <Button href="/report" size="lg" className="w-full justify-between">
            Get report
          </Button>
          <a
            href="/login"
            className="flex h-14 items-center justify-center gap-2 rounded-lg border border-forest/20 text-[1.0625rem] font-medium active:bg-forest/[0.05]"
          >
            <SignIn weight="bold" className="size-4" aria-hidden="true" />
            Log in
          </a>
        </div>
      </div>
    </header>
  )
}
