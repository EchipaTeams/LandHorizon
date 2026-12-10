# LandHorizon

Draw a land plot on a map and see what satellites measured there: flood history (Sentinel-1), ground motion (EGMS) and terrain height above the nearest river (HAND). Missing data is reported as unknown, never as low risk.

How it's built and why: [docs/architecture.md](docs/architecture.md).

## Layout
```
api/        backend: the evidence contract + POST /evidence (all layers real, overall judged from flood and terrain)
pipeline/   batch jobs that turn satellite data into COGs (flood, HAND, ground motion)
web/        frontend: React + MapLibre (frontend team, not set up yet)
docs/       architecture and decisions
```
Full tree: [docs/architecture.md](docs/architecture.md#repository-layout).

## Run it
Needs Python 3.14 and [uv](https://docs.astral.sh/uv/).

The API reads five COGs and `location.json` from `data/processed/` and answers 503 while one is missing. The quickest way to get them is to copy `hand.tif`, `flood_gfm.tif`, `ground.tif`, `worldcover.tif`, `slope.tif` and `location.json` from the team Drive into `data/processed/` (ask the team for access). Or build them yourself:
```
uv run python pipeline/hand.py      # data/processed/hand.tif (~20 MB, public data)
uv run python pipeline/flood_gfm.py 2015-01-01 2025-05-01   # data/processed/flood_gfm.tif, 2015 – 13 Apr 2025 (public data, no account, ~1¼ h with 8 parallel reads, ~8 GB of memory: lower `WORKERS` in the script on a smaller machine)
uv run python pipeline/ground.py    # data/processed/ground.tif; needs the EGMS tiles in data/raw/egms/ (login, see the script)
uv run python pipeline/worldcover.py   # data/processed/worldcover.tif (~2 MB, public data, seconds); on the grid of flood_gfm.tif
uv run python pipeline/slope.py        # data/processed/slope.tif (~18 MB, public data, under a minute), for the solar track
uv run python pipeline/location.py     # data/processed/location.json: towns, roads, railways, high-voltage lines, food shops (OpenStreetMap via Overpass, no account; raw answer kept in data/raw/)
```

`POST /similar` (better plots nearby) also needs the folder `data/processed/candidates/` (on the Drive too). It is built from `hand.tif`, `flood_gfm.tif`, `ground.tif` and `worldcover.tif`, so rebuild it after any of them changes:
```
uv run python pipeline/candidates.py   # the area in squares of every size from 1 to 100 ha with their evidence (1.16M squares in 28 files, 52 MB, ~52 min)
```

Then:
```
uv sync
uv run fastapi dev api/main.py      # API docs at http://127.0.0.1:8000/docs
uv run pytest                       # tests
```

Flood validation: score GFM against a Copernicus EMS outline (zips in `data/raw/reference/`, gitignored) or on a no-flood window:
```
uv run python pipeline/gfm_score.py 2024-09-12 2024-09-25 --reference data/raw/reference/EMSR758_AOI03_DEL_PRODUCT_v1.zip
uv run python pipeline/gfm_score.py 2023-09-12 2023-09-25
```

Fallback flood pipelines (our own method; see [docs/architecture.md](docs/architecture.md#flood-method)). Earth Engine needs an account with a Cloud project:
```
uv run earthengine authenticate
export GEE_PROJECT=<cloud-project-id>          # PowerShell: $env:GEE_PROJECT = "<cloud-project-id>"
uv run python pipeline/flood_earthengine.py --orbits 2024-09-01 2024-10-01
```

Local flood pipeline (prototype, no Earth Engine). It needs [ESA SNAP](https://step.esa.int/main/download/snap-download/) and a free [Copernicus Data Space](https://dataspace.copernicus.eu) account. Each scene downloads about 1.7 GB, which is deleted after processing; the first event run fetches about 34 scenes.
```
# .env (gitignored):  CDSE_USER=...  CDSE_PASSWORD=...   optional: SNAP_GPT=/path/to/gpt
set -a; source .env; set +a
uv run python pipeline/flood_local.py --event 2024-09-12 2024-09-25
```

Contains modified Copernicus Sentinel data, processed with ESA SNAP, and modified Copernicus Emergency Management Service information (GFM). Permanent water: JRC Global Surface Water v1.4 (Pekel et al., 2016, Nature 540, 418–422, [doi:10.1038/nature20584](https://doi.org/10.1038/nature20584)). Source: EC JRC/Google. Land cover: © ESA WorldCover project 2021 / Contains modified Copernicus Sentinel data (2021) processed by ESA WorldCover consortium (CC BY 4.0). Distances to towns, roads and shops: © OpenStreetMap contributors (ODbL).

## Deploy
The API runs in Docker behind a reverse proxy (Caddy, with rate limits on `/evidence`, `/similar` and `/flood-map`) at `https://api.landhorizon.eu`. The website runs on Vercel at `landhorizon.eu` and forwards `/evidence` to the API server to server, so there's no CORS ([docs/evidence-request.md](docs/evidence-request.md#deployment)). The COGs and `location.json` come from a folder mounted into the container, never from the image or git.

1. Copy `.env.example` to `.env` and fill it in: `SITE_ADDRESS` (`:80` locally, the API's domain on the server), `DATA_DIR` (the folder with the five COGs and `location.json`), `FLOOD_FILE` (the flood file's name in it).
2. `docker compose up -d --build` (the first build also compiles Caddy with the rate-limit plugin, a few minutes).
3. Check: `http://localhost/docs` locally, or `https://<domain>/docs` on the server; `POST /evidence` answers through the same address.

On a server, the domain's DNS record must point to it and ports 80 and 443 must be open; Caddy then gets the HTTPS certificate by itself.

### On Azure
One Linux VM (`landhorizon-api`: Standard_B2s_v2, 2 vCPU, 8 GB, x64, Ubuntu 24.04, West Europe zone 3) in the resource group `landhorizon-rg`, with the static public IP `landhorizon-api-ip` (20.56.131.2). Inbound (`landhorizon-apiNSG`): TCP 80 and 443 from anywhere, 22 only from the team's IPs (SSH keys, user `azureuser`). Auto-shutdown off. The subscription is an Azure free trial in one teammate's name (started 2 Dec 2026, about 30 days, spending limit on): others get the Contributor role on the resource group, never a shared login. Why not Azure for Students: see `docs/architecture.md` (*Hosting*).

**Set up** (done 2 Dec up to step 5, with `SITE_ADDRESS=:80` until the DNS record exists; then set the domain in `.env` and `docker compose up -d`):
1. DNS (Namecheap, Advanced DNS): `A api` → the VM's IP. The `@` and `www` records belong to the website on Vercel: don't touch them. Wait until `nslookup api.landhorizon.eu` answers with the VM's IP before step 5, or the HTTPS certificate request fails.
2. On the VM: install Docker Engine and the compose plugin, then `git clone https://github.com/EchipaTeams/LandHorizon.git /srv/landhorizon`.
3. Copy the five COGs and `location.json` into `/srv/landhorizon/data/processed/` (`scp`; the 10-year `flood_gfm.tif`). Without `location.json` or `slope.tif` `/evidence` answers 503 for every plot.
4. `.env`: `SITE_ADDRESS=api.landhorizon.eu`, the rest as in `.env.example`.
5. `cd /srv/landhorizon && docker compose up -d --build`; then `docker compose ps` (api healthy) and `docker compose logs proxy` (certificate obtained).
6. Website (Vercel): in `vercel.json` the `/evidence` rewrite points to `https://api.landhorizon.eu/evidence`; remove `VITE_MOCK` (`npx vercel env rm VITE_MOCK production`, and preview) and redeploy.

**Changes:**
- New COG: replace the file in `data/processed/`, then `docker compose restart api`.
- New code: `git pull && docker compose up -d --build`.
- Rate limits: edit `Caddyfile`, then `docker compose restart proxy`.
- After a VM reboot both containers come back by themselves, and the certificate is kept (`caddy_data` volume).

**Demo day, in the morning:** `https://api.landhorizon.eu/docs` loads, and `https://landhorizon.eu/report` checks a test plot with no MOCK label. If the API is down: `docker compose ps`, `docker compose logs --tail 50 api proxy`, `docker compose up -d`. If it can't be fixed in time, set `VITE_MOCK=1` on Vercel and redeploy (about a minute): the site then shows the MOCK label, and say so when presenting. Never show mock data as real.

**Shutting it off:**
- **Pause:** Azure portal → the VM → Stop (deallocates it; the disk and the static IP still use about $5/month of the credit). Set `VITE_MOCK=1` on Vercel first, or the website shows server errors. Start brings it back on the same IP; the containers start by themselves.
- **Remove:** set `VITE_MOCK=1` on Vercel (or take the site down), delete the resource group `landhorizon-rg` (VM, disk and IP; can't be undone), then delete the `A api` DNS record. The COGs stay on the team Drive.
- **The credit:** the free trial's credit, from 2 Dec 2026, for about 30 days (until about 1 Jan 2027), with the spending limit on. The VM uses about $0.10 an hour (~$70 a month), plus a few dollars for the disk and IP. When the credit or the 30 days run out, Azure stops the subscription and bills no one. **Never click "Upgrade" to pay-as-you-go:** that is the one step that would charge the card.
