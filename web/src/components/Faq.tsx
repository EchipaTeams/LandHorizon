import { CaretDown } from '@phosphor-icons/react'
import { Button } from './Button'
import { QuestionButton } from './QuestionDialog'

const FAQ = [
  {
    q: 'Do I need to know anything about satellites?',
    a: 'No. You outline the plot on a map and read four plain answers. The technical detail is there if you want it, but you never need it to understand the result.',
  },
  {
    q: 'Which areas do you cover?',
    a: 'All of Romania. The satellite records cover the whole country, so any plot you can outline on the map can be checked.',
  },
  {
    q: 'Where does the data come from?',
    a: "From Copernicus, the European Union's Earth observation programme: Sentinel-1 radar, the European Ground Motion Service (EGMS) and the Copernicus elevation model. Every answer in the report names its source and dates.",
  },
  {
    q: 'How accurate is it?',
    a: 'Satellites measure from far away, so some places give clearer signals than others. Open fields and built-up ground read well; dense forest and steep slopes are harder. We show the records behind each answer so you can judge them yourself.',
  },
  {
    q: 'Does it replace a geotechnical study?',
    a: 'No. LandHorizon helps you decide early, before you spend money on a plot. If you go ahead and build, you will still need a proper study and survey on site.',
  },
  {
    q: 'Can I check several plots?',
    a: 'Yes. Check each plot you are considering: every one gets its own report. If a plot is flagged, LandHorizon suggests similar plots nearby to check next.',
  },
  {
    q: 'Can I keep and share the report?',
    a: 'Yes. Every report can be saved as a PDF to send to your partners, a bank or a design team. With an account, your reports stay in one place.',
  },
]

export function Faq() {
  return (
    <section id="faq" aria-labelledby="faq-title" className="px-5 py-20 sm:px-8 sm:py-28 lg:px-12 lg:py-36">
      <div className="mx-auto grid max-w-[1240px] gap-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-20">
        <div className="lg:sticky lg:top-32 lg:self-start">
          <h2 id="faq-title" className="text-[clamp(2.25rem,4.6vw,3.75rem)] leading-[1.04] text-forest">
            Questions before you start
          </h2>
          <p className="mt-6 max-w-[26rem] text-lg leading-relaxed text-ink-soft">
            If your question is not here, the quickest answer is a report on a plot you know.
          </p>
          {/* Phones: both buttons on one line, a size smaller (48 px, 15 px text; 14 px below 380 px wide) */}
          <div className="mt-8 flex flex-wrap items-center gap-2 sm:gap-3">
            <Button href="/report" variant="forest" size="lg" className="max-sm:h-12 max-sm:gap-2 max-sm:pl-4 max-sm:text-[0.9375rem] max-sm:[&>span:last-child]:size-9 max-[380px]:gap-1.5! max-[380px]:pl-3.5! max-[380px]:text-[0.875rem]!">
              Get report
            </Button>
            <QuestionButton />
          </div>
        </div>

        <div className="border-t border-forest/15">
          {FAQ.map(({ q, a }) => (
            <details key={q} className="faq group border-b border-forest/15">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-6 py-6 text-left text-[1.1875rem] font-medium text-forest transition-colors hover:text-green-mid [&::-webkit-details-marker]:hidden">
                {q}
                <span className="grid size-9 shrink-0 place-items-center rounded-full border border-forest/20 transition-[transform,background-color,border-color] duration-300 ease-(--ease-out-expo) group-open:rotate-180 group-open:border-forest/40 group-open:bg-cream-soft">
                  <CaretDown weight="bold" className="size-4" aria-hidden="true" />
                </span>
              </summary>
              <p className="max-w-[40rem] pb-7 pr-12 leading-relaxed text-ink-soft">{a}</p>
            </details>
          ))}
          {/* The same words as the report and the PDF (DISCLAIMER in report/Answers.tsx, on feat/legal-texts) */}
          <p className="mt-6 max-w-[40rem] text-[0.8125rem] leading-relaxed text-ink-mute">
            Informational demo, not professional advice, no guarantee. Not flagged doesn't mean safe. Check with the
            authorities or an expert before buying or building.
          </p>
        </div>
      </div>
    </section>
  )
}
