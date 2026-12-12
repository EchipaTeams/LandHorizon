import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  ArrowClockwise,
  ArrowCounterClockwise,
  Circle,
  ClockCounterClockwise,
  DotsThree,
  GpsFix,
  MagnifyingGlass,
  PencilSimpleLine,
  Polygon as PolygonIcon,
  Rectangle,
  Scribble,
  Shapes,
  TextT,
  Trash,
  type Icon,
} from '@phosphor-icons/react'
import { AREA_BBOX, formatHa, type Polygon } from '../api/display'
import type { Layer, Shape, Tool } from './PlotMap'

export type Recent = { plot: Polygon; ha: number; at: string }
type BBox = [number, number, number, number]

// Draw is always the polygon; the other shapes live behind the Shapes button
const SHAPES: { id: Exclude<Shape, 'polygon'>; icon: Icon; label: string }[] = [
  { id: 'rectangle', icon: Rectangle, label: 'Rectangle' },
  { id: 'circle', icon: Circle, label: 'Circle' },
  { id: 'freehand', icon: Scribble, label: 'Freehand' },
]

/** The map's controls drop in once, after the map has started to settle (styles.css "Plot page") */
const enter = { '--d': '260ms', '--y': '-8px' } as CSSProperties

const pill = 'rounded-[14px] border border-forest/10 bg-paper/90 shadow-[0_8px_30px_-12px_rgba(8,32,25,0.35)]'

type RailProps = {
  tool: Tool | null
  hasPlot: boolean
  locked?: boolean // a check is running: the plot must not move
  recent: Recent[]
  history: { undo: boolean; redo: boolean }
  onTool: (t: Tool | null) => void
  onUndo: () => void
  onRedo: () => void
  onClear: () => void
  onLocate: () => void
  onRecent: (r: Recent) => void
}

