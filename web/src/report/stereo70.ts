// Stereo 70 (EPSG:3844), the projection Romanian surveyors work in, from WGS 84 lon/lat. For finding the plot, never
// for boundaries: the datum shift alone is good to about 3 m, and the outline is drawn by hand.
// The EPSG:3844 record's parameters, as PROJ reads them; stereo70.test.ts checks them against PROJ's own answers.
const RAD = Math.PI / 180
const WGS = { a: 6378137, f: 1 / 298.257223563 }
const KRASS = { a: 6378245, f: 1 / 298.3 } // Krassowsky 1940
const SEC = RAD / 3600
const SHIFT = [2.329, -147.042, -92.08] // Stereo 70's datum to WGS 84: metres, then rotations and scale
const [RX, RY, RZ] = [-0.309 * SEC, 0.325 * SEC, 0.497 * SEC]
const M = 1 + 5.69e-6

/** WGS 84 lon/lat in degrees -> latitude and longitude in radians on the Krassowsky ellipsoid */
function toKrassowsky(lon: number, lat: number): [number, number] {
  const [l, p] = [lon * RAD, lat * RAD]
  const e2 = WGS.f * (2 - WGS.f)
  const n = WGS.a / Math.sqrt(1 - e2 * Math.sin(p) ** 2)
  const [x, y, z] = [n * Math.cos(p) * Math.cos(l), n * Math.cos(p) * Math.sin(l), n * (1 - e2) * Math.sin(p)].map((v, i) => (v - SHIFT[i]) / M)
  // The inverse rotation is the transpose (the angles are tiny)
  const [X, Y, Z] = [x + RZ * y - RY * z, -RZ * x + y + RX * z, RY * x - RX * y + z]
  const k2 = KRASS.f * (2 - KRASS.f)
  const r = Math.hypot(X, Y)
  let phi = Math.atan2(Z, r * (1 - k2))
  for (let i = 0; i < 5; i++) phi = Math.atan2(Z + (k2 * KRASS.a * Math.sin(phi)) / Math.sqrt(1 - k2 * Math.sin(phi) ** 2), r)
  return [phi, Math.atan2(Y, X)]
}

// Oblique stereographic (EPSG method 9809): origin 46° N 25° E, scale 0.99975, false origin 500 km / 500 km
const E2 = KRASS.f * (2 - KRASS.f)
const E = Math.sqrt(E2)
const [P0, L0, K0, FALSE] = [46 * RAD, 25 * RAD, 0.99975, 500000]
const s0 = Math.sin(P0)
const R = (KRASS.a * Math.sqrt(1 - E2)) / (1 - E2 * s0 ** 2) // the mean radius at the origin, √(ρν)
const N = Math.sqrt(1 + (E2 * Math.cos(P0) ** 4) / (1 - E2))
const w = (s: number) => (((1 + s) / (1 - s)) * ((1 - E * s) / (1 + E * s)) ** E) ** N
const sChi = (w(s0) - 1) / (w(s0) + 1)
const C = ((N + s0) * (1 - sChi)) / ((N - s0) * (1 + sChi))
const CHI0 = Math.asin((C * w(s0) - 1) / (C * w(s0) + 1))

/** [north (X), east (Y)] in metres: Romanian surveyors write X for north */
export function stereo70([lon, lat]: number[]): [number, number] {
  const [phi, lam] = toKrassowsky(lon, lat)
  const wi = C * w(Math.sin(phi))
  const chi = Math.asin((wi - 1) / (wi + 1))
  const d = N * (lam - L0)
  const b = 1 + Math.sin(chi) * Math.sin(CHI0) + Math.cos(chi) * Math.cos(CHI0) * Math.cos(d)
  return [
    FALSE + (2 * R * K0 * (Math.sin(chi) * Math.cos(CHI0) - Math.cos(chi) * Math.sin(CHI0) * Math.cos(d))) / b,
    FALSE + (2 * R * K0 * Math.cos(chi) * Math.sin(d)) / b,
  ]
}
