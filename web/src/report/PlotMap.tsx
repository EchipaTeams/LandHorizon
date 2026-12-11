import { useEffect, useImperativeHandle, useRef, useState, type CSSProperties, type Ref } from 'react'
import { createPortal } from 'react-dom'
import { Map as MapLibre, Marker, NavigationControl, ScaleControl, setWorkerUrl, type GeoJSONSource, type LayerSpecification } from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre 6 can't find its worker inside a bundle; Vite builds it as its own file and gives us the URL
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import {
  TerraDraw,
  TerraDrawCircleMode,
  TerraDrawFreehandMode,
  TerraDrawModeUndoRedo,
  TerraDrawPolygonMode,
  TerraDrawRectangleMode,
  TerraDrawSelectMode,
  ValidateNotSelfIntersecting,
} from 'terra-draw'
import { TerraDrawMapLibreGLAdapter } from 'terra-draw-maplibre-gl-adapter'
import { ArrowUpRight } from '@phosphor-icons/react'
import { createWater } from './Water'
import { AREA_BBOX, areaHa, centre, formatHa, insideArea, MAX_HA, type FloodMap, type Polygon, type Square } from '../api/display'

setWorkerUrl(workerUrl)

// Esri World Imagery through our ArcGIS Location Platform key (basemaps only, free tier; design-research/basemap-options.md).
// Without a key (a teammate's fresh clone) it falls back to the keyless URL, which Esri's terms don't cover outside Esri apps.
const ESRI_KEY = import.meta.env.VITE_ESRI_KEY as string | undefined
const IMAGERY = ESRI_KEY
  ? `https://ibasemaps-api.arcgis.com/arcgis/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}?token=${ESRI_KEY}`
  : 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}'
const STREET_STYLE = 'https://tiles.openfreemap.org/styles/liberty'

const [W, S, E, N] = AREA_BBOX
const AREA_RING = [[W, S], [E, S], [E, N], [W, N], [W, S]]

export type Shape = 'polygon' | 'rectangle' | 'circle' | 'freehand'
export type Tool = Shape | 'text' | 'edit'

/** Field level: below this zoom a field can't be seen, so drawing waits (a first plot drawn at 5 km came out at 400+ ha) */
export const DRAW_ZOOM = 13
export type Layer = 'satellite' | 'map'
type Note = { lon: number; lat: number; text: string }
export type PlotMapHandle = {
  setTool(tool: Tool | null): void
  undo(): void
  redo(): void
  zoom(): number
  clear(): void
  /** Flies to the browser's location; resolves to a message for the user, or null */
  locate(): Promise<string | null>
  show(plot: Polygon): void
  fitBounds(bbox: [number, number, number, number]): void
  setLayer(layer: Layer): void
  snapshot(plot: Polygon): Promise<string>
  /** Draws where water was seen (null takes it off) and frames the plot above the player */
  showFloods(fm: FloodMap | null, plot: Polygon): void
  /** Crossfades to one flood date (an index into fm.floods) */
  floodDay(index: number): void
  /** Frames the plot and every similar square together */
  frameSquares(): void
}

const lime = '#c5f54a'
// OpenFreeMap serves the fonts for note labels (fetched only once a note exists)
const GLYPHS = 'https://tiles.openfreemap.org/fonts/{fontstack}/{range}.pbf'
// Dot + survey line + the widest label, plus a margin: room the callout needs to the right of the plot
const LABEL_W = 310
// The flood map's map layers; its water is drawn over the map (Water.ts)
const FM_LAYERS = ['fm-not-seen', 'fm-lake']
const FM_SOURCES = FM_LAYERS
const SQUARE_LAYERS = ['similar-fill', 'similar-line', 'similar-pin', 'similar-num']
const NONE: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
/** Grey hatching for the parts no pass could see: unknown, never dry (the report's hatch, as a map pattern) */
function hatch() {
  const c = document.createElement('canvas')
  c.width = c.height = 16
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(8,32,25,0.45)'
  g.fillRect(0, 0, 16, 16)
  g.strokeStyle = 'rgba(238,242,234,0.7)'
  g.lineWidth = 1.5
  for (const o of [-16, 0, 16]) {
    g.beginPath()
    g.moveTo(o, 16)
    g.lineTo(o + 16, 0)
    g.stroke()
  }
  return { width: 16, height: 16, data: new Uint8Array(g.getImageData(0, 0, 16, 16).data.buffer) }
}
const shapeStyles = { fillColor: lime, fillOpacity: 0.18, outlineColor: lime, outlineWidth: 2.5 } as const
const empty: GeoJSON.FeatureCollection = { type: 'FeatureCollection', features: [] }
const hovered = (yes: unknown, no: unknown) => ['case', ['boolean', ['feature-state', 'hover'], false], yes, no] as never

