// Pure: every sentence on the PDF, in Romanian and English. The wording, its sources and what is still unconfirmed:
// docs/research/pdf-wording.md. Rules: dated, sourced, limited, never official-looking; unknown stays unknown; no
// "Flagged / Not flagged" on paper ("not flagged" reads as cleared); never "probabilitate" for the likelihood (Romanian
// flood maps use it for return periods).
import { centre, type Evidence, type Polygon } from '../api/display.ts'
import { stereo70 } from './stereo70.ts'

export type Lang = 'ro' | 'en'
export type Finding = { topic: string; value: string; level: string | null; lines: string[]; source: string }
type Plot = { at: string; plot: Polygon; data: Evidence; place: string | null }

const MAX_CORNERS = 6 // more (circles, freehand) would fill the page: the centre and a bounding box instead
const LEVEL = { low: ['Redusă', 'Low'], medium: ['Medie', 'Medium'], high: ['Ridicată', 'High'], unknown: ['Necunoscută', 'Unknown'] }

/** Metres, from the Stereo 70 corners */
export function perimeter(ring: number[][]): number {
  const p = ring.map(stereo70)
  return p.slice(1).reduce((s, [x, y], i) => s + Math.hypot(x - p[i][0], y - p[i][1]), 0)
}

/** The corners as drawn, or the centre and bounding box of a shape with too many: [label, lon, lat] */
export function corners(ring: number[][], lang: Lang): { boxed: boolean; rows: [string, number, number][] } {
  const pts = ring.slice(0, -1)
  if (pts.length <= MAX_CORNERS) return { boxed: false, rows: pts.map(([x, y], i) => [String(i + 1), x, y]) }
  const [xs, ys] = [pts.map((p) => p[0]), pts.map((p) => p[1])]
  const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const west = lang === 'ro' ? 'V' : 'W'
  return { boxed: true, rows: [[lang === 'ro' ? 'Centru' : 'Centre', ...centre(ring)], [`N${west}`, w, n], ['NE', e, n], ['SE', e, s], [`S${west}`, w, s]] }
}

