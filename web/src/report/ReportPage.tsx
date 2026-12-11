import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { flushSync } from 'react-dom'
import { ArrowDown, ArrowLeft, Check as CheckIcon, FilePdf, LinkSimple, MapPin, Mountains, SignIn, SolarPanel, Waves } from '@phosphor-icons/react'
import { Logo } from '../components/Logo'
import { ANSWERS, areaHa, decodePlot, encodePlot, formatHa, insideArea, isTrack, isPolygon, LIMITS, MAX_HA, TRACKS, tooLarge, upper, type Track, type Polygon, type Square } from '../api/display'
import { getEvidence, getFloodMap, getSimilar, MOCK, placeName } from '../api/evidence'
import { currentUser, deleteReport, loadReports, logOut, read, saveReport, sha256, write, type Report, type SavedReport } from '../lib/account'
import { DRAW_ZOOM, PlotMap, type Layer, type PlotMapHandle, type Tool } from './PlotMap'
import { HINTS } from './hints'
import { MapTopBar, ToolRail, type Recent } from './Toolbar'
import { answerCard, ReportView, TAB_W, tabCols, tabLook, tabRow, type Browsing, type SimilarState } from './Answers'
import { FloodPlayer, type Floods } from './Floods'
import { ArrowButton } from './Buttons'
import { Help, MyReports, Samples, type Sample } from './Panels'
import { PrintSheet } from './PrintSheet'
import type { Lang } from './sheet'
import { TrackSwitch, type Limits } from './Location'
import { at, outlineBtn } from './ui'

// saved: opened from My reports (shows its date and "Check again") rather than just checked
type Check = { at: 'idle' } | { at: 'loading' } | { at: 'error'; message: string } | { at: 'done'; report: Report; saved: boolean }
type View = 'check' | 'samples' | 'help' | 'reports'

const samePlot = (a: Polygon, b: Polygon) => JSON.stringify(a.coordinates) === JSON.stringify(b.coordinates)
const NO_SQUARES: Square[] = [] // one array, so the map doesn't redraw on every render

const ZOOM_NOTICE = 'Zoom in until you can see your field, then draw. Searching a village takes you there.'

// "Recent plots": the last 10 checked plots, in this browser only. Anyone can edit localStorage, so each entry is checked.
const RECENT_KEY = 'landhorizon.recent'
function loadRecent(): Recent[] {
  const list = read<unknown>(RECENT_KEY, [])
  return Array.isArray(list) ? list.filter((r): r is Recent => isPolygon(r?.plot) && typeof r.ha === 'number' && typeof r.at === 'string') : []
}

// What the user will build (Location card): the last pick, in this browser only; nothing until they pick once.
// The landing's audience cards link to /report?use=residential|industrial|solar: that pick wins, and is remembered.
const TRACK_KEY = 'landhorizon.track'
const loadTrack = (): Track | null => {
  const linked = new URLSearchParams(location.search).get('use')
  if (isTrack(linked)) {
    write(TRACK_KEY, linked)
    return linked
  }
  const t = read<unknown>(TRACK_KEY, null)
  return isTrack(t) ? t : null
}

// The PDF's language, remembered in this browser; Romanian first: surveyors, notaries and town halls here work in it
const LANG_KEY = 'landhorizon.pdf-lang'
const LANGS: Record<Lang, string> = { ro: 'Română', en: 'English' }

/** The Location card's state, shared by step 3 and the report */
export type Use = { track: Track | null; limits: Limits; onTrack: (t: Track) => void; onLimits: (l: Limits) => void }