export function PlotMap({
  ref,
  onReady,
  onFinish,
  onEdit,
  onCheck,
  onHistory,
  onZoom,
  canCheck,
  squares,
  highlight,
  onSquare,
  plotLabel = 'Your plot',
  inset,
}: {
  ref: Ref<PlotMapHandle>
  onReady: () => void
  onFinish: (plot: Polygon) => void
  onEdit: (plot: Polygon) => void
  onCheck: () => void
  /** Whether Undo / Redo have something to do right now (Terra Draw's history for the current tool) */
  onHistory: (h: { undo: boolean; redo: boolean }) => void
  /** After every zoom: lets the panel tick "Find your land" only at field level */
  onZoom: (zoom: number) => void
  canCheck: boolean
  /** Similar plots: drawn as white dashed squares with a numbered pin, never like the lime plot */
  squares: Square[]
  /** The square whose card is hovered in the list */
  highlight: string | null
  /** Phones: the top bar and the sheet's peek cover the map's edges; framing keeps the plot in the part between them */
  inset?: { top: number; bottom: number }
  onSquare: (square: Square) => void
  /** The callout's name for the plot on the map: "Better plot 2" when one of the better plots is open */
  plotLabel?: string
}) {
  const box = useRef<HTMLDivElement>(null)
  const map = useRef<MapLibre>(null)
  const draw = useRef<TerraDraw>(null)
  const syncHistory = () => draw.current && onHistory({ undo: draw.current.canUndo(), redo: draw.current.canRedo() })
  const label = useRef<Marker>(null)
  const streetLayers = useRef<string[] | null>(null)
  const tool = useRef<Tool | null>(null)
  const notes = useRef<Note[]>([])
  const clearNotes = useRef<() => void>(() => {})
  // The label must not catch clicks while drawing (only its button does)
  const [labelEl] = useState(() => {
    const el = document.createElement('div')
    el.style.pointerEvents = 'none'
    return el
  })
  const [area, setArea] = useState<{ ha: number; done: boolean; inside: boolean; flip: boolean } | null>(null)
  const lastRing = useRef<number[][] | null>(null)
  const waterSvg = useRef<SVGSVGElement>(null)
  const water = useRef<ReturnType<typeof createWater>>(null)
  // While the flood map is open: its framing, run again when a phone's sheet makes room (the inset changes)
  const fitFloods = useRef<(() => void) | null>(null)
  // Bumped when a plot is finished or shown, so its callout draws itself once (not on every edit drag)
  const [drawn, setDrawn] = useState(0)
  // Phones frame between the top bar and the sheet's peek, with a small margin; desktop keeps its own paddings. Added to
  // each fit, not set with setPadding: that is a jumpTo, and it would stop a fit already flying to a plot
  const insetNow = useRef(inset)
  insetNow.current = inset
  type Pad = { top: number; bottom: number; left: number; right: number }
  const pad = (desktop: Pad | number, small: Pad | number = 28): Pad | number => {
    const i = insetNow.current
    if (!i) return desktop
    const s = typeof small === 'number' ? { top: small, bottom: small, left: small, right: small } : small
    return { ...s, top: s.top + i.top, bottom: s.bottom + i.bottom }
  }
  // The map's click handler is registered once: it reads the latest squares and callback from here
  const latest = useRef({ squares, onSquare })
  useEffect(() => void (latest.current = { squares, onSquare }))

  // Survey callout (like the landing hero): starts on the plot's east-most corner and runs right. When that would run
  // off the map's right edge it starts on the west-most corner and runs left instead, so it is never cut off.
  function placeLabel(ring: number[][], done: boolean) {
    lastRing.current = ring
    if (ring.length < 4) return setArea(null)
    setArea({ ha: areaHa(ring), done, inside: insideArea({ type: 'Polygon', coordinates: [ring as [number, number][]] }), flip: pinLabel(ring) })
  }
  /** Pins the label on the side with room; true = west side, running left */
  function pinLabel(ring: number[][]) {
    const m = map.current!
    const pts = ring.slice(0, -1)
    const east = pts.reduce((a, b) => (b[0] > a[0] ? b : a))
    const west = pts.reduce((a, b) => (b[0] < a[0] ? b : a))
    const right = m.getContainer().clientWidth - m.project(east as [number, number]).x
    // Its real width once drawn (short while drawing, wider with its button); runs left only when the right is too narrow
    // and the left has more room
    const w = labelEl.offsetWidth || LABEL_W
    const flip = right < w && m.project(west as [number, number]).x > right
    label.current!.setLngLat((flip ? west : east) as [number, number]).addTo(m)
    return flip
  }

  useEffect(() => {
    const m = new MapLibre({
      container: box.current!,
      bounds: [W, S, E, N],
      fitBoundsOptions: { padding: pad({ top: 110, bottom: 60, left: 60, right: 60 }, 16) },
      maxZoom: 19,
      attributionControl: { compact: true },
      style: {
        version: 8,
        glyphs: GLYPHS,
        sources: {
          // Notes are map layers (not HTML), so they end up in the PDF snapshot too
          notes: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
          // Similar plots: the squares, and a point in each for its numbered pin (feature id = its number)
          similar: { type: 'geojson', data: empty },
          'similar-pins': { type: 'geojson', data: empty },
          // Esri has no imagery at z19 over Galați (grey tiles); MapLibre stretches z18 instead
          imagery: { type: 'raster', tiles: [IMAGERY], tileSize: 256, maxzoom: 18, attribution: 'Powered by Esri | Imagery: Esri, Maxar, Earthstar Geographics' },
          // A world-sized ring with the pilot area cut out: dims everything we don't cover
          area: {
            type: 'geojson',
            data: { type: 'Polygon', coordinates: [[[-180, -85], [180, -85], [180, 85], [-180, 85], [-180, -85]], AREA_RING.slice().reverse()] },
          },
        },
        layers: [
          { id: 'imagery', type: 'raster', source: 'imagery' },
          { id: 'outside', type: 'fill', source: 'area', paint: { 'fill-color': '#082019', 'fill-opacity': 0.5 } },
          { id: 'edge', type: 'line', source: 'area', paint: { 'line-color': lime, 'line-width': 2, 'line-dasharray': [1, 2] } },
          { id: 'similar-fill', type: 'fill', source: 'similar', paint: { 'fill-color': '#ffffff', 'fill-opacity': hovered(0.3, 0.1) } },
          { id: 'similar-line', type: 'line', source: 'similar', paint: { 'line-color': '#ffffff', 'line-width': hovered(3, 2), 'line-dasharray': [2, 1.5] } },
          {
            id: 'similar-pin',
            type: 'circle',
            source: 'similar-pins',
            paint: { 'circle-radius': hovered(13, 11), 'circle-color': hovered('#082019', '#faf8f2'), 'circle-stroke-color': '#082019', 'circle-stroke-width': 1.5 },
          },
          {
            id: 'similar-num',
            type: 'symbol',
            source: 'similar-pins',
            layout: { 'text-field': ['get', 'n'], 'text-font': ['Noto Sans Bold'], 'text-size': 12, 'text-allow-overlap': true, 'text-ignore-placement': true },
            paint: { 'text-color': hovered('#eef2ea', '#082019') }, // hovered or open: dark pin, never the plot's lime
          },
          { id: 'note-dots', type: 'circle', source: 'notes', paint: { 'circle-radius': 4, 'circle-color': lime, 'circle-stroke-color': '#082019', 'circle-stroke-width': 1.5 } },
          {
            id: 'note-text',
            type: 'symbol',
            source: 'notes',
            layout: { 'text-field': ['get', 'text'], 'text-font': ['Noto Sans Regular'], 'text-size': 13, 'text-anchor': 'left', 'text-offset': [0.8, 0], 'text-allow-overlap': true },
            paint: { 'text-color': '#ffffff', 'text-halo-color': '#082019', 'text-halo-width': 1.6 },
          },
        ],
      },
    })
    m.addControl(new NavigationControl({ showCompass: false }), 'bottom-right')
    m.addControl(new ScaleControl({ unit: 'metric' }), 'bottom-left')
    label.current = new Marker({ element: labelEl, anchor: 'left', offset: [-4, 0] })

    const td = new TerraDraw({
      adapter: new TerraDrawMapLibreGLAdapter({ map: m }),
      modes: [
        new TerraDrawPolygonMode({
          validation: (f, { updateType }) => (updateType === 'provisional' ? { valid: true } : ValidateNotSelfIntersecting(f)),
          styles: { ...shapeStyles, closingPointColor: lime, closingPointOutlineColor: '#082019', closingPointWidth: 6 },
        }),
        new TerraDrawRectangleMode({ styles: shapeStyles }),
        new TerraDrawCircleMode({ styles: shapeStyles }),
        // "Edit corners": drag corners, add one from a midpoint, or drag the whole plot
        new TerraDrawSelectMode({
          allowManualDeselection: false,
          flags: Object.fromEntries(
            ['polygon', 'rectangle', 'circle', 'freehand'].map((mode) => [
              mode,
              { feature: { draggable: true, coordinates: { draggable: true, midpoints: true, deletable: true } } },
            ]),
          ),
          styles: { selectedPolygonColor: lime, selectedPolygonFillOpacity: 0.25, selectedPolygonOutlineColor: lime, selectedPolygonOutlineWidth: 2.5, selectionPointColor: '#ffffff', selectionPointOutlineColor: '#082019', selectionPointWidth: 5 },
        }),
        new TerraDrawFreehandMode({
          validation: (f, { updateType }) => (updateType === 'provisional' ? { valid: true } : ValidateNotSelfIntersecting(f)),
          styles: { ...shapeStyles, closingPointColor: lime, closingPointOutlineColor: '#082019' },
        }),
      ],
      undoRedo: { modeLevel: new TerraDrawModeUndoRedo() },
    })
    m.on('zoomend', () => onZoom(m.getZoom()))
    // Panning can push the label off the edge: pick its side again (only while it is on the map)
    m.on('moveend', () => {
      if (!labelEl.isConnected || !lastRing.current) return
      const flip = pinLabel(lastRing.current)
      setArea((a) => (a && a.flip !== flip ? { ...a, flip } : a))
    })
    m.on('load', () => {
      td.start()
      // The hero's entrance: the photo settles from a slight zoom
      if (matchMedia('(prefers-reduced-motion: no-preference)').matches) {
        m.jumpTo({ zoom: m.getZoom() + 0.6 })
        m.fitBounds([W, S, E, N], { padding: pad({ top: 110, bottom: 60, left: 60, right: 60 }, 16), duration: 1800, easing: (t) => (t === 1 ? 1 : 1 - 2 ** (-10 * t)) })
      }
      onReady()
    })
    const showNotes = () =>
      (m.getSource('notes') as GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: notes.current.map((n) => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [n.lon, n.lat] }, properties: { text: n.text } })),
      })
    m.on('click', (e) => {
      if (tool.current !== 'text') return
      // Clicking an existing note removes it; anywhere else opens a small input there
      const hit = m.queryRenderedFeatures(e.point, { layers: ['note-dots', 'note-text'] })[0]
      if (hit) {
        const [lon, lat] = (hit.geometry as GeoJSON.Point).coordinates
        notes.current = notes.current.filter((n) => n.lon !== lon || n.lat !== lat)
        return showNotes()
      }
      const input = document.createElement('input')
      input.placeholder = 'Note, then Enter'
      input.maxLength = 60
      input.className = 'w-44 rounded-md border border-lime bg-paper px-2 py-1 text-sm text-forest shadow-lg outline-none'
      const pin = new Marker({ element: input, anchor: 'left' }).setLngLat(e.lngLat).addTo(m)
      let done = false
      const commit = (keep: boolean) => {
        if (done) return
        done = true
        if (keep && input.value.trim()) notes.current = [...notes.current, { lon: e.lngLat.lng, lat: e.lngLat.lat, text: input.value.trim() }]
        pin.remove()
        showNotes()
      }
      input.addEventListener('keydown', (k) => (k.key === 'Enter' ? commit(true) : k.key === 'Escape' && commit(false)))
      input.addEventListener('blur', () => commit(true))
      setTimeout(() => input.focus())
    })
    clearNotes.current = () => ((notes.current = []), showNotes())
    // A similar square opens as its own report (not while a tool is in use: then the click belongs to the tool)
    const squareLayers = ['similar-fill', 'similar-pin', 'similar-num']
    m.on('click', squareLayers, (e) => {
      const n = Number(e.features?.[0]?.id)
      const square = latest.current.squares[n - 1]
      if (!tool.current && square) latest.current.onSquare(square)
    })
    m.on('mouseenter', squareLayers, () => void (tool.current || (m.getCanvas().style.cursor = 'pointer')))
    m.on('mouseleave', squareLayers, () => void (tool.current || (m.getCanvas().style.cursor = '')))
    td.on('change', () => {
      const mode = td.getMode()
      if (mode === 'static') return
      const f = td.getSnapshot().find((x) => x.geometry.type === 'Polygon')
      if (!f) return
      placeLabel((f.geometry as Polygon).coordinates[0], mode === 'select')
      if (mode === 'select') onEdit(f.geometry as Polygon)
    })
    td.on('history', syncHistory)
    td.on('finish', (id) => {
      const f = td.getSnapshotFeature(id)
      td.setMode('static')
      syncHistory() // a finished shape has nothing left to undo corner by corner
      if (f?.geometry.type !== 'Polygon') return
      placeLabel((f.geometry as Polygon).coordinates[0], true)
      setDrawn((n) => n + 1)
      onFinish(f.geometry as Polygon)
    })
    map.current = m
    draw.current = td
    water.current = createWater(m, waterSvg.current!)
    return () => {
      water.current?.clear()
      td.stop()
      m.remove()
    }
    // Mount once; onFinish only calls setState-based code, so the first one stays correct
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => void fitFloods.current?.(), [inset?.bottom])

  function frame() {
    const squares = latest.current.squares
    if (!squares.length) return
    const pts = [...(lastRing.current ?? []), ...squares.flatMap((sq) => sq.polygon.coordinates[0])]
    const lons = pts.map((p) => p[0])
    const lats = pts.map((p) => p[1])
    map.current!.fitBounds([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], { padding: pad({ top: 120, bottom: 70, left: 130, right: 130 }, 40), maxZoom: 16 })
  }

  // Similar plots arrive (or go): draw them, then frame the plot and every square together
  useEffect(() => {
    const m = map.current!
    const draw = () => {
      ;(m.getSource('similar') as GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: squares.map((sq, i) => ({ type: 'Feature', id: i + 1, geometry: sq.polygon, properties: {} })),
      })
      ;(m.getSource('similar-pins') as GeoJSONSource).setData({
        type: 'FeatureCollection',
        features: squares.map((sq, i) => ({ type: 'Feature', id: i + 1, geometry: { type: 'Point', coordinates: centre(sq.polygon.coordinates[0]) }, properties: { n: String(i + 1) } })),
      })
      frame()
    }
    if (m.getSource('similar')) draw()
    else m.once('load', draw)
  }, [squares])

  // A hovered card lights up its square and pin
  useEffect(() => {
    const m = map.current!
    if (!m.getSource('similar')) return
    squares.forEach((sq, i) => {
      for (const source of ['similar', 'similar-pins']) m.setFeatureState({ source, id: i + 1 }, { hover: sq.id === highlight })
    })
  }, [squares, highlight])

  useImperativeHandle(ref, () => ({
    setTool(t) {
      if (!draw.current!.enabled) return void map.current!.once('load', () => this.setTool(t)) // same as show()
      const td = draw.current!
      tool.current = t
      if (t && t !== 'text' && t !== 'edit') {
        td.clear()
        label.current!.remove()
        setArea(null)
      }
      td.setMode(t && t !== 'text' ? (t === 'edit' ? 'select' : t) : 'static')
      if (t === 'edit') {
        const f = td.getSnapshot().find((x) => x.geometry.type === 'Polygon')
        if (f) td.selectFeature(f.id!)
      }
      // Leaving a shape tool half-way (Esc, or another tool) drops the unfinished shape: drop its label too
      if (!td.getSnapshot().some((x) => x.geometry.type === 'Polygon')) {
        label.current!.remove()
        setArea(null)
      }
      map.current!.getCanvas().style.cursor = t === 'text' ? 'text' : ''
      syncHistory()
    },
    undo() {
      draw.current!.undo()
    },
    zoom() {
      return map.current!.getZoom()
    },
    redo() {
      draw.current!.redo()
    },
    clear() {
      draw.current!.clear()
      draw.current!.setMode('static')
      syncHistory()
      label.current!.remove()
      setArea(null)
      clearNotes.current()
    },
    locate() {
      return new Promise((resolve) => {
        if (!navigator.geolocation) return resolve('This browser cannot share its location.')
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => {
            map.current!.flyTo({ center: [coords.longitude, coords.latitude], zoom: 16 })
            const here = { type: 'Polygon' as const, coordinates: [[[coords.longitude, coords.latitude] as [number, number]]] }
            resolve(insideArea(here) ? null : 'You are outside the Galați pilot area, so plots here cannot be checked yet.')
          },
          () => resolve('Location is blocked. Allow it in the browser, or search for a place instead.'),
          { timeout: 10_000 },
        )
      })
    },
    show(plot) {
      const td = draw.current!
      // Picked before the map finished loading (slow network): Terra Draw only works after start(), on 'load'
      if (!td.enabled) return void map.current!.once('load', () => this.show(plot))
      td.clear()
      td.addFeatures([{ type: 'Feature', geometry: plot, properties: { mode: 'polygon' } }])
      placeLabel(plot.coordinates[0], true)
      setDrawn((n) => n + 1)
      const lons = plot.coordinates[0].map((p) => p[0])
      const lats = plot.coordinates[0].map((p) => p[1])
      map.current!.fitBounds([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], { padding: pad(160, 48), maxZoom: 17 })
    },
    fitBounds(bbox) {
      map.current!.fitBounds(bbox, { padding: pad(80, 24), maxZoom: 16 })
    },
    frameSquares: frame,
    async snapshot(plot) {
      const m = map.current!
      // The PDF caption explains the outline only: no water and no better-plot squares on the photo
      const hidden = [...FM_LAYERS, ...SQUARE_LAYERS].filter((id) => m.getLayer(id))
      for (const id of hidden) m.setLayoutProperty(id, 'visibility', 'none')
      // Frame the plot and every note, so the notes end up in the PDF too
      const lons = [...plot.coordinates[0].map((p) => p[0]), ...notes.current.map((n) => n.lon)]
      const lats = [...plot.coordinates[0].map((p) => p[1]), ...notes.current.map((n) => n.lat)]
      m.fitBounds([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], { padding: 90, maxZoom: 18, animate: false })
      await new Promise((r) => (m.once('idle', r), m.triggerRepaint()))
      // Read the canvas inside a render event: WebGL clears it afterwards (no preserveDrawingBuffer needed)
      const image = await new Promise<string>((r) => (m.once('render', () => r(m.getCanvas().toDataURL('image/jpeg', 0.9))), m.triggerRepaint()))
      for (const id of hidden) m.setLayoutProperty(id, 'visibility', 'visible')
      return image
    },
    showFloods(fm, plot) {
      const m = map.current!
      for (const id of FM_LAYERS) if (m.getLayer(id)) m.removeLayer(id)
      for (const id of FM_SOURCES) if (m.getSource(id)) m.removeSource(id)
      labelEl.style.visibility = fm ? 'hidden' : '' // the player names what is on the map; the plot's label would sit under it
      fitFloods.current = null
      if (!fm) return water.current!.clear()
      if (!m.hasImage('fm-hatch')) m.addImage('fm-hatch', hatch(), { pixelRatio: 2 })
      m.addSource('fm-not-seen', { type: 'geojson', data: fm.not_seen ?? NONE })
      m.addSource('fm-lake', { type: 'geojson', data: fm.permanent_water ?? NONE })
      // Above the plot's lime fill, which would tint them green; the water itself is drawn over the map (Water.ts)
      m.addLayer({ id: 'fm-not-seen', type: 'fill', source: 'fm-not-seen', paint: { 'fill-pattern': 'fm-hatch' } })
      m.addLayer({ id: 'fm-lake', type: 'fill', source: 'fm-lake', paint: { 'fill-color': '#d7e6f1', 'fill-opacity': 0.85 } })
      water.current!.show(fm, plot)
      const lons = plot.coordinates[0].map((p) => p[0])
      const lats = plot.coordinates[0].map((p) => p[1])
      // The plot right of the date (top left), above the timeline (bottom); on a phone, between the date and the player card
      // (the inset already clears the bar and the sheet; the player stands 50 px taller than the tools it replaces)
      fitFloods.current = () =>
        m.fitBounds([Math.min(...lons), Math.min(...lats), Math.max(...lons), Math.max(...lats)], {
          padding: pad({ top: 110, bottom: 200, left: 430, right: 100 }, { top: 140, bottom: 56, left: 20, right: 20 }),
          maxZoom: 17.5,
        })
      fitFloods.current()
    },
    floodDay(index) {
      water.current!.day(index)
    },
    async setLayer(layer) {
      const m = map.current!
      // The street map is fetched only the first time someone asks for it
      if (layer === 'map' && !streetLayers.current) {
        const style = await (await fetch(STREET_STYLE)).json()
        m.setGlyphs(style.glyphs)
        m.setSprite(style.sprite)
        for (const [id, src] of Object.entries(style.sources)) m.addSource(id, src as never)
        streetLayers.current = (style.layers as LayerSpecification[]).map((l) => (m.addLayer(l, 'outside'), l.id))
      }
      m.setLayoutProperty('imagery', 'visibility', layer === 'satellite' ? 'visible' : 'none')
      for (const id of streetLayers.current ?? []) m.setLayoutProperty(id, 'visibility', layer === 'map' ? 'visible' : 'none')
    },
  }))

  return (
    <>
      <div ref={box} className="size-full" />
      <svg ref={waterSvg} aria-hidden="true" style={{ display: 'none' }} className="pointer-events-none absolute inset-0 size-full" />
      {area &&
        !(inset && area.done) &&
        createPortal(
          // Like the hero's callouts: the corner pings, the survey line draws out, then the label rises in
          // Flipped (west side): the row runs right-to-left and slides left by its width, so the dot stays on the corner
          <div
            key={area.done ? drawn : 'drawing'}
            className={`flex items-center ${area.flip ? 'flex-row-reverse' : ''}`}
            style={area.flip ? { transform: 'translateX(calc(-100% + 8px))' } : undefined}
          >
            <span className="relative size-2 shrink-0 rounded-full bg-lime ring-2 ring-forest-deep/40">
              {area.done && <span className="lh-ping absolute inset-0 rounded-full bg-lime" />}
            </span>
            <span className={`dots-x w-12 shrink-0 text-white/80 max-lg:w-6 ${area.done ? 'lh-draw' : ''}`} style={area.flip ? { transformOrigin: 'right center' } : undefined} />
            <div style={{ '--d': '160ms', '--y': '6px' } as CSSProperties} className={`${area.done ? 'lh-in' : ''} max-w-[230px] rounded-[10px] border border-forest/10 bg-paper/95 px-3.5 py-2.5 text-forest shadow-[0_8px_30px_-12px_rgba(8,32,25,0.45)]`}>
              <p className="text-[0.75rem] text-ink-mute">{area.done ? plotLabel : 'Drawing…'}</p>
              <p className="tabular font-display text-[1.5rem] leading-tight">{formatHa(area.ha)}</p>
              {/* Problems show right here, before anyone presses Check */}
              {area.done && !area.inside && (
                <p className="mt-1 text-[0.8125rem] font-medium leading-snug text-[#9b2018]">Outside the covered area. Draw it inside the dotted line.</p>
              )}
              {/* Live while drawing: the limit shows the moment the shape grows past it */}
              {area.inside && area.ha > MAX_HA && (
                <p className="mt-1 text-[0.8125rem] font-medium leading-snug text-[#9b2018]">Too large: the limit is {MAX_HA} ha. Zoom in and draw just your plot.</p>
              )}
              {area.done && area.inside && area.ha <= MAX_HA && canCheck && (
                <button
                  type="button"
                  onClick={onCheck}
                  className="group pointer-events-auto mt-2 inline-flex h-9 cursor-pointer items-center gap-2.5 rounded-lg bg-lime pl-3.5 pr-1 text-[0.875rem] font-medium text-forest-deep transition-colors hover:bg-[#d2fa66]"
                >
                  Check this plot
                  <span className="grid size-7 place-items-center rounded-[5px] bg-forest-deep text-lime">
                    <ArrowUpRight weight="bold" className="size-3.5 transition-transform duration-300 ease-(--ease-out-expo) group-hover:rotate-45" />
                  </span>
                </button>
              )}
            </div>
          </div>,
          labelEl,
        )}
    </>
  )
}
