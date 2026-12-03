import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ArrowUpRight, ChatCircleDots, X } from '@phosphor-icons/react'
import { gsap, useGSAP } from '../lib/gsap'
import { getLenis } from '../lib/lenis'
import { SatelliteShape } from './Logo'

/* Where questions are POSTed (JSON: name, email, question). Not set yet: the backend comes later.
   Until it is, Send says so honestly instead of pretending the message went out. */
const ENDPOINT = import.meta.env.VITE_CONTACT_ENDPOINT as string | undefined

type Status = 'idle' | 'sending' | 'sent' | 'offline' | 'error'

/* Light form with a faint orbit (look "E2", chosen 2026-11-24, after a dark version and a scanning beam were
   tried and dropped as too much): soft cream fields that turn white with a lime glow while you type */
const field =
  'w-full rounded-lg border border-forest/15 bg-cream px-4 text-[1rem] text-forest caret-green-mid transition-[border-color,box-shadow,background-color] duration-200 ease-(--ease-out-quart) hover:border-forest/30 focus:border-green-mid focus:bg-white focus:outline-none focus:ring-3 focus:ring-lime/45'
const label = 'mb-1.5 block text-[0.8125rem] text-ink-soft'

/* The orbit, in real pixels from the dialog's top-right corner, as a quadratic curve P0 → P1 → P2; the satellite
   rests on it at `rest`. Tablet/desktop: a 576 px box (the dialog's full width), the satellite beside the title.
   Phones (2026-11-29, Sara asked for the desktop look): a 200 px box, the curve passes between the title and the close
   button and the satellite rests beside the intro line (kept narrow on phones to leave it room). */
type Geo = { w: number; h: number; p: [number, number][]; rest: number }
const WIDE: Geo = { w: 576, h: 260, p: [[242, -10], [547, 40], [596, 210]], rest: 0.48 }
const NARROW: Geo = { w: 200, h: 220, p: [[92, -10], [118, 84], [215, 200]], rest: 0.62 }
const orbitPath = ({ p: [a, b, c] }: Geo) => `M${a[0]} ${a[1]} Q${b[0]} ${b[1]} ${c[0]} ${c[1]}`

/** Where the satellite sits at point t of the orbit, turned to follow the curve */
function satTransform({ p: [P0, P1, P2] }: Geo, t: number) {
  const u = 1 - t
  const x = u * u * P0[0] + 2 * u * t * P1[0] + t * t * P2[0]
  const y = u * u * P0[1] + 2 * u * t * P1[1] + t * t * P2[1]
  const dx = 2 * u * (P1[0] - P0[0]) + 2 * t * (P2[0] - P1[0])
  const dy = 2 * u * (P1[1] - P0[1]) + 2 * t * (P2[1] - P1[1])
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI
  return { x, y, transform: `translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle.toFixed(1)}) scale(1.15)` }
}

/**
 * One faint dotted orbit through the top-right corner with the logo's satellite resting on it.
 * Each time the form opens (motion allowed) the satellite flies in along the orbit and pings twice;
 * then everything is still, so nothing pulls at you while you type. Two copies: WIDE from 640 px, NARROW below.
 */
function Orbit({ geo, className }: { geo: Geo; className: string }) {
  return (
    <svg
      viewBox={`0 0 ${geo.w} ${geo.h}`}
      style={{ width: geo.w, height: geo.h }}
      className={`pointer-events-none absolute right-0 top-0 max-w-none ${className}`}
      aria-hidden="true"
    >
      <path
        className="qd-orbit"
        d={orbitPath(geo)}
        fill="none"
        stroke="#186b54"
        strokeOpacity={0.28}
        strokeWidth={1.4}
        strokeDasharray="0.5 7"
        strokeLinecap="round"
      />
      <g className="qd-sat text-green-mid" transform={satTransform(geo, geo.rest).transform}>
        <g className="qd-sat-body" opacity={0.6}>
          <SatelliteShape />
        </g>
        {/* The pings belong to the satellite (they move with it) and stay hidden until it has stopped */}
        {[0, 1].map((i) => (
          <circle key={i} className="qd-ping" r={10} fill="none" stroke="#a9dc2c" strokeWidth={1.4} opacity={0} />
        ))}
      </g>
    </svg>
  )
}