/** Vertical tool rail on the left of the map (Acres / Global Nature Watch), icon + short label so nothing needs a hover */
export function ToolRail({ tool, hasPlot, locked, recent, history, onTool, onUndo, onRedo, onClear, onLocate, onRecent }: RailProps) {
  const [menu, setMenu] = useState<'shapes' | 'recent' | null>(null)
  const lockTip = (tip: string) => (locked ? 'Locked while the check runs' : tip)
  const shapes = menu === 'shapes' && !locked // a check closes the row: its buttons would wipe the plot
  const toggle = (t: Tool) => onTool(tool === t ? null : t)
  const activeShape = SHAPES.find((s) => s.id === tool) // while drawing one, the Shapes button shows which

  // Esc closes an open menu (the page's own Esc handler leaves the tool)
  useEffect(() => {
    if (!menu) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenu(null)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menu])

  return (
    <nav aria-label="Drawing tools" style={enter} className={`lh-in absolute left-4 top-4 z-10 flex w-[76px] flex-col items-stretch gap-0.5 p-1.5 ${pill}`}>
      <RailButton icon={PolygonIcon} label="Draw" aria="Draw a polygon" tip={lockTip('Draw: click each corner of your plot')} active={tool === 'polygon'} disabled={locked} onClick={() => toggle('polygon')} />
      {/* Shapes: a row that extends out of the rail to the right, one shape after another (styles.css "Shape row") */}
      <div className="relative">
        <RailButton
          icon={activeShape?.icon ?? Shapes}
          label={activeShape?.label ?? 'Shapes'}
          aria="Rectangle, circle or freehand"
          tip={lockTip('Shapes: rectangle, circle or freehand')}
          active={activeShape !== undefined || menu === 'shapes'}
          expanded={shapes}
          disabled={locked}
          onClick={() => setMenu(menu === 'shapes' ? null : 'shapes')}
        />
        {shapes && (
          <div role="group" aria-label="Shapes" className={`lh-shape-row absolute left-full top-0 z-10 ml-3 flex gap-0.5 p-1.5 ${pill}`}>
            {SHAPES.map((s, i) => (
              <div key={s.id} style={{ '--i': i } as CSSProperties} className="w-[76px]">
                <RailButton
                  icon={s.icon}
                  label={s.label}
                  aria={`Draw a ${s.label.toLowerCase()}`}
                  active={tool === s.id}
                  onClick={() => {
                    setMenu(null)
                    toggle(s.id)
                  }}
                />
              </div>
            ))}
          </div>
        )}
      </div>
      <RailButton icon={PencilSimpleLine} label="Edit" aria="Edit corners" tip={lockTip(hasPlot ? 'Edit: move the corners of your plot' : 'Edit: draw a plot first')} active={tool === 'edit'} disabled={!hasPlot || locked} onClick={() => toggle('edit')} />
      <RailButton icon={TextT} label="Note" aria="Add a note" tip="Note: mark a well, a road or a fence" active={tool === 'text'} onClick={() => toggle('text')} />
      <Line />
      <RailButton icon={ArrowCounterClockwise} label="Undo" aria="Undo the last step" tip={lockTip(history.undo ? 'Undo the last step' : 'Undo: nothing to undo yet')} disabled={!history.undo || locked} onClick={onUndo} />
      <RailButton icon={ArrowClockwise} label="Redo" aria="Redo the step you undid" tip={lockTip(history.redo ? 'Redo the step you undid' : 'Redo: nothing to redo')} disabled={!history.redo || locked} onClick={onRedo} />
      <RailButton icon={Trash} label="Clear" aria="Clear the plot and notes" tip={lockTip(hasPlot || tool ? 'Clear: remove the plot and notes' : 'Clear: nothing to clear yet')} disabled={(!hasPlot && !tool) || locked} onClick={onClear} />
      <Line />
      <div className="relative">
        <RailButton icon={ClockCounterClockwise} label="Recent" aria="Recent plots" tip="Recent: your last 10 plots" active={menu === 'recent'} expanded={menu === 'recent'} onClick={() => setMenu(menu === 'recent' ? null : 'recent')} />
        {menu === 'recent' && (
          <Menu>
            {recent.length === 0 && <li className="px-3 py-2 text-ink-mute">No plots checked in this browser yet.</li>}
            {recent.map((r) => (
              <MenuItem key={r.at} onClick={() => (setMenu(null), onRecent(r))}>
                <span className="tabular font-medium">{formatHa(r.ha)}</span>
                <span className="ml-2 text-ink-mute">
                  {new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                </span>
              </MenuItem>
            ))}
          </Menu>
        )}
      </div>
      <RailButton icon={GpsFix} label="Locate" aria="Go to my location" tip="Locate: go to where you are now" onClick={onLocate} />
    </nav>
  )
}

/** Phones: the rail as one row above the sheet, at thumb height. The everyday tools stay in it; the other shapes, Note,
 *  Redo and Recent wait under More, which opens upward. No tooltips: a tap must not leave one hanging. */
export function ToolStrip({ tool, hasPlot, locked, recent, history, onTool, onUndo, onRedo, onClear, onLocate, onRecent }: RailProps) {
  const [more, setMore] = useState(false)
  const toggle = (t: Tool) => onTool(tool === t ? null : t)
  const pick = (f: () => void) => () => (setMore(false), f())
  // While a shape or a note is the tool, More shows which, like the desktop's Shapes button
  const extra = SHAPES.find((s) => s.id === tool) ?? (tool === 'text' ? { icon: TextT, label: 'Note' } : undefined)
  useEffect(() => {
    if (!more) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMore(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [more])
  const cell = 'min-w-0 flex-1' // the row fills the screen and shares it: 320 px phones fit too
  return (
    <div className="absolute inset-x-3 bottom-[calc(var(--peek,180px)+10px)] z-10 flex flex-col items-start gap-2 transition-[bottom] duration-500 ease-(--ease-out-expo) lg:hidden">
      {more && (
        <div role="group" aria-label="More tools" style={{ '--y': '10px' } as CSSProperties} className={`lh-in w-full max-w-[330px] p-1.5 ${pill} !bg-paper`}>
          <div className="grid grid-cols-5 gap-0.5">
            {SHAPES.map((s) => (
              <RailButton key={s.id} icon={s.icon} label={s.label === 'Rectangle' ? 'Box' : s.label} aria={`Draw a ${s.label.toLowerCase()}`} active={tool === s.id} disabled={locked} onClick={pick(() => toggle(s.id))} />
            ))}
            <RailButton icon={TextT} label="Note" aria="Add a note" active={tool === 'text'} onClick={pick(() => toggle('text'))} />
            <RailButton icon={ArrowClockwise} label="Redo" aria="Redo the step you undid" disabled={!history.redo || locked} onClick={onRedo} />
          </div>
          <Line />
          <p className="px-2 pb-1 pt-1.5 text-[0.75rem] font-medium text-ink-mute">Recent plots</p>
          <ul className="max-h-44 overflow-y-auto text-[0.9375rem]">
            {recent.length === 0 && <li className="px-3 py-2 text-ink-mute">No plots checked in this browser yet.</li>}
            {recent.map((r) => (
              <MenuItem key={r.at} onClick={pick(() => onRecent(r))}>
                <span className="tabular font-medium">{formatHa(r.ha)}</span>
                <span className="ml-2 text-ink-mute">{new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
              </MenuItem>
            ))}
          </ul>
        </div>
      )}
      <nav aria-label="Drawing tools" style={enter} className={`lh-in flex w-full max-w-[420px] gap-0.5 p-1.5 ${pill}`}>
        <span className={cell}><RailButton icon={PolygonIcon} label="Draw" aria="Draw a polygon" active={tool === 'polygon'} disabled={locked} onClick={() => toggle('polygon')} /></span>
        <span className={cell}><RailButton icon={PencilSimpleLine} label="Edit" aria="Edit corners" active={tool === 'edit'} disabled={!hasPlot || locked} onClick={() => toggle('edit')} /></span>
        <span className={cell}><RailButton icon={ArrowCounterClockwise} label="Undo" aria="Undo the last step" disabled={!history.undo || locked} onClick={onUndo} /></span>
        <span className={cell}><RailButton icon={Trash} label="Clear" aria="Clear the plot and notes" disabled={(!hasPlot && !tool) || locked} onClick={onClear} /></span>
        <span className={cell}><RailButton icon={GpsFix} label="Locate" aria="Go to my location" onClick={onLocate} /></span>
        <span className={cell}>
          <RailButton icon={extra?.icon ?? DotsThree} label={extra ? extra.label : 'More'} aria="More tools: shapes, note, redo, recent plots" active={extra !== undefined || more} expanded={more} onClick={() => setMore(!more)} />
        </span>
      </nav>
    </div>
  )
}

/** Top-right of the map: place search next to the Satellite / Map switch, with any message underneath */
export function MapTopBar({ layer, notice, onLayer, onPlace }: { layer: Layer; notice: string | null; onLayer: (l: Layer) => void; onPlace: (bbox: BBox) => void }) {
  return (
    <div style={enter} className="lh-in absolute right-4 top-4 z-10 hidden flex-col items-end gap-2 lg:flex">
      <div className={`flex items-center gap-1.5 p-1.5 ${pill}`}>
        <PlaceSearch onPick={onPlace} />
        <div className="flex rounded-[9px] bg-cream/80 p-0.5 text-[0.8125rem] font-medium">
          {(['satellite', 'map'] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => onLayer(l)}
              aria-pressed={layer === l}
              className={`cursor-pointer rounded-[7px] px-3 py-2 capitalize transition-colors ${layer === l ? 'bg-forest text-on-dark' : 'text-ink-soft hover:text-forest'}`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>
      {notice && (
        <p role="status" className={`max-w-[340px] px-3.5 py-2 text-[0.8125rem] leading-snug text-ink-soft ${pill}`}>
          {notice}
        </p>
      )}
    </div>
  )
}

/** short: the phone's placeholder, which at 320px can't fit the area's name (the aria-label keeps it) */
export function PlaceSearch({ onPick, short = false }: { onPick: (bbox: BBox) => void; short?: boolean }) {
  const [q, setQ] = useState('')
  const [hits, setHits] = useState<{ name: string; bbox: BBox }[] | null>(null)
  const busy = useRef(false)

  async function search(e: React.FormEvent) {
    e.preventDefault()
    // One request at a time, and none while this query's results are showing (holding Enter must not flood Nominatim)
    if (!q.trim() || busy.current || hits) return
    busy.current = true
    const [w, s, east, n] = AREA_BBOX
    // On submit only (not per keystroke): Nominatim's free use policy allows 1 request a second
    const url = `https://nominatim.openstreetmap.org/search?format=jsonv2&limit=5&bounded=1&viewbox=${w},${n},${east},${s}&q=${encodeURIComponent(q)}`
    try {
      const rows: { display_name: string; boundingbox: string[] }[] = await (await fetch(url)).json()
      setHits(rows.map((r) => {
        const [south, north, west, eastB] = r.boundingbox.map(Number)
        return { name: r.display_name, bbox: [west, south, eastB, north] }
      }))
    } catch {
      setHits([])
    } finally {
      busy.current = false
    }
  }

  return (
    <form onSubmit={search} className="relative max-lg:min-w-0 max-lg:flex-1">
      <MagnifyingGlass weight="bold" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-mute" aria-hidden="true" />
      <input
        value={q}
        onChange={(e) => (setQ(e.target.value), setHits(null))}
        placeholder={short ? 'Search a place' : 'Search a place in Galați'}
        aria-label="Search a place in the Galați area"
        enterKeyHint="search"
        className="h-10 w-60 rounded-[9px] bg-cream/80 pl-9 pr-3 text-[0.9375rem] outline-none placeholder:text-ink-mute focus:bg-white focus:ring-2 focus:ring-lime max-lg:h-11 max-lg:w-full max-lg:text-base"
      />
      {hits && (
        <ul className="absolute right-0 top-12 z-10 w-80 overflow-hidden max-lg:fixed max-lg:inset-x-3 max-lg:top-[76px] max-lg:w-auto rounded-[10px] border border-forest/10 bg-paper py-1 text-[0.875rem] shadow-[0_24px_48px_-24px_rgba(4,20,15,0.6)]">
          {hits.length === 0 && <li className="px-3 py-2 text-ink-mute">No place found in the Galați area.</li>}
          {hits.map((h) => (
            <MenuItem key={h.name} onClick={() => (onPick(h.bbox), setHits(null))}>
              {h.name}
            </MenuItem>
          ))}
        </ul>
      )}
    </form>
  )
}

/** Menus open to the right of the rail */
function Menu({ children }: { children: ReactNode }) {
  return (
    <ul className="absolute left-full top-0 z-10 ml-3 w-64 overflow-hidden rounded-[10px] border border-forest/10 bg-paper py-1 text-[0.875rem] shadow-[0_24px_48px_-24px_rgba(4,20,15,0.6)]">
      {children}
    </ul>
  )
}

function MenuItem({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <li>
      <button type="button" onClick={onClick} className="flex w-full cursor-pointer items-center gap-2.5 px-3 py-2 text-left hover:bg-lime/20 max-lg:min-h-11 max-lg:py-2.5">
        <span className="min-w-0">{children}</span>
      </button>
    </li>
  )
}

/** A rail tool: icon + label, and on hover (or keyboard focus) a paper tooltip to its right saying what it does, or why
 *  it is greyed out. Hidden while its own menu is open. The wrapper takes the hover, since disabled buttons don't. */
function RailButton({ icon: I, label, aria, tip, active, expanded, disabled, onClick }: { icon: Icon; label: string; aria: string; tip?: string; active?: boolean; expanded?: boolean; disabled?: boolean; onClick: () => void }) {
  return (
    <span className="group/tip relative block">
      <button
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={aria}
        aria-pressed={expanded === undefined ? active : undefined}
        aria-expanded={expanded}
        className={`flex w-full cursor-pointer flex-col items-center gap-1 rounded-[9px] py-2 text-[0.78125rem] font-medium transition-[background-color,color,scale] duration-150 active:scale-[0.96] disabled:cursor-default disabled:opacity-30 disabled:active:scale-100 ${
          active ? 'bg-lime text-forest-deep' : 'text-forest hover:bg-forest/[0.06]'
        }`}
      >
        <I weight="bold" className="size-5" aria-hidden="true" />
        {label}
      </button>
      {tip && !expanded && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute left-full top-1/2 z-20 ml-3 -translate-y-1/2 whitespace-nowrap rounded-[8px] border border-forest/10 bg-paper px-2.5 py-1.5 text-[0.8125rem] font-medium text-forest opacity-0 shadow-[0_8px_30px_-12px_rgba(8,32,25,0.45)] transition-opacity duration-150 group-focus-within/tip:opacity-100 group-hover/tip:opacity-100 group-hover/tip:delay-300"
        >
          {tip}
        </span>
      )}
    </span>
  )
}

const Line = () => <span className="mx-2 my-1 h-px bg-forest/12" aria-hidden="true" />
