import { useLayoutEffect, useRef, useState } from 'react'
import { SignIn } from '@phosphor-icons/react'
import { gsap, useGSAP } from '../lib/gsap'
import { Button } from './Button'
import { Logo, LogoMark } from './Logo'

/* A field on sunset-fields.webp (1600 × 1200 image pixels), outlined like a plot on the plot page */
const CTA_PLOT = [
  [920, 765],
  [1035, 705],
  [1145, 680],
  [1540, 752],
  [1515, 858],
]
const CTA_POINTS = CTA_PLOT.map((p) => p.join(',')).join(' ')

export function CtaBand() {
  const root = useRef<HTMLElement>(null)
  // Photo pixels per screen pixel (the slice scale), so the corner handles stay 12 px on every screen: in photo
  // pixels they were 7 px on phones (Sara, 2026-11-29: "they do not match our polygon design")
  const [k, setK] = useState(0.45)
  useLayoutEffect(() => {
    const el = root.current?.querySelector('.cta-photo')
    if (!el) return
    const ro = new ResizeObserver(([e]) => setK(Math.max(e.contentRect.width / 1600, e.contentRect.height / 1200)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  // The page opens with a plot outlined on a photo (hero) and ends with one being drawn: your turn
  useGSAP(
    () => {
      gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
        gsap
          .timeline({ scrollTrigger: { trigger: '.cta-photo', start: 'top 70%', once: true } })
          .fromTo('.cta-line', { strokeDashoffset: 1 }, { strokeDashoffset: 0, duration: 1.6, ease: 'power2.inOut', autoRound: false })
          .from('.cta-corner', { scale: 0, transformOrigin: '50% 50%', duration: 0.4, stagger: 0.08, ease: 'back.out(2)' }, 0.15)
          .from('.cta-fill', { opacity: 0, duration: 0.8, ease: 'power1.out' }, 1.2)
      })
    },
    { scope: root },
  )

  return (
    <section ref={root} aria-labelledby="cta-title" className="px-3 sm:px-4 lg:px-6">
      <div className="on-dark grid overflow-hidden rounded-(--radius-frame) bg-forest text-on-dark lg:grid-cols-2">
        <div className="grain flex flex-col justify-center bg-[radial-gradient(110%_100%_at_0%_100%,#186b54_0%,#0d2e23_55%,#082019_100%)] px-6 py-16 sm:px-12 sm:py-20 lg:px-16">
          <h2 id="cta-title" className="max-w-[30rem] text-[clamp(2.25rem,4.4vw,3.5rem)] leading-[1.04] text-white">
            Check the plot before you sign
          </h2>
          {/* on-dark at 90%, not on-dark-soft: the soft tone was 3.7:1 over the green corner of this band */}
          <p className="mt-5 max-w-[28rem] text-lg leading-relaxed text-on-dark/90">
            Outline it on the map and see what the satellites recorded.
          </p>
          {/* Two equal columns as wide as the wider button, so Get report and Log in are the same size. Phones: a size
              smaller (48 px, 15 px text), like the FAQ buttons. */}
          <div className="mt-9 grid w-fit grid-cols-2 gap-2 sm:gap-3">
            <Button href="/report" size="lg" className="w-full justify-between max-sm:h-12 max-sm:gap-2 max-sm:pl-4 max-sm:text-[0.9375rem] max-sm:[&>span:last-child]:size-9">
              Get report
            </Button>
            <Button href="/login" variant="glass" size="lg" icon={SignIn} className="w-full justify-between max-sm:h-12 max-sm:gap-2 max-sm:pl-4 max-sm:text-[0.9375rem] max-sm:[&>span:last-child]:size-9">
              Log in
            </Button>
          </div>
        </div>
        <div className="cta-photo relative min-h-[320px] lg:min-h-[520px]">
          <img
            src="/images/sunset-fields.webp"
            alt="Rolling farmland with yellow rapeseed fields at sunset"
            width={1600}
            height={1200}
            loading="lazy"
            decoding="async"
            className="absolute inset-0 size-full object-cover object-right"
          />
          {/* Same box and alignment as the photo (object-cover + object-right = xMaxYMid slice), so the plot stays on its field */}
          <svg viewBox="0 0 1600 1200" preserveAspectRatio="xMaxYMid slice" className="absolute inset-0 size-full" aria-hidden="true">
            <polygon className="cta-fill" points={CTA_POINTS} fill="var(--color-lime)" fillOpacity={0.22} />
            <polygon
              className="cta-line"
              points={CTA_POINTS}
              pathLength={1}
              strokeDasharray={1}
              fill="none"
              stroke="var(--color-lime)"
              strokeWidth={3}
              strokeLinejoin="round"
              vectorEffect="non-scaling-stroke"
            />
            {/* The site's plot handle (How it works, Who it's for): a paper square with a lime edge. The group undoes the
                photo's scale, so the rect itself is in screen pixels and never changes (its GSAP scale origin stays right). */}
            {CTA_PLOT.map(([x, y]) => (
              <g key={x} transform={`translate(${x} ${y}) scale(${(1 / k).toFixed(4)})`}>
                <rect className="cta-corner" x={-6} y={-6} width={12} height={12} rx={2.5} fill="var(--color-paper)" stroke="var(--color-lime)" strokeWidth={2.5} />
              </g>
            ))}
          </svg>
          <p className="absolute bottom-4 right-4 rounded-full bg-forest-deep/50 px-3 py-1 text-[0.75rem] text-on-dark backdrop-blur-md">
            Photo: Aivars Vilks, Unsplash
          </p>
        </div>
      </div>
    </section>
  )
}

const COLS = [
  {
    title: 'Product',
    links: [
      { label: 'What we check', href: '#checks' },
      { label: 'How it works', href: '#how' },
      { label: "Who it's for", href: '#who' },
      { label: 'FAQ', href: '#faq' },
    ],
  },
  {
    title: 'Data',
    links: [
      { label: 'Copernicus programme', href: 'https://www.copernicus.eu/en' },
      { label: 'Sentinel-1', href: 'https://sentiwiki.copernicus.eu/web/s1-mission' },
      { label: 'EGMS ground motion', href: 'https://land.copernicus.eu/en/products/european-ground-motion-service' },
      { label: 'Copernicus flood maps (GFM)', href: 'https://global-flood.emergency.copernicus.eu/' },
      { label: 'Copernicus DEM', href: 'https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM' },
    ],
  },
  {
    title: 'Account',
    links: [
      { label: 'Log in', href: '/login' },
      { label: 'Get report', href: '/report' },
    ],
  },
]

export function Footer() {
  const root = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      gsap.matchMedia().add('(prefers-reduced-motion: no-preference)', () => {
        gsap.from('.footer-word', {
          yPercent: 40,
          opacity: 0,
          filter: 'blur(12px)',
          duration: 1.8,
          ease: 'expo.out',
          scrollTrigger: { trigger: '.footer-word', start: 'top 98%' },
        })
      })
    },
    { scope: root },
  )

  return (
    <footer ref={root} className="overflow-hidden px-5 pt-20 sm:px-8 lg:px-12">
      <div className="mx-auto max-w-[1240px]">
        <div className="grid gap-12 border-b border-forest/15 pb-14 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <Logo className="text-[1.25rem] text-forest" />
            <p className="mt-5 max-w-[24rem] leading-relaxed text-ink-soft">
              Satellite checks for land in Romania: flood history, ground movement, height above the nearest stream, and how
              likely trouble is to come back.
            </p>
          </div>
          <div className="grid grid-cols-2 gap-10 sm:grid-cols-3">
            {/* Phones (two columns): Data spans both rows, so Account sits under Product. Account sits at the bottom of
                its row and the Data links spread over the column's height, so the tops (Product, Data) and the last
                links (Get report, Copernicus DEM) line up whichever column is taller. */}
            {COLS.map((c) => (
              <div
                key={c.title}
                className={c.title === 'Data' ? 'max-sm:row-span-2 max-sm:flex max-sm:flex-col' : c.title === 'Account' ? 'max-sm:self-end' : undefined}
              >
                <h3 className="font-sans text-[0.9375rem] font-medium tracking-normal text-forest">{c.title}</h3>
                <ul className={`mt-4 space-y-3 max-sm:space-y-0 ${c.title === 'Data' ? 'max-sm:flex max-sm:flex-1 max-sm:flex-col max-sm:justify-between' : ''}`}>
                  {c.links.map((l) => {
                    const external = l.href.startsWith('http')
                    return (
                      <li key={l.label}>
                        <a
                          href={l.href}
                          {...(external ? { target: '_blank', rel: 'noreferrer' } : {})}
                          className="text-ink-soft transition-colors hover:text-forest hover:underline max-sm:inline-flex max-sm:min-h-11 max-sm:items-center"
                        >
                          {l.label}
                        </a>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col gap-3 py-8 text-[0.8125rem] leading-relaxed text-ink-mute md:flex-row md:justify-between md:gap-10">
          <div className="space-y-2">
            <p>
              Contains modified Copernicus Sentinel data and modified Copernicus Emergency Management Service information
              (GFM). Ground motion: European Ground Motion Service, © European Union, Copernicus Land Monitoring Service,
              EEA; the data were modified (put on a grid). Land cover: © ESA WorldCover project 2021 / Contains modified
              Copernicus Sentinel data (2021) processed by the ESA WorldCover consortium (CC BY 4.0). Height: Copernicus
              DEM GLO-30, © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by
              the European Union and ESA. Street map: © OpenStreetMap contributors, OpenFreeMap. Satellite map: Esri,
              Maxar, Earthstar Geographics. Photos from Unsplash, credited where shown.
            </p>
            <p>LandHorizon is not endorsed by or affiliated with the European Union, the European Commission or Copernicus.</p>
          </div>
          <p className="md:shrink-0">
            Built in the ROSPIN masterclass, software track. © 2026 LandHorizon ·{' '}
            <a href="/privacy" className="underline underline-offset-2 hover:text-forest">Privacy</a>
          </p>
        </div>
      </div>

      <div className="footer-word mx-auto flex max-w-[1240px] select-none items-end justify-center gap-[2vw] pb-4 text-forest/[0.09]" aria-hidden="true">
        <LogoMark className="h-[10.5vw] max-h-[150px] w-auto shrink-0" />
        <span className="font-brand text-[12.4vw] font-bold leading-[0.8] tracking-[-0.045em] xl:text-[10.75rem]">
          LandHorizon
        </span>
      </div>
    </footer>
  )
}
