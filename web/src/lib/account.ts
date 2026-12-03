// Demo account for demo day: no server, no database. Everything lives in this browser's localStorage.
// shortcut: a check in the browser that anyone can bypass with devtools; real accounts need the backend (users + storage)
import { isEvidence, isPolygon, type Evidence, type Polygon } from '../api/display.ts'

export const DEMO_EMAIL = 'demo@landhorizon.eu'
// SHA-256 of the demo password, so the password itself is never in the shipped code
const DEMO_HASH = '0805a7cd1b3bba6bfa181446d9ab83fba3d728c7560bc179cb52db9f800eaaf0'

const SESSION_KEY = 'landhorizon.session'
const TRIES_KEY = 'landhorizon.tries'
const REPORTS_KEY = 'landhorizon.reports'
const SESSION_MS = 8 * 60 * 60 * 1000 // log in again after 8 hours
const MAX_TRIES = 5
const LOCK_MS = 30 * 1000

export async function sha256(text: string): Promise<string> {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export type Tries = { n: number; until: number }
/** Milliseconds before another try is allowed (0 = go ahead) */
export const lockLeft = (t: Tries, now: number) => Math.max(0, t.until - now)
/** Every 5th wrong try locks the form for 30 seconds */
export function afterFail(t: Tries, now: number): Tries {
  const n = t.n + 1
  return n >= MAX_TRIES ? { n: 0, until: now + LOCK_MS } : { n, until: 0 }
}

export function read<T>(key: string, fallback: T): T {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '') ?? fallback
  } catch {
    return fallback
  }
}
export function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
    return true
  } catch {
    return false // private window or storage full
  }
}

/** Resolves to an error message for the form, or null when logged in */
export async function logIn(email: string, password: string): Promise<string | null> {
  const now = Date.now()
  const tries = read<Tries>(TRIES_KEY, { n: 0, until: 0 })
  const wait = lockLeft(tries, now)
  if (wait) return `Too many tries. Wait ${Math.ceil(wait / 1000)} seconds, then try again.`
  if (email.trim().toLowerCase() !== DEMO_EMAIL || (await sha256(password)) !== DEMO_HASH) {
    write(TRIES_KEY, afterFail(tries, now))
    return "That email and password don't match."
  }
  localStorage.removeItem(TRIES_KEY)
  return write(SESSION_KEY, { email: DEMO_EMAIL, until: now + SESSION_MS }) ? null : 'This browser blocks saving, so logging in does not work here.'
}

/** The logged-in email, or null (an expired session logs out by itself) */
export function currentUser(): string | null {
  const s = read<{ email?: unknown; until?: unknown } | null>(SESSION_KEY, null)
  if (s && s.email === DEMO_EMAIL && typeof s.until === 'number' && s.until > Date.now()) return s.email
  if (s) logOut()
  return null
}

export function logOut() {
  try {
    localStorage.removeItem(SESSION_KEY)
  } catch {
    // nothing to clear
  }
}

/** One checked plot: what the report view, the PDF and My reports all show */
export type Report = { at: string; plot: Polygon; data: Evidence; place: string | null; mock: boolean }
export type SavedReport = Report & { id: string }

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null
/** Anyone can edit localStorage, so only well-formed reports get through (a broken one would crash the report view) */
export function parseReports(raw: unknown): SavedReport[] {
  if (!Array.isArray(raw)) return []
  return raw.filter(
    (r): r is SavedReport =>
      isObj(r) &&
      typeof r.id === 'string' &&
      typeof r.at === 'string' &&
      !Number.isNaN(Date.parse(r.at)) &&
      (r.place === null || typeof r.place === 'string') &&
      typeof r.mock === 'boolean' &&
      isPolygon(r.plot) &&
      isEvidence(r.data),
  )
}

export const loadReports = () => parseReports(read<unknown>(REPORTS_KEY, []))
/** Newest first. False when the browser refused to save. */
// The newest 50: localStorage holds about 5 MB and a report is a few KB, so a long demo can't fill it and make saving fail
export const saveReport = (r: SavedReport) => write(REPORTS_KEY, [r, ...loadReports()].slice(0, 50))
export const deleteReport = (id: string) => write(REPORTS_KEY, loadReports().filter((r) => r.id !== id))
