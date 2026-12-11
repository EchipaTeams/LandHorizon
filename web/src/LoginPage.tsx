import { useState } from 'react'
import { ArrowLeft, ArrowUpRight, Eye, EyeSlash } from '@phosphor-icons/react'
import { Logo } from './components/Logo'
import { currentUser, logIn, logOut } from './lib/account'

// Same fields as the "Have a question?" form (QuestionDialog.tsx)
const field =
  'h-12 w-full rounded-lg border border-forest/15 bg-cream px-4 text-[1rem] text-forest caret-green-mid transition-[border-color,box-shadow,background-color] duration-200 ease-(--ease-out-quart) hover:border-forest/30 focus:border-green-mid focus:bg-white focus:outline-none focus:ring-3 focus:ring-lime/45'
const label = 'mb-1.5 block text-[0.8125rem] text-ink-soft'
const REPORTS = '/report?view=reports'

export function LoginPage() {
  const [user, setUser] = useState(currentUser)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(false)
  const [signup, setSignup] = useState(false) // "Create one" pressed: sign-up isn't open in the demo

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const form = new FormData(e.currentTarget) // read before the await: React clears currentTarget after it
    setBusy(true)
    const message = await logIn(String(form.get('email')), String(form.get('password')))
    setBusy(false)
    if (message) setError(message)
    else location.href = REPORTS
  }

  return (
    <div className="flex min-h-dvh flex-col bg-cream p-3 text-forest lg:p-4">
      <header className="flex h-16 shrink-0 items-center justify-between rounded-[14px] border border-forest/10 bg-paper/90 pl-5 pr-2 shadow-[0_8px_30px_-12px_rgba(8,32,25,0.25)]">
        <a href="/" className="flex items-center rounded-lg" aria-label="LandHorizon home">
          <Logo className="text-[1.15rem] text-forest" gap="gap-6" />
        </a>
        <a href="/" className="inline-flex h-11 items-center gap-2 rounded-lg px-4 font-medium text-ink-soft transition-colors hover:text-forest">
          <ArrowLeft weight="bold" className="size-4" aria-hidden="true" />
          Back to home
        </a>
      </header>

      <main className="grid flex-1 place-items-center py-10">
        <div className="lh-in w-[min(30rem,100%)] rounded-xl bg-paper px-7 pb-8 pt-9 shadow-[0_40px_80px_-30px_rgba(8,32,25,0.45),0_0_0_1px_rgba(13,46,35,0.08)] sm:px-10 sm:pt-11">
          <h1 className="font-display text-[2rem] leading-[1.05]">{user ? 'You are logged in' : 'Log in'}</h1>
          <p className="mt-4 leading-relaxed text-ink-soft">
            {user ? (
              <>
                As <span className="font-medium text-forest">{user}</span>. Your saved reports are on the plot page.
              </>
            ) : (
              'See the plot reports you saved. For now this is one demo account; real accounts come later.'
            )}
          </p>
          <div className="dots-x mt-7 text-forest/30" aria-hidden="true" />

          {user ? (
            <div className="mt-7 flex flex-wrap items-center gap-3">
              <LimeButton href={REPORTS}>Open my reports</LimeButton>
              <button type="button" onClick={() => (logOut(), setUser(null))} className="h-12 cursor-pointer rounded-lg px-4 font-medium text-ink-soft hover:text-forest">
                Log out
              </button>
            </div>
          ) : (
            <form onSubmit={submit} className="mt-7 space-y-4">
              <label className="block">
                <span className={label}>Email</span>
                <input name="email" type="email" required autoComplete="username" className={field} />
              </label>
              <label className="block">
                <span className={label}>Password</span>
                <span className="relative block">
                  <input name="password" type={show ? 'text' : 'password'} required autoComplete="current-password" className={`${field} pr-12`} />
                  <button
                    type="button"
                    onClick={() => setShow(!show)}
                    aria-label={show ? 'Hide password' : 'Show password'}
                    className="absolute right-1 top-1 grid size-10 cursor-pointer place-items-center rounded-md text-ink-soft hover:text-forest"
                  >
                    {show ? <EyeSlash weight="bold" className="size-[18px]" /> : <Eye weight="bold" className="size-[18px]" />}
                  </button>
                </span>
              </label>
              <p aria-live="polite" className="min-h-[1.5rem] text-[0.9375rem] text-[#7a1a14]">{error}</p>
              <LimeButton busy={busy}>{busy ? 'Checking…' : 'Log in'}</LimeButton>
              <p className="pt-2 text-[0.9375rem] text-ink-soft">
                Don't have an account yet?{' '}
                <button
                  type="button"
                  onClick={() => setSignup(true)}
                  aria-controls="signup-note"
                  className="cursor-pointer font-medium text-green-mid underline underline-offset-2 hover:text-forest"
                >
                  Create one
                </button>
              </p>
              {/* Always in the page, so screen readers announce the note when it fills in */}
              <p id="signup-note" role="status" className={signup ? 'rounded-[4px] border border-lime-deep/60 bg-lime/20 px-4 py-3 text-[0.9375rem] leading-snug' : 'sr-only'}>
                {signup && 'This is a demo version. Sign-up is not available yet.'}
              </p>
            </form>
          )}
        </div>
      </main>
    </div>
  )
}

/** The question form's lime Send button, as a submit button or a link */
function LimeButton({ href, busy, children }: { href?: string; busy?: boolean; children: React.ReactNode }) {
  const cls =
    'group inline-flex h-12 cursor-pointer items-center gap-3 rounded-lg border border-lime bg-lime pl-5 pr-1 font-medium text-forest-deep transition-[background-color,transform] duration-200 ease-(--ease-out-quart) hover:bg-[#d2fa66] active:scale-[0.98] disabled:cursor-wait disabled:opacity-70'
  const tile = (
    <span className="grid size-10 place-items-center rounded-[5px] bg-forest-deep text-lime" aria-hidden="true">
      <ArrowUpRight weight="bold" className="size-4 transition-transform duration-300 ease-(--ease-out-expo) group-hover:rotate-45" />
    </span>
  )
  return href ? (
    <a href={href} className={cls}>{children}{tile}</a>
  ) : (
    <button type="submit" disabled={busy} className={cls}>{children}{tile}</button>
  )
}
