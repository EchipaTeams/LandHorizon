# Demo video

An 82-second demo of the live site (landhorizon.eu). It tells the product story with no voice and no title cards. The video is allowed to run to 120 s, so about 38 s are left for a "where we're going" part, which is still to be made.

The video files are on the team Drive, not here (the repo is public). The Drive folder holds:
- `landhorizon-demo-sfx.mp4` (with click and whoosh sounds) and `landhorizon-demo.mp4` (silent)
- `take-raw.webm`, the raw screen recording, so you can re-edit without re-recording
- `olx-logo.png` and `plot-photo.jpg`, the two pictures the edit needs (see "Rebuild it")

## The story

| Time | Scene |
|---|---|
| 0–5 s | A buyer browses land listings on an OLX-style page: grey placeholder cards and one real card, "Plot in Galati". They right-click it and pick **Inspect in LandHorizon**. |
| 5–32 s | That plot's report opens. The "Reading the records…" screen plays in full. Then: "Water seen on 96% of the part of the plot the radar could judge", the flood calendar, and the flood map playing each flood date. The Ground tab (sinking about 3 mm a year) and the Likely tab follow. |
| 32–49 s | Back to home, with a slow scroll through the landing page, then "Get report". |
| 50–62 s | A look around the map: zoom in, pan, zoom onto a field south of Smârdan. |
| 62–82 s | The buyer draws that field and checks it: no water seen, ground not measured, Likely "Low". The report adds a caveat: the field is only 0.1 m above the nearest drainage. Fade out. |

The idea behind it: you can't see a plot's past problems by visiting it on a dry day, and LandHorizon shows them in seconds. It's also the engine of the larger plan: a clickable map of Romanian land and its risks.

## What is real and what is staged

- **Real:** everything after the OLX scene. It's one continuous recording of the live site, with real data (never the `VITE_MOCK` data: `take.mjs` stops if it sees the mock label).
- **Staged:** the OLX scene is drawn in React (`studio/src/Olx.tsx`), not recorded. OLX blocks automated browsers, and we don't get around that. This scene is for this video only; don't publish it as a page.
- **A concept:** the "Inspect in LandHorizon" menu item. There is no browser extension yet. Treat the scene as "coming soon".
- **Plot 1:** a 5.2 ha square from our area pre-scan (`data/processed/candidates/5ha.csv.gz`, id `5ha-158-133`, near Smârdan, Galați), not a real listing. It was picked because it has both water (15 flood dates) and ground movement. The other candidates:
  - Fundenii Noi (`3ha-170-25`): 41 dates, −3.7 mm/yr. It was the runner-up.
  - Vădeni: dropped because it's in Brăila County and the square crosses a railway.
- **Plot 2:** `never-flooded-1` from `data/sample/plots.geojson`.

## How we got here

1. **First cut, rejected:** a narrated version with an AI voice, title cards and a still OLX screenshot. The verdict was that it looked AI-generated.
2. **Second cut:** modelled on the mobi demo (`Bank_RuptTheHackathon/docs/video/mobi-demo.mp4`): one real-time screen recording, a visible cursor, synthesized click sounds and no voice. Better, but the feedback was:
   - abrupt cuts and a camera that never moves
   - a robotic cursor and a jerky map zoom
   - an OLX page too blurry to read
   - the loading screen cut off halfway
   - a first plot that didn't have enough going on
