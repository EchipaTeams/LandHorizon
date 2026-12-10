import { capacity, upper, type Solar } from '../api/display'
import { Fold } from './Bits'

/** What a solar buyer must still ask: said every time, whatever the verdict. Wording: the law points need Miriam's OK */
const ASK = [
  ['Soil class.', 'Outside built-up areas, solar parks may only go on farmland of class III, IV or V. Ask the county soil office (OSPA).'],
  ['Room on the grid.', "Ask the grid operator if it can take your power. Most 20 kV lines are missing from our map, so one may be closer than the line we show. Some mapped lines have no voltage recorded: check that yours is 110 kV or more."],
  ['Protected areas and shade.', 'Check the Natura 2000 map, and look for trees or buildings on the plot and to its south.'],
] as const

/** The solar shelf's detail: why, how much fits, and what the report can't answer */
export function SolarBody({ s }: { s: Solar }) {
  return (
    <>
      <ul className="mt-3 space-y-1 text-[0.9375rem] leading-snug text-forest">
        {s.verdict.reasons.map((r) => <li key={r}>{upper(r)}.</li>)}
        <li>{capacity(s)}.</li>
      </ul>
      <h3 className="mt-4 font-sans text-[0.875rem] font-medium tracking-normal">What we can't check</h3>
      <ul className="mt-1.5 space-y-1.5 text-[0.8125rem] leading-relaxed text-ink-soft">
        {ASK.map(([what, how]) => <li key={what}><span className="font-medium text-forest">{what}</span> {how}</li>)}
      </ul>
      <Fold label="How we know">
        <ul className="space-y-1.5 text-[0.8125rem] leading-relaxed text-ink-mute">
          <li>Flat land, or a gentle slope facing south, is the easiest to build on. A slope of 10% rises 10 m over 100 m.</li>
          <li>Trees and buildings count as ground in this elevation model, so they can read as slope.</li>
          <li>The 10% limit is our own starting value, not an official one.</li>
          <li>The area assumes 1 to 2 ha per MWp, the range in the World Bank Group's guide for developers (IFC, 2015).</li>
          <li>Sunshine hardly differs inside the pilot area: about 1,250 to 1,300 kWh a year per kWp of panels (PVGIS).</li>
        </ul>
        <span aria-hidden="true" className="dots-x mt-3 block text-green-mid/35" />
        <p className="mt-2 text-[0.75rem] text-ink-mute">Slope from the Copernicus 30 m elevation model</p>
      </Fold>
    </>
  )
}

/** The PDF's solar lines, under the location strip: short, so the sheet stays one A4 page */
export function SolarPrint({ s }: { s: Solar }) {
  return (
    <section className="mt-1.5 break-inside-avoid text-[0.6875rem] leading-snug text-ink-soft">
      <span className="font-medium text-forest">Land for solar: {{ flagged: 'Flagged', not_flagged: 'Not flagged', incomplete: 'Unknown' }[s.verdict.status]}.</span>{' '}
      {s.verdict.reasons.map((r) => `${upper(r)}. `)}
      {capacity(s)}. Not checked: soil class (ask OSPA), room on the grid, the line's voltage where our map has none, protected areas, shade.
    </section>
  )
}