export function ReportPage() {
  const map = useRef<PlotMapHandle>(null)
  const panel = useRef<HTMLDivElement>(null)
  const running = useRef<AbortController | null>(null) // the check in flight, so Cancel can stop it
  const [tool, setTool] = useState<Tool | null>(null)
  const [plot, setPlot] = useState<Polygon | null>(null)
  const [check, setCheck] = useState<Check>({ at: 'idle' })
  // /login sends you to /report?view=reports
  const [view, setView] = useState<View>(new URLSearchParams(location.search).get('view') === 'reports' ? 'reports' : 'check')
  const [layer, setLayer] = useState<Layer>('satellite')
  const [samples, setSamples] = useState<Sample[]>([])
  const [recent, setRecent] = useState<Recent[]>(loadRecent)
  const [notice, setNotice] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const [steps, setSteps] = useState({ undo: false, redo: false })
  const [zoomedIn, setZoomedIn] = useState(false) // at field level: step 1 is done and drawing can start
  const [user, setUser] = useState(currentUser)
  const [reports, setReports] = useState(loadReports)
  const [print, setPrint] = useState<{ image: string; report: Report; reference: string } | null>(null)
  const [lang, setLang] = useState<Lang>(() => (read<unknown>(LANG_KEY, 'ro') === 'en' ? 'en' : 'ro'))
  const [track, setTrack] = useState(loadTrack)
  const [floods, setFloods] = useState<Floods>({ at: 'off' })
  const floodsReq = useRef<AbortController | null>(null)
  const [limits, setLimits] = useState<Limits>(LIMITS) // moved limits last until the page is left
  const use: Use = { track, limits, onLimits: setLimits, onTrack: (t) => (setTrack(t), write(TRACK_KEY, t)) }
  // Similar plots belong to the report they were asked for: any other report (a new check) shows none
  const [similar, setSimilar] = useState<{ for: Report; state: NonNullable<SimilarState> } | null>(null)
  const [hovered, setHovered] = useState<string | null>(null)
  // Browsing them: the report they were found for, and which square is open. It lasts while that square is the plot on
  // the map (its check running or done); drawing, editing or opening anything else ends it.
  const [browsing, setBrowsing] = useState<{ from: { report: Report; saved: boolean }; index: number } | null>(null)
  // The last finished report left for a new plot: "Back to previous plot" returns to it, with no new request
  const [previous, setPrevious] = useState<{ report: Report; saved: boolean } | null>(null)
  const report = check.at === 'done' ? check.report : null
  const found = browsing && similar?.for === browsing.from.report && similar.state.at === 'done' ? similar.state.squares : null
  const viewing = browsing && found && plot === found[browsing.index]?.polygon ? browsing : null
  const similarState = similar && similar.for === (viewing ? viewing.from.report : report) ? similar.state : null
  const squares = similarState?.at === 'done' ? similarState.squares : NO_SQUARES
  // The way back above the panel. A finished square's report has its own; a running, cancelled or failed one has only this.
  const back = viewing
    ? check.at !== 'done' && { label: 'Back to your plot', go: backToPlot }
    : previous && !(plot && samePlot(previous.report.plot, plot)) && { label: 'Back to previous plot', go: backToPrevious }

  useEffect(() => {
    fetch('/sample-plots.geojson')
      .then((r) => r.json())
      .then((fc) => setSamples(fc.features.map((f: { properties: Sample; geometry: Polygon }) => ({ ...f.properties, geometry: f.geometry }))))
      .catch(() => {}) // the test plots are a convenience; drawing still works without them
  }, [])

  // Esc always leaves the active tool (Terra Draw itself only drops the unfinished shape)
  useEffect(() => {
    if (!tool) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      map.current?.setTool(null)
      setTool(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [tool])

  function pickTool(t: Tool | null) {
    // Shapes wait for field level, so a first plot isn't drawn across half the county
    if (t && t !== 'text' && t !== 'edit' && (map.current?.zoom() ?? 0) < DRAW_ZOOM) {
      setView('check')
      setNotice(ZOOM_NOTICE)
      return
    }
    map.current?.setTool(t)
    setTool(t)
    if (t && t !== 'text' && t !== 'edit') {
      keepPrevious()
      setPlot(null)
      setCheck({ at: 'idle' })
      setView('check')
      forget()
    }
  }

  /** Leaving a finished report for another plot (drawn, recent, sample, shared, saved) or clearing it: keep it as the
   *  previous plot. Leaving a square whose check didn't finish keeps the plot it was found for.
   *  next: the plot being opened; the same plot again keeps nothing. Opening a square doesn't come through here. */
  function keepPrevious(next?: Polygon) {
    const left = check.at === 'done' ? { report: check.report, saved: check.saved } : viewing?.from
    if (!left || (next && samePlot(next, left.report.plot))) return
    setPrevious(left)
  }

  /** Back to the previous plot. The plot left now becomes the previous one, so going back and forth works. */
  function backToPrevious() {
    if (!previous) return
    const left = check.at === 'done' ? { report: check.report, saved: check.saved } : null
    setPrevious(left)
    reopen(previous.report, previous.saved)
  }

  /** A new or cleared plot: stop its check and drop its share link */
  function forget() {
    running.current?.abort()
    history.replaceState(null, '', location.pathname)
  }

  function clear() {
    keepPrevious()
    map.current?.clear()
    setTool(null)
    setPlot(null)
    setCheck({ at: 'idle' })
    forget()
  }

  async function run(p: Polygon) {
    running.current?.abort() // one check at a time: a late answer for the previous plot must never show
    setView('check')
    panel.current?.scrollTo(0, 0)
    if (!insideArea(p)) {
      setCheck({ at: 'error', message: 'This plot is outside the covered area. Draw it inside the Galați pilot area (the clear part of the map).' })
      return
    }
    // Every way in (drawing, a share link, Recent, a saved report's Check again) passes here
    const ha = areaHa(p.coordinates[0])
    if (ha > MAX_HA) {
      setCheck({ at: 'error', message: tooLarge(ha) })
      return
    }
    map.current?.setTool(null) // leave Edit/Draw: the plot is locked while the check runs
    setTool(null)
    setCheck({ at: 'loading' })
    const ac = (running.current = new AbortController())
    const [r, where] = await Promise.all([getEvidence(p, ac.signal), placeName(p)])
    if (running.current === ac) running.current = null
    if (ac.signal.aborted) return // cancelled: the plot is already back to "Check this plot"
    if (!r.ok) return setCheck({ at: 'error', message: r.message })
    const report: Report = { at: new Date().toISOString(), plot: p, data: r.data, place: where, mock: MOCK }
    showReport(report, false)
    remember(p, r.data.plot.area_ha)
    // Logged in: every finished check goes to My reports (this browser only)
    const u = currentUser()
    setUser(u)
    if (u && saveReport({ id: crypto.randomUUID(), ...report })) setReports(loadReports())
  }

  async function findSimilar(r: Report) {
    setSimilar({ for: r, state: { at: 'loading' } })
    const res = await getSimilar(r.plot)
    setSimilar((s) => (s?.for !== r ? s : { for: r, state: res.ok ? { at: 'done', squares: res.data } : { at: 'error', message: res.message } }))
  }

  /** A similar square opens as its own report (one /evidence request); the list stays for "Back to your plot" */
  function openSquare(sq: Square) {
    setHovered(null)
    const from = viewing ? viewing.from : check.at === 'done' ? { report: check.report, saved: check.saved } : null
    setBrowsing(from && { from, index: squares.indexOf(sq) })
    showPlot(sq.polygon, true)
  }

  /** Back from a square to the plot it was found for: its report and list as they were, with no new request */
  function backToPlot() {
    if (!viewing) return
    const { report: r, saved } = viewing.from
    setBrowsing(null)
    reopen(r, saved)
    map.current?.frameSquares()
  }

  function showReport(report: Report, saved: boolean) {
    setCheck({ at: 'done', report, saved })
    history.replaceState(null, '', `#plot=${encodePlot(report.plot)}`) // the address bar is now a share link
  }

  /** A saved report opens as it was, with its date (no new request; Check again makes one) */
  const openReport = (r: SavedReport) => (keepPrevious(r.plot), reopen(r, true))

  /** Shows a report already in hand, without asking the server again */
  function reopen(r: Report, saved: boolean) {
    running.current?.abort()
    map.current?.show(r.plot)
    map.current?.setTool(null)
    setTool(null)
    setPlot(r.plot)
    showReport(r, saved)
    setView('check')
    panel.current?.scrollTo(0, 0)
  }

  /** Stops a running check and goes back to the drawn plot, ready to check again */
  function cancel() {
    running.current?.abort()
    setCheck({ at: 'idle' })
  }

  // Esc also cancels a running check
  useEffect(() => {
    if (check.at !== 'loading') return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && cancel()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [check.at])

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 2500)
    } catch {
      setNotice('Copying is blocked here. Copy the address from the browser bar instead.')
    }
  }

  /** Opens a shared link (#plot=…) once the map is ready */
  function openShared() {
    if (!location.hash.startsWith('#plot=')) return
    const p = decodePlot(location.hash.slice(6))
    if (p) showPlot(p)
    else setNotice('That shared link has a broken plot in it. Draw the plot again.')
  }

  function remember(p: Polygon, ha: number) {
    const key = JSON.stringify(p.coordinates)
    const next = [{ plot: p, ha, at: new Date().toISOString() }, ...recent.filter((x) => JSON.stringify(x.plot.coordinates) !== key)].slice(0, 10)
    setRecent(next)
    write(RECENT_KEY, next) // private window or storage full: recent plots just won't survive a reload
  }

  async function locate() {
    setNotice('Finding your location…')
    const message = await map.current?.locate()
    setNotice(message ?? null)
    if (message) setTimeout(() => setNotice(null), 6000)
  }

  /** An example, recent or shared plot: show it on the map and check it */
  function showPlot(p: Polygon, fromSquare = false) {
    if (!fromSquare) keepPrevious(p)
    map.current?.show(p)
    map.current?.setTool(null)
    setTool(null)
    setPlot(p)
    history.replaceState(null, '', `#plot=${encodePlot(p)}`) // declining a large plot must not leave the previous report's link
    run(p)
  }

  // Any change to the check (a new plot, an edit, a new report) takes the flood map off: it belongs to one report
  useEffect(() => {
    floodsReq.current?.abort()
    map.current?.showFloods(null, { type: 'Polygon', coordinates: [] })
    setFloods({ at: 'off' })
  }, [check])

  /** The report's "Play it on the map": one /flood-map request, then the player steps through its dates */
  async function toggleFloods() {
    if (check.at !== 'done') return
    if (floods.at === 'on' || floods.at === 'loading') {
      floodsReq.current?.abort()
      map.current?.showFloods(null, check.report.plot)
      return setFloods({ at: 'off' })
    }
    setFloods({ at: 'loading' })
    const ac = (floodsReq.current = new AbortController())
    const r = await getFloodMap(check.report.plot, ac.signal)
    if (ac.signal.aborted) return
    if (!r.ok) return setFloods({ at: 'error', message: r.message })
    map.current?.showFloods(r.data, check.report.plot)
    setFloods({ at: 'on', map: r.data, index: 0 })
  }
  const floodIndex = useCallback((i: number) => {
    map.current?.floodDay(i)
    setFloods((f) => (f.at === 'on' ? { ...f, index: i } : f))
  }, [])

  function switchLayer(l: Layer) {
    map.current?.setLayer(l)
    setLayer(l)
  }

  // Browser print = PDF: snapshot the map, render the print sheet, open the dialog ("Save as PDF")
  // A saved report prints with the day it was checked, a fresh one with today
  async function savePdf(report: Report, saved: boolean) {
    if (!map.current) return
    const image = await map.current.snapshot(report.plot)
    const at = saved ? report.at : new Date().toISOString()
    // The same outline on the same day gives the same reference: a name to quote, not a registration number
    const day = new Date(at).toLocaleDateString('sv-SE', { timeZone: 'Europe/Bucharest' })
    const reference = `LH-${day.replaceAll('-', '')}-${(await sha256(encodePlot(report.plot))).slice(0, 8).toUpperCase()}`
    flushSync(() => setPrint({ image, report: { ...report, at }, reference }))
    // The map photo is a fresh image: print once it has loaded, or Chrome prints an empty box (a broken one prints without it)
    await (document.getElementById('print-map') as HTMLImageElement | null)?.decode().catch(() => {})
    const title = document.title
    document.title = `LandHorizon ${reference}` // default PDF file name
    window.print()
    document.title = title
  }

  return (
    <>
      {print && <PrintSheet {...print} lang={lang} track={track} />}
      <div className="flex h-dvh flex-col gap-3 bg-cream p-3 text-forest print:hidden lg:gap-4 lg:p-4">
        {/* Same paper bar as the landing nav once it detaches */}
        <header className="flex h-16 shrink-0 items-center justify-between rounded-[14px] border border-forest/10 bg-paper/90 pl-5 pr-2 shadow-[0_8px_30px_-12px_rgba(8,32,25,0.25)]">
          <nav aria-label="Plot page" className="flex items-center">
            <a href="/" className="flex items-center rounded-lg" aria-label="LandHorizon home">
              <Logo className="text-[1.15rem] text-forest" gap="gap-6" />
            </a>
            {/* On "Check a plot" its dot sits 10px from the bar, against 24px from the logo: the bar slides 7px left so both
                gaps are 17px. One transform on a 1px line, only while it moves, so it costs nothing at rest */}
            <span aria-hidden="true" className={`ml-6 mr-3 h-[22px] w-px bg-forest/25 transition-transform duration-300 ease-(--ease-out-expo) motion-reduce:transition-none ${view === 'check' ? '-translate-x-[7px]' : ''}`} />
            <ul className="flex items-center gap-3">
              <NavItem active={view === 'check'} onClick={() => setView('check')}>Check a plot</NavItem>
              <NavItem active={view === 'samples'} onClick={() => setView('samples')}>Example plots</NavItem>
              <NavItem active={view === 'help'} onClick={() => setView('help')}>How it works</NavItem>
              <NavItem active={view === 'reports'} onClick={() => setView('reports')}>My reports</NavItem>
            </ul>
          </nav>
          <div className="flex items-center gap-2">
            {MOCK && <span className="rounded-md bg-[#b3261e] px-3 py-1.5 text-sm font-semibold text-white">MOCK DATA: not a real answer</span>}
            {user ? (
              <span className="flex items-center gap-1 pl-2 text-[0.9375rem] text-ink-soft">
                {user}
                <button type="button" onClick={() => (logOut(), setUser(null))} className="h-11 cursor-pointer rounded-lg px-3 font-medium hover:text-forest">
                  Log out
                </button>
              </span>
            ) : (
              <a href="/login" className="inline-flex h-11 items-center gap-2 rounded-lg px-3 font-medium text-ink-soft transition-colors hover:text-forest">
                <SignIn weight="bold" className="size-4" aria-hidden="true" />
                Log in
              </a>
            )}
            <a href="/" className="inline-flex h-11 items-center gap-2 rounded-lg px-4 font-medium text-ink-soft transition-colors hover:text-forest">
              <ArrowLeft weight="bold" className="size-4" aria-hidden="true" />
              Back to home
            </a>
          </div>
        </header>

        <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,1fr)_480px] gap-3 lg:gap-4">
          {/* The map in the hero's inset frame */}
          <div className="relative isolate overflow-hidden rounded-(--radius-frame) bg-forest-deep">
            <ToolRail
              tool={tool}
              hasPlot={plot !== null}
              locked={check.at === 'loading'}
              recent={recent}
              onTool={pickTool}
              history={steps}
              onUndo={() => map.current?.undo()}
              onRedo={() => map.current?.redo()}
              onClear={clear}
              onLocate={locate}
              onRecent={(r) => showPlot(r.plot)}
            />
            <MapTopBar layer={layer} notice={notice} onLayer={switchLayer} onPlace={(bbox) => map.current?.fitBounds(bbox)} />

            <PlotMap
              ref={map}
              onReady={openShared}
              onFinish={(p) => (setPlot(p), setTool(null))}
              onEdit={(p) => (running.current?.abort(), setPlot(p), setCheck({ at: 'idle' }))}
              onCheck={() => plot && run(plot)}
              onHistory={setSteps}
              onZoom={(z) => {
                setZoomedIn(z >= DRAW_ZOOM)
                if (z >= DRAW_ZOOM) setNotice((n) => (n === ZOOM_NOTICE ? null : n))
              }}
              canCheck={check.at === 'idle'}
              squares={squares}
              highlight={hovered ?? (viewing ? squares[viewing.index].id : null)}
              onSquare={openSquare}
              plotLabel={viewing ? `Better plot ${viewing.index + 1}` : undefined}
            />
            {/* The hero's shade: darker top and bottom edges so the paper controls sit calmly on the photo */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 z-[5] rounded-[inherit] bg-[linear-gradient(180deg,rgba(8,32,25,0.42)_0%,rgba(8,32,25,0)_20%,rgba(8,32,25,0)_78%,rgba(8,32,25,0.38)_100%)] shadow-[inset_0_0_0_1px_rgba(255,255,255,0.07)]"
            />
            {floods.at === 'on' && <FloodPlayer fm={floods.map} index={floods.index} onIndex={floodIndex} onClose={toggleFloods} />}
            {/* While a check runs, the hero's lime scan sweeps the map */}
            {check.at === 'loading' && (
              <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[6] overflow-hidden">
                <div className="lh-scan absolute inset-y-0 left-0 w-[30%] bg-[linear-gradient(90deg,rgba(197,245,74,0)_0%,rgba(197,245,74,0.3)_80%,rgba(244,255,214,0.9)_100%)] mix-blend-screen" />
              </div>
            )}

          </div>

          {/* The report column */}
          <aside className="flex min-h-0 flex-col">
            {back && view === 'check' && (
              <div className="shrink-0 px-2 pt-4">
                <button type="button" onClick={back.go} className={`${outlineBtn} w-full`}>
                  <ArrowLeft weight="bold" className="size-4" aria-hidden="true" />
                  {back.label}
                </button>
              </div>
            )}
            <div ref={panel} className="min-h-0 flex-1 overflow-y-auto px-2 pb-6 pt-4">
              {view === 'samples' && <Samples samples={samples} onPick={showPlot} onBack={() => setView('check')} />}
              {view === 'help' && <Help onBack={() => setView('check')} />}
              {view === 'reports' && (
                <MyReports
                  user={user}
                  reports={reports}
                  onOpen={openReport}
                  onPdf={(r) => (openReport(r), savePdf(r, true))}
                  onDelete={(id) => (deleteReport(id), setReports(loadReports()))}
                  onDraw={() => pickTool('polygon')}
                  onBack={() => setView('check')}
                />
              )}
              {view === 'check' && (
                <CheckPanel
                  check={check}
                  plot={plot}
                  tool={tool}
                  zoomedIn={zoomedIn}
                  use={use}
                  floods={floods}
                  onFloods={toggleFloods}
                  onDraw={() => pickTool('polygon')}
                  onRun={() => plot && run(plot)}
                  onSamples={() => setView('samples')}
                  onCancel={cancel}
                  similar={similarState}
                  onSimilar={() => report && findSimilar(report)}
                  onSquare={openSquare}
                  browsing={viewing && { n: viewing.index + 1, total: squares.length, onBack: backToPlot }}
                  onHover={setHovered}
                />
              )}
            </div>
            <footer className="shrink-0 border-t border-forest/10 px-2 pt-3">
              {/* Only once there is a report; share and save stay one click away however far you scroll */}
              {check.at === 'done' && view === 'check' && (
                <div style={at(300)} className="lh-fade mb-2.5 grid grid-cols-2 gap-2.5">
                  <button type="button" onClick={copyLink} className={outlineBtn}>
                    {copied ? <CheckIcon weight="bold" className="size-4" aria-hidden="true" /> : <LinkSimple weight="bold" className="size-4" aria-hidden="true" />}
                    {copied ? 'Link copied' : 'Copy link'}
                  </button>
                  <button type="button" onClick={() => savePdf(check.report, check.saved)} className={outlineBtn}>
                    <FilePdf weight="bold" className="size-4" aria-hidden="true" />
                    Save as PDF
                  </button>
                  <div role="group" aria-label="PDF language" className="col-span-2 flex items-center justify-between text-[0.8125rem] text-ink-soft">
                    PDF language
                    <span className="inline-flex rounded-[9px] bg-cream-soft p-0.5 font-medium">
                      {(Object.keys(LANGS) as Lang[]).map((l) => (
                        <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => (setLang(l), write(LANG_KEY, l))}
                          className={`cursor-pointer rounded-[7px] px-2.5 py-1 transition-colors ${lang === l ? 'bg-forest text-on-dark' : 'text-ink-soft hover:text-forest'}`}>
                          {LANGS[l]}
                        </button>
                      ))}
                    </span>
                  </div>
                </div>
              )}
              <p className="text-[0.6875rem] leading-relaxed text-ink-mute">
                A screening tool, not a geotechnical study or land survey. Contains modified Copernicus Sentinel data and modified
                Copernicus Emergency Management Service information (GFM). Data sources are credited on the{' '}
                <a href="/" className="underline underline-offset-2 hover:text-forest">home page</a>.{' '}
                <a href="/privacy" className="underline underline-offset-2 hover:text-forest">Privacy</a>
              </p>
            </footer>
          </aside>
        </div>
      </div>
    </>
  )
}