/** "Have a question?" button + the small question form it opens (native <dialog>: focus stays inside, Escape closes). */
export function QuestionButton() {
  const dialog = useRef<HTMLDialogElement>(null)
  const [status, setStatus] = useState<Status>('idle')
  const [sentTo, setSentTo] = useState('')
  const arrival = useRef<gsap.core.Timeline | null>(null)

  // The satellite's arrival, played from the start on every open (only when motion is allowed and the orbit shows)
  useGSAP(
    () => {
      const mm = gsap.matchMedia()
      const setup = (geo: Geo, wrap: string) => () => {
        const svg = dialog.current?.querySelector(wrap)
        const sat = svg?.querySelector('.qd-sat')
        if (!svg || !sat) return
        const q = gsap.utils.selector(svg)
        const ride = { t: 0.02 }
        const place = () => sat.setAttribute('transform', satTransform(geo, ride.t).transform)
        arrival.current = gsap
          .timeline({ paused: true })
          // the orbit fades in and its dots glide toward the satellite's resting spot
          .fromTo(q('.qd-orbit'), { opacity: 0, strokeDashoffset: 0 }, { opacity: 1, duration: 0.6, ease: 'power1.out' }, 0)
          .to(q('.qd-orbit'), { strokeDashoffset: -30, duration: 1.4, ease: 'power2.out', autoRound: false }, 0)
          // the satellite flies in along the orbit and eases to a stop beside the title
          .fromTo(q('.qd-sat-body'), { opacity: 0 }, { opacity: 0.6, duration: 0.45, ease: 'power1.out' }, 0.05)
          .fromTo(ride, { t: 0.02 }, { t: geo.rest, duration: 1.4, ease: 'expo.out', onUpdate: place }, 0.05)
          // once it has stopped: two soft lime pings from the satellite itself, like it just took a measurement
          // (immediateRender: false, so the rings stay hidden until then)
          .fromTo(
            q('.qd-ping'),
            { attr: { r: 10 }, opacity: 0.8 },
            { attr: { r: 40 }, opacity: 0, duration: 1.1, ease: 'power2.out', stagger: 0.28, immediateRender: false },
            '>',
          )
        return () => {
          arrival.current = null
          sat.setAttribute('transform', satTransform(geo, geo.rest).transform)
        }
      }
      mm.add('(min-width: 640px) and (prefers-reduced-motion: no-preference)', setup(WIDE, '.qd-wide'))
      mm.add('(max-width: 639px) and (prefers-reduced-motion: no-preference)', setup(NARROW, '.qd-narrow'))
    },
    { scope: dialog },
  )

  // Page scroll pauses while the form is open (Lenis would otherwise scroll the page under it)
  useEffect(() => {
    const d = dialog.current
    if (!d) return
    const onClose = () => getLenis()?.start()
    d.addEventListener('close', onClose)
    return () => d.removeEventListener('close', onClose)
  }, [])

  const open = () => {
    if (status !== 'sending') setStatus('idle')
    getLenis()?.stop()
    dialog.current?.showModal()
    arrival.current?.restart()
  }
  const close = () => dialog.current?.close()

  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    // Keep the form: React clears e.currentTarget once the handler awaits
    const form = e.currentTarget
    const data = Object.fromEntries(new FormData(form))
    if (!ENDPOINT) {
      setStatus('offline')
      return
    }
    setStatus('sending')
    try {
      const res = await fetch(ENDPOINT, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data),
      })
      if (!res.ok) throw new Error(String(res.status))
      setSentTo(String(data.email ?? ''))
      setStatus('sent')
      form.reset()
    } catch {
      setStatus('error')
    }
  }

  return (
    <>
      <button
        type="button"
        onClick={open}
        className="group inline-flex h-14 cursor-pointer items-center gap-3 rounded-lg border border-forest/25 bg-transparent pl-6 pr-1.5 text-[1.0625rem] max-sm:h-12 max-sm:gap-2 max-sm:pl-4 max-sm:text-[0.9375rem] max-[380px]:gap-1.5! max-[380px]:pl-3.5! max-[380px]:text-[0.875rem]! font-medium text-forest transition-[background-color,border-color,transform] duration-200 ease-(--ease-out-quart) hover:border-forest/60 hover:bg-forest/[0.04] active:scale-[0.98]"
      >
        Have a question?
        <span className="grid size-11 place-items-center rounded-[5px] bg-forest text-paper max-sm:size-9" aria-hidden="true">
          <ChatCircleDots weight="bold" className="size-[18px] transition-transform duration-300 ease-(--ease-out-expo) group-hover:-rotate-12" />
        </span>
      </button>

      <dialog
        ref={dialog}
        aria-labelledby="question-title"
        onClick={(e) => e.target === e.currentTarget && close()}
        className="question-dialog m-auto w-[min(36rem,calc(100vw-2rem))] overflow-hidden rounded-xl bg-paper p-0 text-forest shadow-[0_40px_80px_-30px_rgba(8,32,25,0.45),0_0_0_1px_rgba(13,46,35,0.08)] backdrop:bg-forest-deep/55"
      >
        <Orbit geo={WIDE} className="qd-wide hidden sm:block" />
        <Orbit geo={NARROW} className="qd-narrow sm:hidden" />
        <div className="relative px-7 pb-8 pt-9 sm:px-10 sm:pt-11">
          <button
            type="button"
            onClick={close}
            aria-label="Close"
            className="absolute right-4 top-4 z-10 grid size-10 cursor-pointer place-items-center rounded-lg text-ink-soft transition-colors hover:bg-forest/[0.06] hover:text-forest"
          >
            <X weight="bold" className="size-[18px]" />
          </button>

          {/* Phones: a size smaller, so the orbit passes clear of "anything" */}
          <h2 id="question-title" className="pr-10 font-display text-[1.75rem] leading-[1.05] text-forest sm:text-[2rem]">
            Ask us anything
          </h2>
          {/* Narrow enough to stay clear of the orbit on the right (phones: of the satellite beside it) */}
          <p className="mt-4 max-w-[13.5rem] leading-relaxed text-ink-soft sm:max-w-[24rem]">
            About a plot, the data or how a report works. We'll answer by email.
          </p>
          <div className="dots-x mt-7 text-forest/30" aria-hidden="true" />

          {status === 'sent' ? (
            <p role="status" className="mt-7 rounded-lg border border-forest/12 bg-cream p-5 leading-relaxed">
              <span className="font-medium">Thanks, your question is on its way.</span> We'll reply to{' '}
              <span className="font-medium">{sentTo}</span>.
            </p>
          ) : (
            <form onSubmit={submit} className="mt-7 space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block">
                  <span className={label}>Name</span>
                  <input name="name" required maxLength={100} autoComplete="name" className={`${field} h-12`} />
                </label>
                <label className="block">
                  <span className={label}>Email</span>
                  <input name="email" type="email" required maxLength={254} autoComplete="email" className={`${field} h-12`} />
                </label>
              </div>
              <label className="block">
                <span className={label}>Your question</span>
                <textarea name="question" required maxLength={2000} rows={4} className={`${field} resize-none py-3 leading-relaxed`} />
              </label>

              <div aria-live="polite" className="min-h-0 text-[0.9375rem] leading-relaxed">
                {status === 'offline' && (
                  <p className="text-ink-soft">
                    Sending questions isn't switched on yet: we're still setting it up. Please try again soon.
                  </p>
                )}
                {status === 'error' && <p className="text-forest">Something went wrong. Please try again in a minute.</p>}
              </div>

              <button
                type="submit"
                disabled={status === 'sending'}
                className="group inline-flex h-12 cursor-pointer items-center gap-3 rounded-lg border border-lime bg-lime pl-5 pr-1 font-medium max-sm:w-full max-sm:justify-between text-forest-deep transition-[background-color,transform] duration-200 ease-(--ease-out-quart) hover:bg-[#d2fa66] active:scale-[0.98] disabled:cursor-wait disabled:opacity-70"
              >
                {status === 'sending' ? 'Sending…' : 'Send question'}
                <span className="grid size-10 place-items-center rounded-[5px] bg-forest-deep text-lime" aria-hidden="true">
                  <ArrowUpRight weight="bold" className="size-4 transition-transform duration-300 ease-(--ease-out-expo) group-hover:rotate-45" />
                </span>
              </button>
            </form>
          )}
        </div>
      </dialog>
    </>
  )
}
