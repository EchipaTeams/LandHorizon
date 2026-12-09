# Sending a plot: frontend ↔ backend

For the agents working on either side. The website (`EchipaTeams/demo-repository`) sends the plot the user drew, and the API (`api/main.py`) answers with what satellites measured there. This file covers only that exchange. The contract's fields are not repeated here: they live in the Pydantic models in `api/main.py` (browse them at `/docs`), and the website's types are generated from them ([web/README.md](../web/README.md#generated-files)).

## The request
`POST /evidence`, `Content-Type: application/json`. The body is a **GeoJSON Polygon geometry** and nothing else:

```json
{"type": "Polygon",
 "coordinates": [[[27.695819, 45.688913], [27.69659, 45.688909], [27.696601, 45.689809],
                  [27.69583, 45.689813], [27.695819, 45.688913]]]}
```

- **Only the geometry, never the Feature.** Send `feature.geometry`. A `Feature`, `FeatureCollection` or `MultiPolygon` gets a 422.
- **`[lon, lat]`, WGS84 (EPSG:4326)**, the order MapLibre uses. Swapped coordinates land outside the area and get a 422.
- **The ring is closed:** at least 4 points, the last equal to the first. Extra rings are holes; their area is subtracted.
- **One polygon per request.** The user draws one plot at a time.
- **The area of interest is Galați, `[27.5, 45.35, 28.25, 45.85]`** (west, south, east, north). The whole plot must be inside it.

## The responses
| Status | Meaning | The website shows |
|---|---|---|
| 200 | An `Evidence` JSON | The result. A layer with `status: "unknown"` (or a `null` value) is shown as **Unknown**, never as low risk or 0 % |
| 422 | Wrong body shape, or part of the plot is outside the covered area. `detail` says which | "Draw the plot inside the area of interest", or the validation message |
| 503 | A data layer (COG) is missing on the server | A server error. Never mock data, never "unknown": unknown means the satellites didn't see the plot |
| 429 | Too many requests (the deployed proxy's rate limit, see *Deployment*) | "Too many requests, try again in a minute". Never mock data, never "unknown" |

## Frontend rules
- Call the API through the generated client types (`Polygon` request, `Evidence` response). Never hand-write them; regenerate after any change to `api/main.py`.
- Call `/evidence` by its relative path. In development the Vite server proxies it to `http://127.0.0.1:8000`; when deployed, see *Deployment* below.
- Block self-intersecting polygons (a "bow tie") before sending. The backend doesn't check for them, and its area and pixel counts would be wrong.
- Mock mode is a manual developer toggle, never a fallback when a request fails. While it is on, every view and the printed PDF show a **MOCK** label.

```ts
const res = await fetch("/evidence", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(feature.geometry),
});
if (res.status === 422) { /* plot outside the area, or a bad shape: show detail */ }
else if (res.status === 503) { /* server not ready: show as an error */ }
else if (res.ok) { const evidence: Evidence = await res.json(); /* render */ }
```

## The flood map: where on the plot, date by date (`POST /flood-map`)
**Added 7 Dec 2026 (Sover), a contract addition:** `/evidence` doesn't change. **Asked for on the website** (Sover): when a user selects a plot, the map shows **where on the plot** water was seen, **one flood date at a time**, with **previous / next buttons** that jump straight from one flood date to the next, in time order. Not all dates at once by default, and no stepping through empty days in between: the buttons skip to the dates when a flood was seen. **For the frontend agent:** build exactly the behaviour in *What the website must do* below.

### Request and answer
- **Request:** the same `Polygon` as `/evidence` (same rules: only the geometry, `[lon, lat]`, closed ring, inside the area). Send it **after** `/evidence` has answered 200, with the same geometry.
- **Answer:** a `FloodMap` JSON (Pydantic model in `api/main.py`; regenerate the types from `/openapi.json`, never hand-write them):

```json
{"status": "measured", "period_start": "2015-01-01", "period_end": "2025-04-13",
 "floods": {"type": "FeatureCollection", "features": [
   {"type": "Feature",
    "geometry": {"type": "MultiPolygon", "coordinates": [[[[27.738265, 45.771904], [27.738263, 45.771724], "…"]]]},
    "properties": {"index": 0, "date": "2024-05-25", "wet_fraction": 0.203, "cropland_share": 0.0}},
   {"type": "Feature", "geometry": {"type": "MultiPolygon", "coordinates": ["…"]},
    "properties": {"index": 1, "date": "2024-08-09", "wet_fraction": 0.09, "cropland_share": 0.0}}]},
 "not_seen": {"type": "MultiPolygon", "coordinates": ["…"]},
 "permanent_water": null}
```
(plot `edge-65` of `data/sample/plots.geojson`, coordinates shortened)

| Field | Meaning |
|---|---|
| `status` | The same as `/evidence`'s `flood.status`. `unknown`: too little of the plot was seen, so `floods.features` is empty |
| `period_start`, `period_end` | The flood history's period, both days inclusive, as in `/evidence` |
| `floods` | A GeoJSON **FeatureCollection**, one Feature per flood date, **oldest first**. Its dates, their order and their cropland shares are exactly `/evidence`'s `flood.flood_dates` and `flood.cropland_share` (tested on the 29 sample plots) |
| `floods.features[i].geometry` | GeoJSON **MultiPolygon**, WGS84 lon/lat: the plot's pixels seen wet that day by any satellite pass of the day |
| `…properties.index` | The feature's place in the list, 0 = oldest. **This is what previous / next step through** |
| `…properties.date` | The flood date, `YYYY-MM-DD` |
| `…properties.wet_fraction` | Share of the plot's observed pixels seen wet that day, 0 to 1: "water on 20 % of the plot" |
| `…properties.cropland_share` | That date's cropland share, the same value as in `/evidence` (rules for showing it in [architecture.md](architecture.md#the-evidence-contract), flood fields). `null` = no land-cover data: say nothing about land cover |
| `not_seen` | GeoJSON MultiPolygon of the plot's pixels **no pass could see** (GFM excluded them: high ground, buildings, forest, radar shadow). **Unknown, never dry.** `null` when every pixel was seen |
| `permanent_water` | GeoJSON MultiPolygon of the plot's lake or river (ESA WorldCover) never seen flooded: floods aren't measured there. `null` when there is none |

- **Errors** are `/evidence`'s: 422 (outside the area, bad shape), 503 (a data layer missing on the server), 429 (rate limit). Show them as for `/evidence`; never draw a map from mock data and never show an error as "no flood".

### What the website must do
1. **Draw the plot's flood areas on the report map** (MapLibre) when the plot is selected or drawn. One `geojson` source holding `floods` as it comes, with a `fill` layer (and a thin `line` layer for edges) **filtered to one date**: `map.setFilter('flood-fill', ['==', ['get', 'index'], current])`. Draw the plot's own outline above it: the flood squares are whole 10 m pixels, so they can reach a few metres past the plot's edge.
2. **Previous / next buttons step through the flood dates in time order.** Keep `current`, an index into `floods.features`:
   - Start on the **oldest** date (`index` 0). Next goes to `index + 1`, previous to `index - 1`; nothing wraps around.
   - Disable previous on the oldest date and next on the newest.
   - Show the date and where it is in the list, e.g. **"18 April 2015 · flood 1 of 5"**, and the wet share ("water seen on 37 % of the plot").
   - Show the cropland caveat **for that date only**, with the wording rules in architecture.md (high share: "This detection was on farmland, where radar flood detections can include false alarms."; low: "This detection was mostly not on farmland, so it doesn't look like the known farmland false alarm."; `null`: nothing). Never call a date a "false alarm".
   - The dates are the same ones the report lists, so a click on a date in the report's list can jump the map to it (`current = i`).
   - Keyboard: the buttons are real `<button>`s with labels ("Previous flood", "Next flood"); the left and right arrow keys may step too.
3. **No flood dates** (`status` `measured`, `floods.features` empty): no buttons; say "No flood seen on this plot, {period_start} – {period_end}". Not "safe" or "no risk".
4. **`status` `unknown`:** no buttons and no flood areas; say the flood history is unknown, as the report already does.
5. **Always draw `not_seen`** (when not `null`), on every date, with its own style (e.g. grey hatching) and a legend entry "Not seen by the satellite: unknown". A part of the plot left blank must never read as dry. Draw `permanent_water` the same way with "Lake or river: floods not measured here".
6. **Optional overview:** all dates at once is the same layer without the filter, at low opacity, so places flooded often look darker. It is an extra, not the default view: the default is one date at a time.
7. **The printed PDF** may show the map on one date (the one on screen) with its label; it needs no buttons.

### Calling it
```ts
const res = await fetch("/flood-map", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(feature.geometry),   // the same geometry sent to /evidence
});
if (res.ok) {
  const floodMap: FloodMap = await res.json();
  map.addSource("floods", { type: "geojson", data: floodMap.floods });
  map.addLayer({ id: "flood-fill", type: "fill", source: "floods", paint: { "fill-color": "#2b7bd6", "fill-opacity": 0.55 },
                 filter: ["==", ["get", "index"], 0] });
  // not_seen / permanent_water: their own sources when not null, e.g. { type: "geojson", data: floodMap.not_seen }
}
```

### Setup and limits
- **Same origin, like `/evidence`:** add `/flood-map` next to `/evidence` in the Vite dev proxy (`server.proxy` in `vite.config.ts`) and in the website's `vercel.json` rewrites (to `https://api.landhorizon.eu/flood-map`). The Caddyfile already lets it through.
- **Rate limit:** it shares `/evidence`'s budget (10 a minute per visitor, 30 for everyone), so one report costs 2 of the 10. Call it once per plot, not once per date: the answer holds every date.
- **Cost:** on the 29 sample plots, 0.1–0.9 s (median 0.24 s) and 0.3–55 kB (the most: a 100 ha plot with 9 dates).
- **Resolution:** GFM maps floods at 20 m; the API stores them on a 10 m grid, so the shapes are made of 10 m squares and are good to about 20 m. Say "where water was seen", not an exact flood line.
- **Mock mode:** there's no mock flood map (it would need the plot's own shape). In mock mode don't call `/flood-map`; show the map controls off with the MOCK label, and build against a local API (`API_URL=http://127.0.0.1:8000 npm run dev`).

## Backend rules
- The request and response shapes are the `Polygon`, `Evidence` and `FloodMap` models in `api/main.py`. Changing any of them is a **contract change**: say so in the PR, get the lead's review, update [architecture.md](architecture.md#the-evidence-contract) in the same commit, and tell the frontend to regenerate its types.
- Missing data stays `unknown` with `null` values, never 0 or a low value.
- A missing COG answers 503, never "unknown". A plot not wholly inside every layer answers 422 with a message naming the layer.
- Keep the tests in `api/test_main.py` passing (`uv run pytest`); add one for every new rule.
- `/flood-map` and `/evidence` share their flood rules (`flood_pixels()` in `api/main.py`): change them there, once, and both stay in step. `api/test_plots.py` checks on the sample plots that the map's dates and cropland shares are the report's.

## Deployment
The API has no CORS setting, and needs none: the browser only ever calls `/evidence` on the website's own address. Don't add a CORS setting that allows every origin (`*`).

**Decided (G4, approved by the lead on 2 Dec 2026):** the website runs on Vercel at `landhorizon.eu`; `vercel.json` in the website repo **rewrites** `/evidence` to `https://api.landhorizon.eu/evidence`, server to server, so the frontend code above doesn't change. `/similar` and `/flood-map` need the same rewrite. The API runs on an Azure VM behind Caddy (`Caddyfile`, `docker-compose.yml`), which also serves `/docs` and `/openapi.json` and answers 404 to anything else. Caddy gets the HTTPS certificate for `api.landhorizon.eu` by itself.

**Rate limits on `/evidence`** (in Caddy, the condition the website team set for switching mock mode off): at most 10 requests a minute per visitor (keyed on `X-Forwarded-For`, which Vercel sets to the visitor's IP) and 30 a minute in total. One request takes about 1.5–2 s on one worker, and the total cap also holds for a caller who forges the header. Over the limit the answer is **429** with a JSON `detail` and a `Retry-After` header: show it as "too many requests, try again in a minute", never as mock data or unknown.

**Replaced:** the one-domain proposal of 28 Nov (Caddy serving the website's build too). The website was already live on Vercel, and it is three pages (`/`, `/report`, `/login`), which Caddy's single-page fallback would have served as the landing page.