/** While a check runs: the finished report's own shape (plot line, title, tab row, the Flood card), waiting to fill in,
 *  so nothing moves when the answers land. The flood calendar is the loader: the map's lime scan sweeps it too (same
 *  .lh-scan, mounted in the same render, so the two move together). No made-up progress: the server says nothing until
 *  it answers. Reduced motion: no scan, no pulse. */
function Reading({ plot, browsing, onCancel }: { plot: Polygon | null; browsing: boolean; onCancel: () => void }) {
  // The real report's tabs; a better plot's report has no Nearby
  const ids = Object.keys(TAB_W).filter((id) => !(browsing && id === 'nearby'))
  const bar = 'rounded-full bg-cream-soft motion-safe:animate-pulse'
  return (
    <section aria-live="polite" aria-label="Report">
      <p className="flex items-baseline text-[0.875rem] text-ink-mute">
        {browsing ? 'This square' : 'Your plot'}
        {plot && <> · <span className="tabular ml-1 font-medium text-forest">{formatHa(areaHa(plot.coordinates[0]))}</span></>}
        <button type="button" onClick={onCancel} className="ml-auto cursor-pointer font-medium text-green-mid underline underline-offset-2 hover:text-forest">
          Cancel
        </button>
      </p>
      <h1 className="mt-2 text-[2.5rem] leading-[1.02] tracking-[-0.02em]">Reading the records…</h1>

      <div aria-hidden="true" className={tabRow} style={tabCols(ids)}>
        {ids.map((id, k) => (
          <span key={id} style={{ animationDelay: `${k * 120}ms` }} className={`${tabLook(k === 0)} ${k === 0 ? '' : 'text-ink-mute/70 motion-safe:animate-pulse'}`}>
            {upper(id)}
          </span>
        ))}
      </div>

      <div className={answerCard}>
        <div className="flex items-center gap-4 px-4 py-3.5">
          <div className="min-w-0 flex-1">
            <p className="text-[0.8125rem] text-ink-mute">Has it flooded?</p>
            <span aria-hidden="true" className={`mt-2 block h-3.5 w-3/4 ${bar}`} />
          </div>
          <span aria-hidden="true" className={`h-6 w-16 rounded-[3px] ${bar}`} />
        </div>
        <div aria-hidden="true" className="flex items-center gap-4 px-4 pb-3.5">
          <span className={`h-9 w-[184px] rounded-lg ${bar}`} />
          <span className={`h-2 flex-1 ${bar}`} />
        </div>
        <div className="border-t border-forest/10 px-4 pb-4 pt-4">
          <span aria-hidden="true" className={`block h-3 w-full ${bar}`} />
          <span aria-hidden="true" className={`mt-2.5 block h-3 w-2/5 ${bar}`} />
          {/* The empty calendar, a row per year, with the scan passing over it */}
          <div aria-hidden="true" className="relative mt-4 overflow-hidden">
            <div className="grid grid-cols-[2.5rem_repeat(12,minmax(0,1fr))] gap-1 text-[0.6875rem] text-ink-mute">
              <span />
              {'JFMAMJJASOND'.split('').map((m, i) => <span key={i} className="text-center">{m}</span>)}
              {Array.from({ length: 11 }, (_, r) => (
                <Fragment key={r}>
                  <span className="h-1.5 w-6 self-center rounded-full bg-cream-soft" />
                  {Array.from({ length: 12 }, (_, c) => <span key={c} className="aspect-square rounded-[1px] bg-cream-soft" />)}
                </Fragment>
              ))}
            </div>
            <div className="lh-scan absolute inset-y-0 left-0 w-[30%] bg-[linear-gradient(90deg,rgba(197,245,74,0)_0%,rgba(197,245,74,0.35)_80%,rgba(197,245,74,0.8)_100%)]" />
          </div>
          <p className="mt-3 text-[0.8125rem] text-ink-mute">Sentinel-1 radar passes, ground motion and elevation, for this exact shape.</p>
        </div>
      </div>
    </section>
  )
}

