import { useRef } from 'react'
import { ArrowDown, Check, Checks, PaperPlaneRight, Plus } from '@phosphor-icons/react'
import { gsap, SplitText, useGSAP } from '../lib/gsap'
import { LogoMark } from './Logo'

/* Every screen size (desktop since 2026-11-27, phones and tablets since 2026-11-29, Sara): a chat between a buyer and
   the seller. The buyer asks the question everyone asks, the seller answers honestly from memory, the buyer sends what
   the radar saw. The record is the landing's sample plot: 120 months, 2016–2025, standing water in April 2016 and
   March–April 2021 (same as Four answers). The old phone list of three risks + photo was removed. */
const MONTHS = 120
const WET = new Set([3, 62, 63])

const CURSOR_PATH = 'M0 0 L0 46 L12 34 L22 56 L30 52 L20 31 L36 31 Z' // the same pointer as How it works

const mine = 'ml-auto rounded-[18px] rounded-br-[5px] bg-forest text-on-dark'
const theirs = 'rounded-[18px] rounded-bl-[5px] bg-paper text-forest shadow-[0_1px_2px_rgba(13,46,35,0.08)]'

/** A seller's message. While the chat plays, "typing…" shows in its place first. */
function Reply({ children, time }: { children: React.ReactNode; time: string }) {
  return (
    <div className="chat-msg chat-theirs relative max-w-[78%] self-start">
      <div className="pt-4">
        <span aria-hidden="true" className={`chat-typing absolute left-0 top-4 hidden h-[46px] items-center gap-1 px-4 ${theirs}`}>
          <span className="chat-dot size-1.5 rounded-full bg-forest/45" />
          <span className="chat-dot size-1.5 rounded-full bg-forest/45" />
          <span className="chat-dot size-1.5 rounded-full bg-forest/45" />
        </span>
        <div className="chat-body">
          <p className={`px-4 py-3 text-[1rem] leading-snug ${theirs}`}>{children}</p>
          <p className="mt-1 pl-1 text-[0.75rem] text-ink-mute tabular">{time}</p>
        </div>
      </div>
    </div>
  )
}

/** Time + delivery status under the buyer's messages. The chat's timeline switches data-state: sending, sent, seen. */
function Status({ time }: { time: string }) {
  return (
    <p data-state="seen" className="chat-status group mt-1 flex items-center justify-end gap-1 pr-1 text-[0.75rem] text-ink-mute tabular">
      {time}
      <span className="hidden group-data-[state=sending]:inline">· Sending…</span>
      <span className="hidden items-center group-data-[state=sent]:inline-flex">
        <Check weight="bold" className="size-3.5" aria-hidden="true" />
      </span>
      <span className="hidden items-center gap-0.5 group-data-[state=seen]:inline-flex">
        <Checks weight="bold" className="size-3.5 text-green-mid" aria-hidden="true" />
        Seen
      </span>
    </p>
  )
}

