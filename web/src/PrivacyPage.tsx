import type { ReactNode } from 'react'
import { ArrowLeft } from '@phosphor-icons/react'
import { Logo } from './components/Logo'

// TODO before merging: the lead decides who is named as responsible, and the contact email
const RESPONSIBLE = '[name to be confirmed]'
const EMAIL = '[contact email to be confirmed]'

const RECIPIENTS = [
  ['Vercel', 'Hosts this website (United States).'],
  ['Microsoft Azure', 'Runs the API that answers a check (West Europe).'],
  ['Esri', 'Satellite map tiles (United States). Your browser asks Esri for the tiles of the area you look at.'],
  ['OpenFreeMap', 'Street map tiles, only if you switch to the street map.'],
  ['OpenStreetMap (Nominatim)', 'The middle of a checked plot is sent to look up the village name shown in the report.'],
  ['Fontshare', 'The fonts of this website.'],
] as const

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="mt-9">
      <h2 className="font-sans text-[1.25rem] font-medium tracking-normal">{title}</h2>
      <div className="mt-3 space-y-3 leading-relaxed text-ink-soft">{children}</div>
    </section>
  )
}

export function PrivacyPage() {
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

      <main className="mx-auto w-[min(44rem,100%)] flex-1 py-12">
        <h1 className="font-display text-[2.5rem] leading-[1.05]">Privacy</h1>
        <p className="mt-4 leading-relaxed text-ink-soft">
          LandHorizon is a free demo made for a student masterclass. It has no real accounts and no analytics cookies. This page
          says what happens to your data.
        </p>

        <Section title="Who is responsible">
          <p>
            {RESPONSIBLE}, the LandHorizon team, Romania. Contact: {EMAIL}.
          </p>
        </Section>

        <Section title="What is collected">
          <ul className="list-disc space-y-2 pl-5">
            <li>
              <span className="font-medium text-forest">Your IP address.</span> It appears in the server logs of the API (Azure
              virtual machine) and is processed by Vercel, which serves this website.
            </li>
            <li>
              <span className="font-medium text-forest">The plot you draw.</span> It is sent to the API to answer your request. The
              API does not store it.
            </li>
            <li>
              <span className="font-medium text-forest">Saved reports, recent plots and the demo login</span> stay in your own
              browser (local storage). We never receive them. Clearing your browser data deletes them.
            </li>
            <li>
              <span className="font-medium text-forest">Page speed measurements.</span> Vercel Speed Insights measures how fast the
              pages load. It sets no cookies.
            </li>
          </ul>
        </Section>

        <Section title="Who else receives data">
          <p>Your browser or our servers contact these services when you use the site:</p>
          <ul className="space-y-2">
            {RECIPIENTS.map(([name, what]) => (
              <li key={name}>
                <span className="font-medium text-forest">{name}.</span> {what}
              </li>
            ))}
          </ul>
        </Section>

        <Section title="How long logs are kept">
          <p>
            The API's logs rotate: 3 files of 10 MB per service. Old lines are deleted when a file is rotated out, or when the
            server is removed. Vercel keeps its own logs under its terms.
          </p>
        </Section>

        <Section title="Cookies">
          <p>
            We set no cookies and run no analytics, so there is no cookie banner. The browser storage above holds only what your own
            actions need (your saved reports and demo login).
          </p>
        </Section>

        <Section title="Your rights">
          <p>
            Under the GDPR you can ask to see, correct or delete the personal data we hold about you, object to its use, and
            complain to the Romanian data protection authority, ANSPDCP (<a href="https://www.dataprotection.ro" className="underline underline-offset-2 hover:text-forest">dataprotection.ro</a>).
            Write to {EMAIL}.
          </p>
        </Section>

        <p className="mt-10 text-[0.875rem] text-ink-mute">
          This page describes a free, non-commercial demo. It is not legal advice.
        </p>
      </main>
    </div>
  )
}