function CheckPanel({ check, plot, tool, zoomedIn, use, floods, onFloods, onDraw, onRun, onSamples, onCancel, similar, onSimilar, onSquare, onHover, browsing }: {
  check: Check
  floods: Floods
  onFloods: () => void
  plot: Polygon | null
  tool: Tool | null
  zoomedIn: boolean
  use: Use
  onDraw: () => void
  onRun: () => void
  onSamples: () => void
  onCancel: () => void
  similar: SimilarState
  onSimilar: () => void
  onSquare: (square: Square) => void
  onHover: (id: string | null) => void
  browsing: Browsing | null
}) {
  // Tools that work on top of a report (notes, edit) explain themselves here too
  const hint = tool && (
    <p className="mb-5 rounded-[4px] border border-lime-deep/60 bg-lime/20 px-4 py-3 text-[0.9375rem] leading-snug" role="status">
      {HINTS[tool]} <span className="text-ink-mute">Press Esc when you are done.</span>
    </p>
  )

  if (check.at === 'done')
    return (
      <ReportView
        report={check.report}
        saved={check.saved}
        hint={hint}
        use={use}
        floods={floods}
        onFloods={onFloods}
        onRun={onRun}
        onDraw={onDraw}
        // A square's own report shows where it came from instead of a list of its own
        similar={browsing ? undefined : { state: similar, onFind: onSimilar, onOpen: onSquare, onHover }}
        browsing={browsing ?? undefined}
      />
    )

  if (check.at === 'loading') return <Reading plot={plot} browsing={browsing !== null} onCancel={onCancel} />

  // Live steps: the one you're on is lime, finished ones get a tick
  const drawing = tool !== null && tool !== 'text' && tool !== 'edit'
  // Step 1 is done once the map shows fields (search or zoom), not just because Draw was pressed
  const found = plot !== null || zoomedIn
  // A plot over the limit says so at once, instead of offering a check that would be refused
  const ha = plot ? areaHa(plot.coordinates[0]) : 0
  const problem = check.at === 'error' ? check.message : plot && ha > MAX_HA ? tooLarge(ha) : null
  // Fills the panel's height so the buttons always sit just above the footer line, on any screen height
  return (
    <div className="flex min-h-full flex-col">
      {tool === 'text' || tool === 'edit' ? hint : null}
      <h1 className="lh-in text-[2.5rem] leading-[1.02] tracking-[-0.02em]">Check a plot</h1>
      {problem ? (
        <p role="alert" className="mt-5 rounded-[4px] border border-[#b3261e]/30 bg-[#b3261e]/[0.06] px-4 py-3 text-[0.9375rem] text-[#7a1a14]">
          {problem}
        </p>
      ) : (
        <p style={at(80, 8)} className="lh-in mt-3 text-[1.0625rem] leading-relaxed text-ink-soft">
          Three answers from satellite records, for the exact shape of your land.
        </p>
      )}

      <ol style={at(150, 10)} className="lh-in relative mt-7 space-y-6">
        <span aria-hidden="true" className="dots-y absolute bottom-3 left-[13px] top-3 text-green-mid/40" />
        <Step n={1} state={found ? 'done' : 'now'} title="Find your land">
          Search a village, then zoom in until you can see your field. Only the Galați pilot area, inside the dotted line, is covered.
        </Step>
        <Step n={2} state={plot ? 'done' : drawing || found ? 'now' : 'later'} title="Draw its outline">
          {drawing ? (
            <span className="mt-1.5 block rounded-[4px] border border-lime-deep/60 bg-lime/20 px-3 py-2 text-forest">
              {HINTS[tool]} <span className="text-ink-mute">Esc stops drawing.</span>
            </span>
          ) : plot ? (
            <>Your plot is <span className="tabular font-medium text-forest">{formatHa(areaHa(plot.coordinates[0]))}</span>.</>
          ) : (
            'Press Draw on the map and click the corners of your plot.'
          )}
        </Step>
        <Step n={3} state={plot ? 'now' : 'later'} title="Check it">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            What will you build?
            <TrackSwitch track={use.track} onTrack={use.onTrack} small />
          </div>
          <Preview track={use.track} />
        </Step>
      </ol>

      {/* One row: the main action, and the test plots beside it */}
      <div style={at(230, 8)} className="lh-in mt-auto flex gap-2.5 pt-8 [&>*:first-child]:flex-1">
        {plot && check.at === 'idle' && ha <= MAX_HA ? (
          <ArrowButton onClick={onRun}>Check this plot</ArrowButton>
        ) : (
          !drawing && <ArrowButton onClick={onDraw}>{problem ? 'Draw another plot' : 'Start drawing'}</ArrowButton>
        )}
        {!plot && (
          <button type="button" onClick={onSamples} className={`${outlineBtn} h-14`}>Try an example plot</button>
        )}
      </div>
    </div>
  )
}