export function BlindSpots() {
  const root = useRef<HTMLElement>(null)

  useGSAP(
    () => {
      const mm = gsap.matchMedia()

      /* The chat plays once when it scrolls in, like a real one: the buyer's words are typed into the message box and
         sent (Sending… → sent → Seen), the seller "types" before each answer, and every new message pushes the thread
         up from the bottom. Calm on purpose: no bounce, no sound-effect motion. Without this (reduced motion) the
         whole chat is simply there. Same timeline on phones: every position is measured from the chat's own layout.
         Phones and tablets play it a little slower (1.1x) and with short reading pauses, and only start once the message box is on screen
         (Sara, 2026-11-29: at desktop speed it was over before you could read it). */
      mm.add({ motion: '(prefers-reduced-motion: no-preference)', small: '(max-width: 1023px)' }, (ctx) => {
        if (!ctx.conditions?.motion) return
        const small = !!ctx.conditions.small
        const q = gsap.utils.selector(root)
        const thread = q('.chat-thread')[0]
        const msgs = q('.chat-msg')
        const draft = q('.chat-draft')[0]
        const hint = q('.chat-hint')[0]
        const caret = q('.chat-caret')[0]
        const chip = q('.chat-chip')[0]
        const send = q('.chat-send')[0]
        const wet = q('.chat-wet')
        const figure = q('.chat')[0]
        const plus = q('.chat-plus')[0]
        const menu = q('.chat-menu')[0]
        const item = q('.chat-item')[0]
        const box = q('.chat-box')[0]
        const ghost = q('.chat-ghost')[0]
        const cursor = q('.chat-cursor')[0]
        // Where an element's middle is inside the chat (read when each tween starts, so it follows the layout)
        const mid = (el: Element) => {
          const f = figure.getBoundingClientRect()
          const r = el.getBoundingClientRect()
          return { x: r.left - f.left + r.width / 2, y: r.top - f.top + r.height / 2, w: r.width }
        }
        const at_ = (el: Element, dx = 0, dy = 0) => ({ x: () => mid(el).x + dx, y: () => mid(el).y + dy })
        // Where the chip will sit: the start of the message box (its 16 px padding), vertically centred
        const slot = () => {
          const b = mid(box)
          return { x: b.x - b.w / 2 + 16 + ghost.offsetWidth / 2, y: b.y }
        }

        // The first question and the seller's answer are there from the start, so a fast scroll never shows an empty
        // chat; only the buyer's reply and the seller's "Oh" play. The thread keeps its full height and grows those
        // two from the bottom up.
        const [, , report, oh] = msgs
        const later = [report, oh]
        gsap.set(thread, { height: thread.offsetHeight })
        gsap.set(later, { height: 0, overflow: 'hidden' })
        gsap.set(later.map((m) => m.querySelector('.chat-mine, .chat-body')), { opacity: 0, y: 14 })
        gsap.set(report.querySelector('.chat-status'), { attr: { 'data-state': 'sending' } })
        gsap.set(q('.chat-strip'), { clipPath: 'inset(0% 100% 0% 0%)' })
        gsap.set(wet, { backgroundColor: '#e8e2d2' }) // cream-soft until the wet months turn water-deep
        gsap.set(ghost, { xPercent: -50, yPercent: -50 })
        gsap.set(menu, { y: 8 })

        /* The text beside the chat: the heading rises line by line and the sentence under it follows as the section
           arrives. The two closing sentences wait, dimmed, and light up when the chat proves them. */
        const split = SplitText.create('#blind-title', {
          type: 'lines',
          mask: 'lines',
          autoSplit: true,
          onSplit: (self) => {
            // Room for the descenders of "y" and "p" inside each line's mask (see Hero.tsx)
            self.masks.forEach((m) => Object.assign((m as HTMLElement).style, { paddingBottom: '0.14em', marginBottom: '-0.14em' }))
            return gsap.from(self.lines, { yPercent: 105, duration: 1.1, stagger: 0.09, ease: 'expo.out', scrollTrigger: { trigger: '#blind-title', start: 'top 80%' } })
          },
        })
        gsap.from(q('.blind-lead'), { opacity: 0, y: 14, duration: 1, delay: 0.35, ease: 'expo.out', scrollTrigger: { trigger: '#blind-title', start: 'top 80%' } })
        gsap.set(q('.blind-ask2'), { opacity: 0.22 })
        gsap.set(q('.blind-more'), { opacity: 0 })

        // Desktop: as soon as the chat is well in view. Phones: the chat is about a screen tall, so wait until its
        // message box (where the action starts) is on screen.
        const tl = gsap.timeline({ defaults: { ease: 'power3.out' }, scrollTrigger: { trigger: q('.chat')[0], start: small ? 'bottom 92%' : 'top 60%' } })
        tl.timeScale(small ? 1.1 : 1.4) // desktop about 8 s; phones about 11 s with the pauses below (0.85x was too slow)
        const grow = (m: Element, at: number) => tl.to(m, { height: 'auto', duration: 0.45, ease: 'power2.out' }, at).set(m, { overflow: 'visible' })
        const status = (m: Element, state: string, at: number) => tl.set(m.querySelector('.chat-status'), { attr: { 'data-state': state } }, at)
        // Letters appear one by one in the message box; returns when typing ends
        const type = (text: string, at: number) => {
          const n = { v: 0 }
          const d = text.length * 0.028
          tl.set(hint, { display: 'none' }, at)
            .set(caret, { display: 'inline-block' }, at)
            .to(n, { v: text.length, duration: d, ease: 'none', onUpdate: () => void (draft.textContent = text.slice(0, Math.round(n.v))) }, at)
          return at + d
        }
        // Press send: the box empties and the bubble rises into the thread
        const sendIt = (m: Element, at: number) => {
          tl.to(send, { scale: 0.86, duration: 0.1, ease: 'power1.out' }, at)
            .to(send, { scale: 1, duration: 0.25 }, at + 0.1)
            .call(() => void (draft.textContent = ''), undefined, at + 0.1)
            .set(caret, { display: 'none' }, at + 0.1)
            .set(chip, { display: 'none' }, at + 0.1)
            .set(hint, { display: '' }, at + 0.1)
          grow(m, at + 0.1)
          tl.to(m.querySelector('.chat-mine'), { opacity: 1, y: 0, duration: 0.5 }, at + 0.15)
          status(m, 'sent', at + 0.4) // before the seller's answer marks it Seen
        }
        // The seller reads it, types for a moment, answers
        const answer = (m: Element, mine: Element, at: number) => {
          status(mine, 'seen', at)
          tl.to(m, { height: 62, duration: 0.3, ease: 'power2.out' }, at + 0.25) // room for the typing bubble
            // display:none outside its moment, so the looping dots never run unseen
            .fromTo(m.querySelector('.chat-typing'), { display: 'flex', opacity: 0 }, { opacity: 1, duration: 0.2, immediateRender: false }, at + 0.3)
            .to(m.querySelector('.chat-typing'), { opacity: 0, duration: 0.15 }, at + 1.15)
            .set(m.querySelector('.chat-typing'), { display: 'none' }, at + 1.3)
            .to(m.querySelector('.chat-body'), { opacity: 1, y: 0, duration: 0.45 }, at + 1.2)
          grow(m, at + 1.2)
          return at + 1.6
        }

        let at = small ? 0.8 : 0.3 // phones: a moment to read the first exchange before anything moves

        /* The buyer attaches the flood answer: the pointer clicks +, picks "Flood history" from the menu and drags it
           into the message box, where it lands as the attachment chip. Then one line is typed and sent. */
        const press = (el: Element, t: number) =>
          tl.to(el, { scale: 0.88, duration: 0.08, ease: 'power1.out' }, t).to(el, { scale: 1, duration: 0.2 }, t + 0.08)
        tl.set(cursor, { ...at_(box, 60, 40), opacity: 0 }, at)
          .to(cursor, { opacity: 1, duration: 0.15 }, at)
          .to(cursor, { ...at_(plus, 2, 4), duration: 0.45, ease: 'power2.inOut' }, at)
        press(cursor, at + 0.45)
        press(plus, at + 0.45)
        tl.to(menu, { opacity: 1, y: 0, duration: 0.25, ease: 'power2.out' }, at + 0.5)
          .to(cursor, { ...at_(item, -20, 2), duration: 0.35, ease: 'power2.inOut' }, at + 0.75)
        press(cursor, at + 1.1)
        tl.set(ghost, { ...at_(item, -20), opacity: 1, scale: 1.04 }, at + 1.15)
          .to(menu, { opacity: 0, y: 8, duration: 0.2 }, at + 1.2)
          // Pointer and the dragged item travel together into the box
          .to(ghost, { x: () => slot().x, y: () => slot().y, duration: 0.55, ease: 'power2.inOut' }, at + 1.2)
          .to(cursor, { x: () => slot().x + 20, y: () => slot().y + 2, duration: 0.55, ease: 'power2.inOut' }, at + 1.2)
          .to(ghost, { opacity: 0, scale: 0.92, duration: 0.15 }, at + 1.75)
          .set(chip, { display: 'inline-flex' }, at + 1.75)
          .fromTo(chip, { opacity: 0, scale: 0.92 }, { opacity: 1, scale: 1, duration: 0.25 }, at + 1.75)
          .to(cursor, { opacity: 0, x: '+=24', y: '+=16', duration: 0.3 }, at + 1.85)
        at = type(report.querySelector('.chat-caption')!.textContent!, at + 2) + 0.15
        sendIt(report, at)
        tl.to(q('.chat-strip'), { clipPath: 'inset(0% 0% 0% 0%)', duration: 0.7, ease: 'power2.inOut' }, at + 0.4).to(
          wet,
          { backgroundColor: '#3f7fb0', duration: 0.35, stagger: 0.18, ease: 'power1.inOut' },
          at + 0.9,
        )
        tl.to(q('.blind-ask2'), { opacity: 1, duration: 0.6, ease: 'power1.out' }, at + 0.9) // lights up as the radar's months turn blue
        at = answer(oh, report, at + (small ? 2.2 : 1.6)) // phones: time to read the flood record before the seller answers
        tl.to(q('.blind-more'), { opacity: 1, duration: 0.5, ease: 'power1.out' }, at)
        return () => split.revert()
      })
    },
    { scope: root },
  )

  return (
    <section ref={root} aria-labelledby="blind-title" className="px-5 pb-20 pt-14 sm:px-8 sm:pb-28 sm:pt-20 lg:px-12 lg:pb-36 lg:pt-32">
      <div className="mx-auto max-w-[1240px] lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)] lg:gap-x-20">
        {/* Desktop: heading and text are one block, centred beside the chat. Phones and tablets: heading and the lead
            above the chat, the closing line under it (the second copy below, lg:hidden). */}
        <div className="lg:col-start-1 lg:row-start-1 lg:self-center">
          <h2 id="blind-title" className="text-[clamp(2.25rem,4.6vw,3.75rem)] leading-[1.04] text-forest">
            A plot can look perfect on the day you visit
          </h2>
          <p className="blind-lead mt-5 max-w-[30rem] leading-relaxed text-ink-soft sm:text-lg lg:mt-6">
            You see a plot once, usually on a nice day. Spring floods are gone by summer, and ground that sinks a few
            millimetres a year doesn't show at all.
          </p>
          <div className="hidden lg:block">
            <p className="mt-8 max-w-[30rem] font-display text-[1.75rem] leading-snug text-forest">
              <span className="blind-ask1">Ask the seller what they remember.</span>{' '}
              <span className="blind-ask2 text-green-mid">Ask the satellites what they saw.</span>
            </p>
            <a
              href="#checks"
              className="blind-more relative mt-6 inline-flex items-center gap-1.5 text-[0.9375rem] font-medium text-green-mid transition-colors after:absolute after:-inset-x-2 after:-inset-y-3 hover:text-forest"
            >
              See all four answers
              <ArrowDown weight="bold" className="size-3.5" aria-hidden="true" />
            </a>
          </div>
        </div>

        {/* The chat: right column on desktop, under the lead on phones and tablets */}
        <figure className="chat relative mt-8 overflow-hidden rounded-[12px] border border-forest/10 bg-cream-soft/70 lg:col-start-2 lg:row-start-1 lg:mt-0">
          <figcaption className="flex items-center gap-3 border-b border-forest/10 bg-paper px-5 py-3.5">
            <span aria-hidden="true" className="grid size-9 place-items-center rounded-full bg-cream-soft text-[0.8125rem] font-semibold text-forest">
              S
            </span>
            <span className="leading-tight">
              <span className="block text-[0.9375rem] font-medium text-forest">Seller</span>
              <span className="block text-[0.8125rem] text-ink-mute">Plot for sale, 2.2 ha</span>
            </span>
            <span className="sr-only">: a sample chat between a buyer and a seller.</span>
          </figcaption>

          {/* Never taller than the screen under the nav (short laptops): older messages then leave at the top, like a real chat */}
          <div className="chat-thread flex max-h-[calc(100svh-17rem)] flex-col justify-end overflow-hidden px-5 pb-5 pt-6">
            <p className="text-center text-[0.75rem] text-ink-mute">Today</p>

            <div className="chat-msg max-w-[78%] self-end">
              <div className="pt-4">
                <p className={`chat-mine px-4 py-3 text-[1rem] leading-snug ${mine}`}>Hi! Before I come and see it, has the land ever flooded?</p>
                <Status time="10:41" />
              </div>
            </div>

            <Reply time="10:43">Not that I know of. It has always been dry when I was there.</Reply>

            {/* The buyer sends what the radar saw: a LandHorizon flood answer for the plot */}
            <div className="chat-msg w-[78%] self-end">
              <div className="pt-4">
                <div className={`chat-mine p-2 ${mine}`}>
                  <div className="rounded-[12px] bg-paper p-4 text-forest">
                    <p className="flex items-center gap-2 text-[0.8125rem] font-medium text-ink-mute">
                      <LogoMark className="size-4 text-green-mid" />
                      LandHorizon, flood history
                    </p>
                    {/* The answer first, the dates under it */}
                    <p className="mt-2 font-display text-[1.375rem] leading-tight">This plot was flooded twice</p>
                    <p className="mt-1 text-[0.875rem] text-ink-soft">April 2016 and again in spring 2021</p>
                    <div
                      className="chat-strip mt-3"
                      role="img"
                      aria-label="Sample plot, 2016 to 2025, one cell per month: standing water in April 2016, March 2021 and April 2021"
                    >
                      {/* No gaps on phones: 119 one-pixel gaps would leave the months less than a pixel wide */}
                      <div className="grid h-5 grid-cols-[repeat(120,minmax(0,1fr))] sm:gap-px">
                        {Array.from({ length: MONTHS }, (_, m) => (
                          <span key={m} className={WET.has(m) ? 'chat-wet bg-water-deep' : 'bg-cream-soft'} />
                        ))}
                      </div>
                      <div className="tabular mt-1.5 flex justify-between gap-2 text-[0.6875rem] text-ink-mute" aria-hidden="true">
                        <span>2016</span>
                        {/* Narrow phones: the short form, so it stays on one line between the years */}
                        <span className="min-[400px]:hidden">Sample plot</span>
                        <span className="max-[399px]:hidden">Sentinel-1 radar, sample plot</span>
                        <span>2025</span>
                      </div>
                    </div>
                  </div>
                  <p className="chat-caption px-2 pb-1 pt-2 text-[0.9375rem] leading-snug">The satellites saw it, though.</p>
                </div>
                <Status time="10:44" />
              </div>
            </div>

            <Reply time="10:46">Oh. I didn't know that.</Reply>
          </div>

          {/* The message box: the buyer's words are typed here before each send (decorative) */}
          <div aria-hidden="true" className="relative flex items-center gap-2.5 border-t border-forest/10 bg-paper px-4 py-3">
            {/* The + menu, opened by the pointer while the chat plays */}
            <span className="chat-menu pointer-events-none absolute bottom-[calc(100%+8px)] left-4 rounded-[10px] border border-forest/10 bg-paper p-1.5 opacity-0 shadow-[0_8px_24px_rgba(13,46,35,0.14)]">
              <span className="chat-item flex items-center gap-2.5 rounded-[6px] bg-cream-soft/70 py-2 pl-2.5 pr-4">
                <LogoMark className="size-4 text-green-mid" />
                <span className="leading-tight">
                  <span className="block text-[0.875rem] font-medium text-forest">Flood history</span>
                  <span className="block text-[0.75rem] text-ink-mute">LandHorizon, sample plot</span>
                </span>
              </span>
            </span>
            <span className="chat-plus grid size-10 shrink-0 place-items-center rounded-full bg-cream-soft text-forest">
              <Plus weight="bold" className="size-4" />
            </span>
            <span className="chat-box flex min-h-10 flex-1 flex-wrap items-center gap-2 rounded-[20px] bg-cream-soft px-4 py-2 text-[0.9375rem] text-forest">
              <span className="chat-chip hidden items-center gap-1.5 rounded-[6px] bg-paper px-2 py-1 text-[0.8125rem] font-medium">
                <LogoMark className="size-3.5 text-green-mid" />
                Flood history
              </span>
              <span>
                <span className="chat-draft" />
                <span className="chat-caret -mb-0.5 ml-px hidden h-[1.05em] w-px bg-forest" />
                <span className="chat-hint text-ink-mute">Message</span>
              </span>
            </span>
            <span className="chat-send grid size-10 place-items-center rounded-full bg-forest text-lime">
              <PaperPlaneRight weight="fill" className="size-4" />
            </span>
          </div>

          {/* While the chat plays: the dragged "Flood history" item, and the pointer */}
          <span aria-hidden="true" className="chat-ghost pointer-events-none absolute left-0 top-0 inline-flex items-center gap-1.5 rounded-[6px] bg-paper px-2 py-1 text-[0.8125rem] font-medium text-forest opacity-0 shadow-[0_6px_18px_rgba(13,46,35,0.2)]">
            <LogoMark className="size-3.5 text-green-mid" />
            Flood history
          </span>
          <svg aria-hidden="true" className="chat-cursor pointer-events-none absolute left-0 top-0 opacity-0" width={20} height={31} viewBox="-2 -2 40 62">
            <path d={CURSOR_PATH} fill="#fff" stroke="var(--color-forest-deep)" strokeWidth={3} strokeLinejoin="round" />
          </svg>
        </figure>

        {/* Phones and tablets: the closing line under the chat (desktop has it in the left column) */}
        <div className="mt-8 lg:hidden">
          <p className="font-display text-[1.5rem] leading-snug text-forest">
            <span className="blind-ask1">Ask the seller what they remember.</span>{' '}
            <span className="blind-ask2 text-green-mid">Ask the satellites what they saw.</span>
          </p>
          <a
            href="#checks"
            className="blind-more relative mt-4 inline-flex items-center gap-1.5 text-[0.9375rem] font-medium text-green-mid transition-colors after:absolute after:-inset-x-2 after:-inset-y-3 hover:text-forest"
          >
            See all four answers
            <ArrowDown weight="bold" className="size-3.5" aria-hidden="true" />
          </a>
        </div>
      </div>
    </section>
  )
}
