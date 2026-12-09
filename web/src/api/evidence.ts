import { errorMessage, isEvidence, isFloodMap, isSquares, type Evidence, type Polygon } from './display'
import mock from './mock.json'

/** Developer-only switch (VITE_MOCK=1). Never a fallback: when the API fails, the user sees the error. */
export const MOCK = import.meta.env.VITE_MOCK === '1'

type Result<T> = { ok: true; data: T } | { ok: false; message: string }

/** One POST per plot, same origin: Vite (dev) and Vercel (prod) forward /evidence to the API. */
export async function getEvidence(plot: Polygon, signal?: AbortSignal): Promise<Result<Evidence>> {
  if (MOCK) return { ok: true, data: mock as Evidence }
  return post('/evidence', plot, isEvidence, signal)
}

/** Where on the plot water was seen, date by date. Never in mock mode: there is no mock flood map. */
export const getFloodMap = (plot: Polygon, signal?: AbortSignal) => post('/flood-map', plot, isFloodMap, signal)

/** Better plots nearby (POST /similar). No mock answer: the list says so instead. */
export const getSimilar = (plot: Polygon) => post('/similar', plot, isSquares)

async function post<T>(path: string, plot: Polygon, valid: (x: unknown) => x is T, signal?: AbortSignal): Promise<Result<T>> {
  let res: Response
  try {
    res = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(plot), signal })
  } catch {
    return { ok: false, message: errorMessage(0) }
  }
  const body = await res.json().catch(() => null)
  if (res.ok) return valid(body) ? { ok: true, data: body } : { ok: false, message: errorMessage(res.status) }
  // The API always answers errors in JSON; anything else came from the proxy, i.e. the API is unreachable.
  // Except 429: the server's rate limit may answer in plain text, and "wait a minute" is the right message then.
  const reached = body !== null || res.status === 429
  return { ok: false, message: errorMessage(reached ? res.status : 0, body?.detail) }
}

/** "Pechea, Galați": the village or town at the middle of the plot, from OpenStreetMap (one request per check) */
export async function placeName(plot: Polygon): Promise<string | null> {
  const pts = plot.coordinates[0].slice(0, -1)
  const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length
  try {
    // 1.5 s at most: the report waits for this, so a slow or rate-limited Nominatim must not hold it back for long
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&lat=${lat}&lon=${lon}`, { signal: AbortSignal.timeout(1500) })
    const a = (await r.json()).address ?? {}
    const where = a.village ?? a.town ?? a.city ?? a.municipality
    return where ? [where, a.county].filter(Boolean).join(', ') : null
  } catch {
    return null // a missing place name never blocks the report
  }
}