/** Step 3: what the report will answer, as a quiet checklist (the landing's Four answers icons; MapPin for location).
 *  No chevrons: nothing opens here. The last questions follow the Homes / Industry / Solar choice above it */
const PREVIEW_ICONS = { flood: Waves, height: Mountains, ground: ArrowDown } as const
function Preview({ track }: { track: Track | null }) {
  const rows = [
    ...ANSWERS.map((x) => ({ q: x.question, Icon: PREVIEW_ICONS[x.id] })),
    { q: track ? `Is the location right for ${TRACKS[track].toLowerCase()}?` : 'Is the location right?', Icon: MapPin },
    ...(track === 'solar' ? [{ q: 'Is the land right for solar?', Icon: SolarPanel }] : []),
  ]
  return (
    <ul aria-label="What you'll get" className="mt-2.5 space-y-1.5 rounded-[4px] border border-dashed border-forest/25 px-3 py-2.5 text-[0.875rem] leading-snug text-ink-soft">
      {rows.map(({ q, Icon }) => (
        <li key={q} className="flex items-center gap-2.5">
          <Icon weight="bold" className="size-4 shrink-0 text-green-mid" aria-hidden="true" />
          {q}
        </li>
      ))}
    </ul>
  )
}

function Step({ n, state, title, children }: { n: number; state: 'done' | 'now' | 'later'; title: string; children: ReactNode }) {
  return (
    <li className={`relative flex gap-4 transition-opacity ${state === 'later' ? 'opacity-55' : ''}`} aria-current={state === 'now' ? 'step' : undefined}>
      <span
        className={`tabular grid size-7 shrink-0 place-items-center rounded-full border text-[0.8125rem] font-semibold transition-colors ${
          state === 'now' ? 'border-lime-deep bg-lime text-forest-deep' : state === 'done' ? 'border-forest bg-forest text-lime' : 'border-forest/20 bg-cream'
        }`}
      >
        {state === 'done' ? <CheckIcon weight="bold" className="size-3.5" aria-label="Done" /> : n}
      </span>
      <div className="min-w-0 flex-1">
        <p className="font-medium">{title}</p>
        <div className="mt-0.5 text-[0.9375rem] leading-relaxed text-ink-soft">{children}</div>
      </div>
    </li>
  )
}

function NavItem({ active, onClick, children }: { active: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <li>
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? 'page' : undefined}
        // before:hidden: no hover dot here, the green dot only marks the current tab
        className={`nav-link cursor-pointer rounded-lg before:hidden px-3 py-2 text-[1.0625rem] font-medium ${active ? 'text-forest' : 'text-ink-soft hover:text-forest'}`}
      >
        {active && <span aria-hidden="true" className="absolute left-0 top-1/2 size-1.5 -translate-x-0.5 -translate-y-1/2 rounded-full bg-green-mid" />}
        {children}
      </button>
    </li>
  )
}

