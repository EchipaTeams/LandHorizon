import { Logo } from '../components/Logo'
import type { Report } from '../lib/account'
import { AnswerCard, AnswerVisual, DISCLAIMER, OverallVerdict } from './Answers'
import { LocationPrint, type Limits } from './Location'
import { SolarPrint } from './Solar'
import { longDate } from './ui'

const h2 = 'font-sans text-[0.8125rem] font-semibold tracking-normal text-forest'

/** The PDF: one A4 page, shown only when printing. Its words are in sheet.ts, in Romanian and English */
export function PrintSheet({ image, report, lang, reference }: { image: string; report: Report; lang: Lang; reference: string }) {
  const s = sheet(report, lang, reference)
  return (
    <div lang={lang} className="hidden bg-white text-[0.6875rem] leading-snug text-forest [print-color-adjust:exact] print:block">
      <header className="flex items-center justify-between border-b border-forest/15 pb-2">
        <Logo className="text-[0.95rem] text-forest" gap="gap-4" />
        <p className="text-[0.75rem] text-ink-soft">{s.header}</p>
      </header>
      {report.mock && <p className="mt-2 rounded bg-[#b3261e] px-3 py-1.5 text-[0.8125rem] font-semibold text-white">{s.mock}</p>}
      <h1 className="mt-2.5 text-[1.5rem] leading-tight">{s.title}</h1>
      <p className="mt-1 text-[0.75rem] font-medium">{s.notOfficial}</p>

      <div className="mt-2.5 grid grid-cols-[54mm_1fr] gap-4">
        <figure className="break-inside-avoid">
          {/* Square like the map snapshot, so the plot is never cropped */}
          <img id="print-map" src={image} alt={s.alt} className="aspect-square w-full rounded-md object-cover" />
          <figcaption className="mt-1 text-[0.5625rem] text-ink-mute">{s.caption}</figcaption>
        </figure>
        <div>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5">
            {[...s.id, ...s.subject].map(([k, v]) => (
              <div key={k} className="contents">
                <dt className="text-ink-soft">{k}</dt>
                <dd className="tabular font-medium">{v}</dd>
              </div>
            ))}
          </dl>
          <h2 className={`${h2} mt-2.5`}>{s.cornersTitle}</h2>
          <table className="tabular mt-1 w-full text-left text-[0.625rem]">
            <thead>
              <tr className="border-b border-forest/25 text-ink-soft">{s.cornersHead.map((h) => <th key={h} className="py-0.5 pr-2 font-medium">{h}</th>)}</tr>
            </thead>
            <tbody>
              {s.corners.map((row) => (
                <tr key={row[0]} className="border-b border-forest/10">{row.map((c, i) => <td key={i} className="py-px pr-2">{c}</td>)}</tr>
              ))}
            </tbody>
          </table>
          <p className="mt-1 text-[0.5625rem] text-ink-mute">{s.cornersNote}</p>
        </div>
      </div>

      <h2 className={`${h2} mt-3 border-b border-forest/25 pb-1`}>{s.findingsTitle}</h2>
      {s.findings.map((f) => <Row key={f.topic} f={f} levelLabel={s.levelLabel} />)}
      {s.findings.some((f) => f.level) && <p className="mt-1 text-[0.5625rem] text-ink-mute">{s.levelNote}</p>}

      <div className="mt-2.5 grid grid-cols-[2.6fr_1fr] gap-5">
        <section>
          <h2 className={h2}>{s.requestsTitle}</h2>
          <ol className="mt-1 list-decimal pl-4">{s.requests.map((r) => <li key={r}>{r}</li>)}</ol>
        </section>
        <section>
          <h2 className={h2}>{s.surveyorTitle}</h2>
          <p className="mt-1 text-[0.625rem]">{s.surveyor}</p>
        </section>
      </div>
      {data.location && <LocationPrint loc={data.location} track={track} limits={limits} />}
      {track === 'solar' && data.solar && <SolarPrint s={data.solar} />}
      <footer className="mt-3 border-t border-forest/15 pt-2 text-[0.5625rem] leading-relaxed text-ink-mute">
        <span className="font-medium text-forest">{DISCLAIMER}</span> Unknown means the satellites could not measure it
        here. Contains modified Copernicus Sentinel data and Copernicus Emergency Management Service information (GFM);
        EGMS © European Union, Copernicus Land Monitoring Service, modified; © ESA WorldCover project 2021 (CC BY 4.0);
        Copernicus DEM © DLR e.V., Airbus Defence and Space GmbH, provided under COPERNICUS by the EU and ESA; ©
        OpenStreetMap contributors. Not endorsed by the EU or Copernicus.
      </footer>
    </div>
  )
}

function Row({ f, levelLabel }: { f: Finding; levelLabel: string }) {
  return (
    <section className="grid break-inside-avoid grid-cols-[48mm_1fr] gap-4 border-b border-forest/10 py-1">
      <div>
        <h3 className="font-sans text-[0.6875rem] font-medium tracking-normal text-ink-soft">{f.topic}</h3>
        <p className="mt-0.5 text-[0.875rem] font-semibold leading-tight">{f.value}</p>
        {f.level && <p className="mt-1">{levelLabel}: <span className="font-semibold">{f.level}</span></p>}
      </div>
      <div>
        {f.lines.map((l) => <p key={l} className="tabular">{l}</p>)}
        <p className="mt-0.5 text-[0.5625rem] text-ink-mute">{f.source}</p>
      </div>
    </section>
  )
}
