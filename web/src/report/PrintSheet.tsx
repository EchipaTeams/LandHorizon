import { Logo } from '../components/Logo'
import { ANSWERS, formatHa, periods, statusOf, summary, type Track } from '../api/display'
import type { Report } from '../lib/account'
import { AnswerCard, AnswerVisual, DISCLAIMER, OverallVerdict } from './Answers'
import { LocationPrint, type Limits } from './Location'
import { SolarPrint } from './Solar'
import { longDate } from './ui'

/** The PDF: one A4 page, shown only when printing (Felt's print layout: logo, map, legend, sources) */
export function PrintSheet({ image, report, track, limits }: { image: string; report: Report; track: Track | null; limits: Limits }) {
  const { plot, data, place, mock } = report
  const corners = plot.coordinates[0].slice(0, -1).map(([lon, lat]) => `${lat.toFixed(6)}, ${lon.toFixed(6)}`)
  return (
    <div className="hidden bg-white text-forest [print-color-adjust:exact] print:block">
      <header className="flex items-center justify-between border-b border-forest/15 pb-3">
        <Logo className="text-[0.95rem] text-forest" gap="gap-4" />
        <p className="text-[0.75rem] text-ink-soft">Plot report · {longDate(report.at)}</p>
      </header>
      {mock && (
        <p className="mt-3 rounded bg-[#b3261e] px-3 py-1.5 text-[0.8125rem] font-semibold text-white">
          MOCK DATA: not a real answer. This report was made in developer mock mode.
        </p>
      )}
      <div className="mt-3 grid grid-cols-[56mm_1fr] gap-5">
        <figure className="break-inside-avoid">
          {/* Square like the map snapshot, so the plot is never cropped */}
          <img id="print-map" src={image} alt="Satellite image of the plot with its outline in lime" className="aspect-square w-full rounded-md object-cover" />
          <figcaption className="mt-1 text-[0.625rem] text-ink-mute">
            Plot outline in lime. Imagery: Esri, Maxar, Earthstar Geographics (Powered by Esri).
          </figcaption>
        </figure>
        <div>
          <h1 className="text-[1.75rem] leading-tight">Plot report</h1>
          <p className="mt-1 text-[0.875rem] text-ink-soft">
            A plot of <span className="tabular font-medium text-forest">{formatHa(data.plot.area_ha)}</span> {place ? `near ${place}` : 'in the Galați pilot area'}.
          </p>
          <p className="mt-4 text-[0.9375rem] leading-relaxed">{summary(data)}</p>
          <p className="mt-2 text-[0.75rem] font-medium text-green-mid">{periods(data)}</p>
          <OverallVerdict d={data} className="mt-3 !text-[0.75rem]" />
          <p className="tabular mt-3 text-[0.625rem] leading-relaxed text-ink-soft">
            <span className="font-sans font-medium text-forest">Plot corner (lat, lon, WGS84):</span> {corners[0]}
            {/* Circles and freehand shapes have dozens of corners: one is enough, the PDF must stay one page */}
            {corners.length > 1 && ` and ${corners.length - 1} more`}
          </p>
        </div>
      </div>
      <div className="mt-2 grid grid-cols-[1.5fr_1fr_1fr] gap-2.5 text-[0.75rem] [&_article]:!p-3 [&_article]:!shadow-none [&_article]:border [&_article]:border-forest/15 [&_h2]:!text-[0.8125rem] [&_li]:!text-[0.6875rem] [&_p.font-display]:!text-[1.125rem]">
        {ANSWERS.map(({ id, title, of }) => (
          <AnswerCard key={id} title={title} a={of(data)} status={statusOf(id, data, of(data))} visual={<AnswerVisual id={id} d={data} />} />
        ))}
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
