# LandHorizon Web (`web/`)

Frontend UI/UX for LandHorizon: draw or select a land plot on a map, inspect satellite-measured flood history (Sentinel-1 / Copernicus GFM), terrain height above nearest drainage (HAND), and ground motion (EGMS), and print a PDF evidence report.

**Where the code lives:** in this folder, copied from [`EchipaTeams/demo-repository`](https://github.com/EchipaTeams/demo-repository) (private, where the website is developed). This file records the frontend decisions for the backend team and the lead, and how the website talks to the API.

## Milestone 3 UI/UX Architecture Decisions

1. **React + TypeScript (Vite):**
   - The client types (`Polygon` request, `Evidence` response) are **generated** from the API's OpenAPI schema with [`openapi-typescript`](https://openapi-ts.dev/), never written by hand. The Pydantic models in [`api/main.py`](../api/main.py) stay the only copy of the contract ([architecture](../docs/architecture.md#the-evidence-contract)). When the contract changes, regenerating the types turns every place the website uses an old field into a TypeScript error. See *Generated files*.
   - Map rendering and polygon drawing powered by **MapLibre GL** (open-source, token-free) centered on the Galați pilot AOI (`[27.5, 45.35, 28.25, 45.85]`).

2. **Tailwind CSS:**
   - Utility-first styling for the split-screen map + evidence panel layout.
   - Dedicated `@media print` styles so the evidence view exports cleanly to PDF via the browser's native print dialog (`window.print()`).

3. **Example plots (`public/sample-plots.geojson`):**
   - Alongside drawing on the map, the menu opens 15 places that each show a clear answer, grouped by their `expect` field: 11 of the API's 29 test plots and 4 with both water seen and moving ground. The other 18 test plots (known false alarms, floods not confirmed, edge cases, overlapping copies) stay in [`data/sample/plots.geojson`](../data/sample/plots.geojson) for `api/test_plots.py` only (10 Dec 2026, the lead).

4. **Mock mode: a manual toggle, never an automatic fallback:**
   - `MOCK` in `api/main.py` looks measured (flood `measured`, 42 % flooded, HAND 1.7 m). If the UI switched to it by itself when the API failed, users would read fake data as real, which breaks the `unknown` rule.
   - Only a developer turns mock mode on, by hand. While it is on, every view, including the printed PDF, shows a visible **MOCK** label.
   - With mock mode off, an API error is shown as an error. A **503** (the server is missing one of its COGs) says the server isn't ready. It never shows mock data and never says `unknown`: `unknown` means the satellites didn't see the plot, not that the server is broken.
   - The mock JSON is not hand-written: it is exported from `MOCK` (see *Generated files*).

## Product Rules Enforced in the UI

- **The `unknown` rule:** Any layer with `status: "unknown"` (or `null` metrics such as `flooded_fraction: null`, `hand_m: null`, `velocity_mm_yr: null`) is explicitly badged and explained as **Unknown** (together with `observed_fraction` and `terrain.hand_m`), **never** displayed as "Low risk" or `0%`.
- **Single source of truth:** The UI consumes `POST /evidence` directly without redefining or altering the backend contract shape. The types and the mock JSON are generated from the backend, never written by hand.

## To build: the flood map, date by date (`POST /flood-map`)

**Asked for on 7 Dec 2026 (Sover); built on the report the same day (mibu): `src/report/Floods.tsx` (strip + player), `src/report/Water.ts` (the water), hatching and lakes in `PlotMap.tsx`.** When the user selects or draws a plot, the report map shows **where on the plot** water was seen, **one flood date at a time**, with **previous / next buttons** that jump from one flood date to the next in time order (oldest first), skipping the days without a flood.

- **The full spec, for whoever builds it (agents included):** [docs/evidence-request.md, "The flood map"](../docs/evidence-request.md#the-flood-map-where-on-the-plot-date-by-date-post-flood-map). It covers the request, the answer, the step-by-step behaviour, the wording, what to show when nothing is known, and an example.
- **In short:** `POST /flood-map` with the same geometry as `/evidence` returns `floods`, a GeoJSON FeatureCollection with one feature per flood date (`properties.index`, 0 = oldest, is what the buttons step through), plus `not_seen` and `permanent_water` shapes. Those two must always be drawn: blank must never read as dry.
- **Setup:** regenerate `src/api/schema.d.ts` (the `FloodMap` type is new), and add `/flood-map` to `server.proxy` in `vite.config.ts` and to the rewrites in `vercel.json`, next to `/evidence`.

## Generated files

The website generates two files from this repo instead of keeping hand-written copies. Don't edit them by hand. Regenerate them whenever `api/main.py` changes.

**Types**, with the API running (see below), from the website repo:
```bash
npx openapi-typescript http://127.0.0.1:8000/openapi.json -o src/api/schema.d.ts
```

**Mock JSON**, from the root of this repo (no COGs needed), written into the website repo:
```bash
uv run python -c "from api.main import MOCK; print(MOCK.model_dump_json(indent=2))" > web/src/api/mock.json
```

## Running Locally

### 1. Start the Backend API
From the root of this repo:
```bash
uv sync
uv run fastapi dev api/main.py
```
The API runs at `http://127.0.0.1:8000` (OpenAPI docs at `http://127.0.0.1:8000/docs`). `POST /evidence` answers **503** until `hand.tif`, `flood_gfm.tif`, `ground.tif`, `worldcover.tif`, `slope.tif` and `location.json` are in `data/processed/` (copy them from the team Drive). Until then the website shows that error, or a developer turns mock mode on by hand.

### 2. Start the Frontend Dev Server
Needs Node 22 or newer. From this folder (`web/`):
```bash
npm install
API_URL=http://127.0.0.1:8000 npm run dev
```
The site runs at `http://localhost:5173` (landing page), `/report` (plot page) and `/login` (demo login). The dev server forwards `/evidence`, `/flood-map` and `/similar` to `API_URL`; without it, to the deployed API at `https://api.landhorizon.eu`.

Optional settings go in `web/.env.local` (gitignored); `.env.example` lists them. `VITE_MOCK=1` runs with no API at all: the backend's sample answer, with a red MOCK label on every view and on the PDF.