export function sheet({ at, plot, data, place }: Plot, lang: Lang, ref: string) {
  const t = (ro: string, en: string) => (lang === 'ro' ? ro : en)
  const locale = t('ro-RO', 'en-GB')
  const num = (x: number, digits = 1) => x.toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })
  const pct = (x: number) => (x > 0 && x < 0.005 ? '<1%' : `${Math.round(x * 100)}%`)
  // Romanian puts "de" before the noun from 20 up: 12 treceri, 212 treceri, 245 de treceri
  const count = (n: number, ro: [string, string], en: [string, string]) =>
    lang === 'en' ? `${n} ${en[n === 1 ? 0 : 1]}` : `${n} ${n !== 1 && (n % 100 >= 20 || n % 100 === 0) ? 'de ' : ''}${ro[n === 1 ? 0 : 1]}`
  const date = (iso: string, o: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short', year: 'numeric' }) => new Date(`${iso}T00:00:00Z`).toLocaleDateString(locale, { ...o, timeZone: 'UTC' })
  const { flood: f, terrain, ground: g, likelihood } = data
  const unknown = t('Necunoscut', 'Unknown')
  const level = (l: keyof typeof LEVEL | undefined) => (l ? t(LEVEL[l][0], LEVEL[l][1]) : null) // none in reports saved before 10 Dec 2026
  const period = `${date(f.period_start)} – ${date(f.period_end)}`
  const lowGround = data.overall?.terrain.status === 'flagged' // the API's own limit, never a second copy here
  const height = terrain.status === 'unknown' ? null : terrain.hand_m
  const speed = g.status === 'unknown' ? null : g.velocity_mm_yr
  const floodKnown = f.status === 'measured' && f.flooded_fraction != null
  const wet = floodKnown && f.flood_dates.length > 0

  // Every flood date, grouped by year: the one thing here that an authority can check. * = half or more on cropland.
  const years = new Map<string, string[]>()
  f.flood_dates.forEach((d, i) => {
    const y = d.slice(0, 4)
    years.set(y, [...(years.get(y) ?? []), date(d, { day: 'numeric', month: 'short' }) + ((f.cropland_share[i] ?? 0) >= 0.5 ? '*' : '')])
  })
  const span = Number(f.period_end.slice(0, 4)) - Number(f.period_start.slice(0, 4)) + 1
  const starred = f.cropland_share.some((s) => (s ?? 0) >= 0.5)
  const lake = f.water_fraction ? [t(
    `${pct(f.water_fraction)} din contur este lac sau râu permanent, unde inundațiile nu se măsoară.`,
    `${pct(f.water_fraction)} of the outline is a permanent lake or river, where floods aren't measured.`)] : []

  const flood: Finding = {
    topic: t('Istoric al inundațiilor', 'Flood history'),
    level: level(likelihood?.flood.level),
    source: t(`Radar Sentinel-1, Copernicus GFM, ${period}`, `Sentinel-1 radar, Copernicus GFM, ${period}`),
    ...(!floodKnown
      ? { value: unknown, lines: [
          t(`Sateliții au putut evalua doar ${num(f.observed_fraction * 100)}% din contur, sub jumătate.`, `The satellites could judge only ${num(f.observed_fraction * 100)}% of the outline, less than half.`),
          t('Necunoscut nu înseamnă „redus” și nici „fără inundații”.', 'Unknown does not mean "low" or "no floods".'), ...lake] }
      : { value: wet
            ? t(`Apă observată la ${count(f.flood_dates.length, ['dată', 'date'], ['', ''])}`, `Water seen on ${count(f.flood_dates.length, ['', ''], ['date', 'dates'])}`)
            : t('Nicio dată cu apă pe 5% sau mai mult din contur', 'No date with water on 5% or more of the outline'),
          lines: [
            ...(wet ? [[...years].map(([y, ds]) => `${y}: ${ds.join(', ')}`).join('; ')] : []),
            ...(wet && starred ? [t('* Cel puțin jumătate din suprafața cu apă era teren arabil, unde radarul poate da alarme false.', '* At least half of the wet area was cropland, where the radar can give false alarms.')] : []),
            (wet ? t(`În ${years.size} din ${span} ani calendaristici. `, `In ${years.size} of ${span} calendar years. `) : '') +
              t(`Cel puțin o dată sub apă: ${pct(f.flooded_fraction!)} din partea observată. ${count(f.n_passes, ['trecere', 'treceri'], ['', ''])} ale satelitului, ${pct(f.observed_fraction)} din contur observat. Se văd doar zilele în care a trecut satelitul; pot exista și alte inundații.`,
                `Under water at least once: ${pct(f.flooded_fraction!)} of the part observed. ${count(f.n_passes, ['', ''], ['satellite pass', 'satellite passes'])}, ${pct(f.observed_fraction)} of the outline observed. Only days with a satellite pass are seen; other floods may have happened.`),
            ...lake] }),
  }
  const relief: Finding = {
    topic: t('Înălțime deasupra celui mai apropiat curs de apă sau canal', 'Height above the nearest stream or drainage channel'),
    level: null,
    source: 'Copernicus DEM GLO-30 (HAND)',
    value: height == null ? unknown : `${num(height)} m`,
    lines: height == null
      ? [t('Nu există date de relief pe cea mai mare parte a conturului.', 'There is no elevation data under most of the outline.')]
      : [...(lowGround ? [t('Teren jos față de cursurile de apă: o inundație mai mare decât cele înregistrate îl poate atinge.', 'Low ground next to the streams: a flood larger than those on record could reach it.')] : []),
         t('Valoare mediană dintr-un model de 30 m. Nu este o cotă măsurată și nici altitudine față de nivelul mării.', 'Median from a 30 m model. Not a surveyed level and not a height above sea level.')],
  }
  const motion: Finding = {
    topic: t('Mișcarea verticală a terenului', 'Vertical ground movement'),
    level: level(likelihood?.ground.level),
    source: `Copernicus EGMS, ${g.release}`,
    value: speed == null ? unknown : `${speed > 0 ? '+' : speed < 0 ? '−' : ''}${num(Math.abs(speed))} ${t('mm/an', 'mm/year')}${speed < 0 ? t(' (coborâre)', ' (sinking)') : speed > 0 ? t(' (ridicare)', ' (rising)') : ''}`,
    lines: speed == null
      ? [t('Nu există suficiente măsurători în interiorul conturului, lucru frecvent pe terenuri agricole. Necunoscut nu înseamnă „stabil”.', 'There are not enough measurements inside the outline, which is common on fields. Unknown does not mean "stable".')]
      : [t(`Mediană din ${count(g.n_cells, ['pătrat măsurat', 'pătrate măsurate'], ['', ''])} de 100 m. Radarul măsoară doar suprafața; nu înlocuiește un studiu geotehnic.`,
           `Median of ${count(g.n_cells, ['', ''], ['measured 100 m square', 'measured 100 m squares'])}. Radar measures the surface only; it does not replace a geotechnical study.`)],
  }

  const requests = [
    t('De la vânzător: numărul cadastral și un extras de carte funciară actualizat.', 'From the seller: the cadastral number and an up-to-date land-book extract (extras de carte funciară).'),
    t('De la un topograf autorizat ANCPI: limitele și suprafața, verificate pe teren înainte de semnare.', 'From a surveyor authorised by ANCPI: the boundaries and area, checked on site before you sign.'),
    t('De la primărie, dacă vreți să construiți: certificatul de urbanism, care arată ce avize sunt necesare.', 'From the town hall, if you want to build: the urbanism certificate (certificat de urbanism), which lists the approvals needed.'),
    ...(wet || lowGround || !floodKnown || height == null ? [
      t('De la Apele Române: dacă parcela este în zonă inundabilă, după hărțile oficiale de hazard și risc la inundații.', 'From the water authority (Apele Române): whether the plot is in a flood-prone zone on the official flood hazard and risk maps.') +
      (wet ? t(' Întrebați și vânzătorul despre datele de mai sus.', ' Ask the seller about the dates above too.') : t(' Întrebați și vecinii despre inundații.', ' Ask the neighbours about floods too.'))] : []),
    t('De la un specialist, înainte de proiectare: un studiu geotehnic.', 'From a specialist, before any design: a geotechnical study.') +
      (speed == null ? t(' Mișcarea terenului nu a putut fi măsurată aici.', ' Ground movement could not be measured here.') : ''),
    t('De la notar, dacă terenul este agricol, în extravilan: procedura specială de vânzare (Legea nr. 17/2014).', 'From the notary, if it is farmland outside the built-up area (extravilan): the special sale procedure (Law 17/2014).'),
  ]

  // One line: a name only where it helps to find the place
  const near = (kind: string, ro: string, en: string) => {
    const n = data.location?.nearest.find((x) => x.kind === kind)
    if (!n) return []
    const km = n.distance_km == null ? t(`peste ${data.location.search_km} km sau necartografiat`, `over ${data.location.search_km} km or not mapped`) : `${num(n.distance_km)} km`
    return [`${t(ro, en)}${n.name && (kind === 'town' || kind === 'settlement') ? ` (${n.name})` : ''} ${km}`]
  }
  // The same village as in the line below; the looked-up place name can be another one, so it is only the fallback
  const village = data.location?.nearest.find((x) => x.kind === 'settlement' && x.name && x.distance_km != null)
  const where = village ? t(`la ${num(village.distance_km!)} km de ${village.name}`, `${num(village.distance_km!)} km from ${village.name}`)
    : place ? t(`lângă ${place}`, `near ${place}`) : t('zona-pilot Galați', 'Galați pilot area')
  const { boxed, rows } = corners(plot.coordinates[0], lang)
  return {
    ref,
    header: t('Fișă informativă din date satelitare', 'Information sheet from satellite data'),
    title: t('Fișa informativă a parcelei', 'Plot information sheet'),
    notOfficial: t('Nu este un document oficial. Conturul este desenat manual: nu este o limită cadastrală și nu are număr cadastral.', 'Not an official document. The outline is drawn by hand: it is not a cadastral boundary and has no cadastral number.'),
    mock: t('DATE FICTIVE: nu este un răspuns real. Fișă făcută în modul de test al dezvoltatorilor.', 'MOCK DATA: not a real answer. This sheet was made in developer mock mode.'),
    id: [
      [t('Referință', 'Reference'), ref],
      [t('Data și ora', 'Date and time'), new Date(at).toLocaleString(locale, { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Bucharest' }) + t(' (ora României)', ' (Romanian time)')],
    ],
    subject: [
      [t('Localizare', 'Location'), where],
      [t('Suprafața conturului', 'Area of the outline'), `≈ ${num(data.plot.area_ha, 2)} ha (${Math.round(data.plot.area_ha * 10_000).toLocaleString(locale)} m²)`],
      [t('Perimetrul conturului', 'Perimeter of the outline'), `≈ ${Math.round(perimeter(plot.coordinates[0])).toLocaleString(locale)} m`],
    ],
    caption: t('Conturul parcelei, în verde deschis. Imagine: Esri, Maxar, Earthstar Geographics (Powered by Esri).', 'Plot outline in lime. Imagery: Esri, Maxar, Earthstar Geographics (Powered by Esri).'),
    alt: t('Imagine din satelit cu parcela și conturul ei', 'Satellite image of the plot with its outline'),
    cornersTitle: boxed ? t('Centrul și dreptunghiul care încadrează conturul', 'Centre and bounding box of the outline') : t('Colțurile conturului', 'Corners of the outline'),
    cornersHead: [boxed ? t('Punct', 'Point') : t('Colț', 'Corner'), t('X nord (m)', 'X north (m)'), t('Y est (m)', 'Y east (m)'), t('Latitudine', 'Latitude'), t('Longitudine', 'Longitude')],
    corners: rows.map(([label, lon, lat]) => [label, ...stereo70([lon, lat]).map((v) => v.toFixed(0)), lat.toFixed(6), lon.toFixed(6)]),
    cornersNote: t('X, Y în Stereo 70 (EPSG:3844), convertite din WGS 84: aproximative, cu erori posibile de câțiva metri, nemăsurate pe teren.', 'X, Y in Stereo 70 (EPSG:3844), converted from WGS 84: approximate, errors of several metres possible, not measured on site.'),
    findingsTitle: t('Ce arată datele înregistrate', 'What the recorded data shows'),
    levelLabel: t('Posibilitate de repetare', 'Likelihood it happens again'),
    levelNote: t('Posibilitatea de repetare (redusă, medie, ridicată) ține cont doar de datele înregistrate, după praguri alese de LandHorizon. Nu este o prognoză și nu încadrează parcela într-o zonă inundabilă.', "The likelihood (low, medium, high) counts only what was recorded, with limits chosen by LandHorizon. It is not a forecast and doesn't place the plot in an official flood zone."),
    findings: [flood, relief, motion],
    requestsTitle: t('Ce să cereți înainte de cumpărare', 'What to ask for before you buy'),
    requests,
    surveyorTitle: t('Pentru topograf', 'For the surveyor'),
    surveyor: t('Coordonatele ajută doar la găsirea parcelei; nu le folosiți la măsurători sau la trasarea limitelor. Cereți proprietarului numărul cadastral și extrasul de carte funciară.', 'The coordinates only help to find the plot; do not use them for measuring or setting out boundaries. Ask the owner for the cadastral number and the land-book extract.') +
      (wet || lowGround ? t(' De știut înainte de deplasare: ', ' Before you go: ') + [...(wet ? [t('s-a observat apă pe parcelă', 'water has been seen on the plot')] : []), ...(lowGround ? [t('terenul este jos față de cursurile de apă', 'the ground is low next to the streams')] : [])].join(t(' și ', ' and ')) + '.' : ''),
    location: data.location ? t('În apropiere, în linie dreaptă: ', 'Nearby, in a straight line: ') +
      [near('town', 'oraș', 'town'), near('settlement', 'localitate', 'village'), near('main_road', 'drum principal', 'main road'), near('railway', 'cale ferată', 'railway'), near('power_line', 'linie electrică', 'power line')].flat().join(' · ') + '.' : null,
    limitsTitle: t('Limite', 'Limits'),
    limits: t('Fișă demonstrativă cu scop informativ, generată automat din date publice, fără nicio garanție. Nu este consultanță profesională sau juridică, ridicare topografică ori studiu geotehnic și nu a fost verificată de o persoană autorizată. Nu s-a făcut nicio vizită pe teren. Un rezultat redus sau lipsă nu înseamnă că terenul este sigur. Verificați la autorități sau la un specialist înainte de a cumpăra sau construi.',
      "Informational demo, made automatically from public data, with no guarantee. It is not professional or legal advice, a land survey or a geotechnical study, and no authorised person has checked it. No site visit was made. A low or missing result doesn't mean the land is safe. Check with the authorities or an expert before buying or building."),
    sourcesTitle: t('Surse', 'Sources'),
    // The credit texts are the licences' own words: not translated
    sources: `Contains modified Copernicus Sentinel data and Copernicus Emergency Management Service information (GFM); EGMS © European Union, Copernicus Land Monitoring Service, modified; © ESA WorldCover project 2021 (CC BY 4.0); Copernicus DEM © DLR e.V., Airbus Defence and Space GmbH, provided under COPERNICUS by the EU and ESA; © OpenStreetMap contributors${data.location?.osm_date ? `, ${data.location.osm_date}` : ''}. Not endorsed by the EU or Copernicus.`,
  }
}
