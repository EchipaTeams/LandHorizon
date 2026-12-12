# Handoff: `/report` on phones (LandHorizon), 11 Dec 2026, updated 12 Dec

## Sara: what to do next

1. **Read the impeccable critique**: `web/.impeccable/critique/2026-12-11T16-29-24Z__src-report-reportpage-tsx.md` (score 28/40, no P0, 3 P1). Commit `1090b68` already fixed its "Fixed same day" list. What's still open is in that file's "Open" line, in "Open questions" 1–2 and in "Smaller items" below.
2. **Sara decides what to fix.** mibu's call (12 Dec): if Sara thinks all of it should be fixed, go ahead without asking. Two limits:
   - "Decisions mibu made" stay as decided: no warm accent for flagged; the swipe hint is a one-time nudge.
   - Open question 1(b), flagging sinking ground, is a data rule: it needs the team's OK and an update to `docs/architecture.md` (see `AGENTS.md`).
3. **Test on a real phone** (iPhone Safari and Android Chrome): `npm run dev -- --host` in `web/`, open the LAN URL, try `/report`. Check the list under "Where things stand" → "Never tested on a real phone".
4. **Build the one-time swipe nudge** (see "Decisions mibu made"; not built yet).
5. **Open the PR** `phone-report` → `main` and use **Squash and merge**, so the "WIP" commit message doesn't land on main. Merging doesn't change the live site; production deploys from the Vercel CLI (see below).

## Where things stand

