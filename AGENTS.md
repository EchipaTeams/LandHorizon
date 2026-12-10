# Notes for AI assistants (and new teammates)

Read `docs/architecture.md` before changing anything: it records what the team agreed and why.

## Commands
- `uv sync`: install the exact locked dependencies (Python 3.14)
- `uv run fastapi dev api/main.py`: run the API, docs at http://127.0.0.1:8000/docs
- The API needs `hand.tif`, `flood_gfm.tif`, `ground.tif`, `worldcover.tif`, `slope.tif` and `location.json` in `data/processed/` (also in the deployed server's mounted data folder, else `/evidence` is 503): copy them from the team Drive, or build them with `pipeline/hand.py`, `pipeline/flood_gfm.py`, `pipeline/ground.py` (EGMS login, manual download), `pipeline/worldcover.py`, `pipeline/slope.py` and `pipeline/location.py` (OpenStreetMap, no account; credit "© OpenStreetMap contributors", ODbL)
- `uv run python pipeline/candidates.py`: pre-scan the area for `POST /similar` → `data/processed/candidates/`, one file a square size (needs `hand.tif`, `flood_gfm.tif`, `ground.tif` and `worldcover.tif`; `--check N` compares it with `/evidence`)
- `uv run pytest`: tests
- `uv run python pipeline/flood_earthengine.py --help`: fallback flood pipeline (needs `earthengine authenticate` and `GEE_PROJECT`)

## Rules
- **Dependencies:** add them with `uv add`, never pip. Commit `uv.lock`.
- **The evidence contract** is the Pydantic models in `api/main.py`. Don't change its shape without saying so explicitly, because the frontend depends on it.
- **Missing data stays `unknown`.** Never default it to a low-risk value.
- **Never commit:**
  - secrets (`gee-key.json`, `*-key.json`, `.env`)
  - data files outside `data/sample/`
  - anything from AIM-Space
- **Keep it minimal:**
  - no speculative scaffolding, abstractions or stub folders
  - flood thresholds live as constants in `pipeline/flood_earthengine.py`; bump `ALGORITHM_VERSION` when you change them
- **Docs:** if you change a decision, update `docs/architecture.md` in the same commit.
- **`flood_gfm.tif` has no COG overviews** (since 26 Nov 2026): the overview step made the 10-year build hang. If you add TiTiler or a map of the whole flood layer, read the revert steps in `docs/architecture.md` ("Why these choices", COG) first. `POST /flood-map` doesn't need overviews: it reads full resolution under one plot.
- **`POST /flood-map`** (where on the plot, date by date) shares its rules with `/evidence` through `flood_pixels()` in `api/main.py`. What the website must build with it is in `docs/evidence-request.md`.