3. **This cut fixes those:**
   - **Cursor:** it moves on curved paths that speed up and slow down, with a short pause before each click.
   - **Map:** it moves in single eased zooms and drags, never in mouse-wheel steps.
   - **Edit:** made in [Remotion](https://www.remotion.dev): a browser frame on a brand background, a camera that eases in on whatever you're reading, crossfades at the cuts, and a sharp drawn OLX page.
   - **Story:** the home page tour was added, and the first plot now has water and sinking ground.

## The files

| File | What it does |
|---|---|
| `take.mjs` | Playwright script that records the live site in one take. It writes `take/raw.webm` and `take/events.json`. The `H` object at the top holds how long each moment stays on screen. |
| `take/events.json` | Time-stamped marks from the take: `seg` (which stretches the edit keeps; the gaps are page loads), `cam` (where the camera should frame, in page pixels), and `click`/`key`/`scroll`/`drag`/`zoom`/`pop` (for the sounds). |
| `shot-field.mjs` | Takes the satellite crop of plot 1 that the OLX card uses (`studio/public/plot-photo.jpg`). |
| `sfx.py` | Builds the sound track from the marks (needs numpy). Taken from the mobi demo; this version adds wheel, drag and zoom sounds. |
| `studio/` | The Remotion project. `src/Olx.tsx` and `src/olx-timing.mjs` are the OLX scene. `src/Composition.tsx` lays out the OLX scene, then the kept parts of the take inside the browser frame. `build-timeline.mjs` turns `take/events.json` into `src/timeline.json` (the cuts, camera and URL bar). |
| `studio/src/lib/` | `Stage` (the browser frame and camera) and `Cursor`. Both come from [agent-video-toolkit](https://github.com/digitalsamba/agent-video-toolkit) (MIT, Digital Samba). |

## Rebuild it

Setup:
- Node 20 or newer, Python with numpy, and ffmpeg on the PATH.
- Run `npm install` in this folder and in `studio/`, then `npx playwright install chromium`.
- Copy `olx-logo.png` from the Drive into `studio/public/`.
- Make the plot photo with `node shot-field.mjs`, or take it from the Drive.

```sh
# 1. Record (about 2 minutes, live site; skip it and use take-raw.webm from the Drive renamed to take/raw.webm,
#    but then keep the take/events.json from this folder, which matches it)
node take.mjs

# 2. The edit reads the take as H.264
ffmpeg -i take/raw.webm -vf crop=1920:1080:0:0 -c:v libx264 -crf 12 -g 15 -pix_fmt yuv420p -an studio/public/take.mp4

# 3. Cuts, camera and sounds (pass the length that build-timeline prints, in seconds)
cd studio
node build-timeline.mjs
python ../sfx.py ../take/events.final.json public/sfx.wav 82.3

# 4. Preview and scrub, or render
npx remotion studio
npx remotion render LandHorizonDemo ../out/landhorizon-demo-sfx.mp4 --codec=h264 --crf=16
```

To change pacing, edit the `H` holds in `take.mjs` and record again. To change the OLX scene, edit `studio/src/olx-timing.mjs`.

## Things that bit us

- **Recording size:** Playwright records at the page's CSS size whatever `deviceScaleFactor` is; it pads a bigger frame with grey. So the take is 1920×1080, and the camera stops at 1.6× zoom before text goes soft.
- **Map speed:** headless Chrome draws the map at about 14 fps in software. The GPU flags in `take.mjs` bring it to about 40 fps.
- **Black tiles:** satellite tiles carry a per-page session. To avoid black tiles on zoom-out, `take.mjs` warms them inside the recorded page while a cut hides it, and raises the map's tile cache.
- **Missed clicks:** wait for the Shapes row to stop sliding before clicking Rectangle, and close the flood player before going back.
- **The live API rate-limits bursts (429).** Don't loop the take fast.
- **Hand-off:** the OLX scene must leave the pointer where the take's cursor starts, `START_CURSOR` (1046, 598), or the hand-off jumps.
- **Licence:** Remotion is free for individuals and companies of up to 3 people. Check its licence if the team grows.

## Where to go next

- **The remaining ~38 s** of the 120 s are for future features, from the lead's list. Possible approach: new Remotion scenes after the take, in the same frame and camera style.
- **A real "Inspect in LandHorizon" extension** would turn the OLX scene from staged to real.
- **Finding plots:** to show other plots, search the pre-scan, for example squares with `abs(velocity_mm_yr) >= 3` and `flooded_fraction >= 0.5`. Then open them with a share link `https://landhorizon.eu/report#plot=lon,lat;lon,lat;…`.