- **Repo:** LandHorizon.
- **Branch:** `phone-report`, pushed to GitHub, no PR yet. It was cut from `final-touches`, so it already holds that branch's one commit (`e467241`): one PR from `phone-report` covers both.
- **Commits** on top of `final-touches` (read their messages and diffs for the details):
  - `2763177`: the phone layout itself.
  - `790d79c`: the tool strip fits any width, the map credits sit on one line, the flood map gets the screen.
  - `1090b68`: 11 fixes from an impeccable critique.
  - `cc233b4`: this handoff.
  - 12 Dec: `main` (up to #53) merged in, no conflicts.
- **Checked 12 Dec, after merging main:** `npm run build` passes, `npm test` 53/53. The branch merges into `main` without conflicts.
- **Live site:** on 12 Dec, mibu deployed this branch (plus main) to production, so https://landhorizon.eu already runs the phone report. Production has no `VITE_MOCK`, so it uses the real API. Vercel's **Preview** environment has `VITE_MOCK` set, so a preview deploy shows the mock answer.
- **Deploying:** from `web/`, `npx vercel deploy --prod`. It needs `web/vercel.json` (which forwards `/evidence`, `/flood-map` and `/similar` to the API and sets security headers) and `web/.vercelignore`. mibu keeps both out of git for now: ask mibu for them before deploying, or the report can't reach the API.
- **To undo all of it:** `git switch final-touches`. The branch stays.
- **Uncommitted on mibu's machine, on purpose:** the `.gitignore` line for `.vercel/` and the two Vercel files above. The untracked `web/.impeccable/` is the critique snapshot; decide whether to gitignore it.
- **The design is documented** in `docs/architecture.md`, section "Report page on a phone" (committed in `2763177`).
- **Phone code:** the new `web/src/report/Sheet.tsx`; `Transect` and `StationDot` in `Answers.tsx`; `ToolStrip` in `Toolbar.tsx`; `PhoneMenu` and the `phone` branches in `ReportPage.tsx`; the `inset` prop in `PlotMap.tsx`; `.lh-phone-map` rules in `styles.css`. Desktop (≥1024 px) is unchanged.
- **Checks (11 Dec):** `npx tsc -b` and `npm run lint` were clean; the detector (`detect.mjs`) found nothing. Re-checked 12 Dec: see above.
- **Visual checks** used Playwright scripts at 320, 360, 375 and 390 px against the dev server at `http://localhost:5173/report` (real API). The scripts were temporary and are gone. Playwright is installed in mibu's `demo-repository/design-research/capture/` (not in this repo).
- **Never tested on a real phone.** Untested: iOS Safari's bottom bar, how `touch-action` sorts swipe from drag, safe areas, landscape, and reduced motion. To try it, run `npm run dev -- --host` in `web/` and open the LAN URL.
- **Mouse dragging** the sheet failed in the emulator; touch drag (via CDP) and tapping the handle work.

## Decisions mibu made (11 Dec)

- **Flagged keeps the brand greens.** No warm or amber accent: the filled "!" versus the ring already separates flagged from fine.
- **Swipe hint: a one-time nudge, no text.** On the first report in this browser only, the pager slides about 24 px toward Height and back, once. It's off for reduced motion. Remember "seen" in localStorage, like the other `landhorizon.*` keys in `ReportPage.tsx`. **Not built yet.**

## Open questions (Sara decides; see "Sara: what to do next")

1. **Station marks** (he deferred this; it may need the team, since it touches data rules).
   - Today, Likely, Location and Nearby show an empty ring because they have no verdict. Ground shows a green "not flagged" dot even at -5.9 mm a year, while the Likely page says "ground high" and the Summary warns about foundations. A buyer reading the line sees "2 flagged, rest fine".
   - Options:
     - (a) Likely gets "!" when either level is High; no-verdict stations get a small dash instead of an empty ring; add one legend line under the stations on the first report.
     - (b) Option (a), plus Ground flags above a sinking threshold. That's a data rule: needs the team's OK, and the "Not flagged" wording in `api/display` would change.
     - (c) Leave the marks as they are.
   - The recommendation was (a).
2. **Wording on phones** (not answered):
   - (a) At 320 px the search placeholder is cut ("Search a place in Ga"). Proposed: "Search a village" below 1024 px only.
   - (b) The flood answer "Water seen on 100% of the part of the plot the radar could judge" needs two reads. Proposed: lead with the count ("Flooded in 4 of 11 years"). That text comes from `display` and is shared with desktop and the PDF, so it's not phone-only.
3. ~~**Ship it?**~~ Answered 12 Dec: one PR from `phone-report` into `main`, squash merge. Production deploys from the Vercel CLI, not from GitHub (see `docs/architecture.md`).

## Smaller items the critique found but nobody decided

- The flood map request can take up to 60 s with only "Loading…" on the button; no time hint.
- The zoom notice has no dismiss and doesn't point at the search box.
- The menu's Satellite/Map switch sits far from the map it controls.
- Inline Privacy and OpenStreetMap links are 15–16 px tall. They're exempt from the 44 px rule as inline text.
- When neither side of the plot has room (a plot nearly as wide as the screen), the drawing callout can still clip.
- Every answer page plays its number roll at mount, not when it is swiped into view.

## Design research inputs (read, don't repeat)

- In `/home/mibu/rospin/demo-repository/design-research/`: `phone-inspo.md`, `phone-practices.md`, `report-inspo.md`, and `HANDOFF-plot-page.md` (deploy steps and the demo login, password not in the repo).
- The critique snapshot: `web/.impeccable/critique/2026-12-11T16-29-24Z__src-report-reportpage-tsx.md` (score 28/40).

## Suggested skills

mibu asks for these by name; several are MANUAL ONLY, so call them only when he names them or the task clearly matches:

- `impeccable`: use `polish` or `critique` for another phone pass. Run `scripts/context.mjs` first; there is no PRODUCT.md, so it allows refinement on the existing look.
- `make-interfaces-feel-better` and `gsap-core`: for the one-time swipe nudge (a GSAP tween on the pager's `scrollLeft`, or `x` on the page row).
- `ui-ux-pro-max`: for touch and legend guidance on the station marks.
- `avoid-ai-design`: only if new visuals are added.
- `ponytail:ponytail-review` or `code-review`: review the three commits before a PR.
- `mattpocock-skills:pr`: write the PR body if mibu says to open one.

## Rules to remember (from AGENTS.md / CLAUDE.md)

- For every design, check `../demo-repository/design-research/` first and use the design skills.
- Missing data stays `unknown`, never a low-risk default.
- Don't change the evidence contract (`api/main.py` models) silently.
- Update `docs/architecture.md` in the same commit as any decision change.
- Commit only when asked. Branch first when on the default branch.
- Subagents get an explicit `model:` (`sonnet` for review or research).
