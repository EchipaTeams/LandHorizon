// take/events.json -> src/timeline.json (the edit: where each kept part of the take sits, the camera, the address bar)
// and take/events.final.json (sound effects on the final clock, for sfx.py). Run after every new take.
import fs from "node:fs";
import { OLX } from "./src/olx-timing.mjs";

const FPS = 30;
const { events } = JSON.parse(fs.readFileSync("../take/events.json", "utf8"));
const XF = [OLX.xf, 10, 10]; // crossfade frames into each kept part
const URLS = [
  "landhorizon.eu/report#plot=27.8888,45.5243;27.8917,45.5243;27.8918,45.5263",
  "landhorizon.eu",
  "landhorizon.eu/report",
];

// kept parts: each seg on..off
const segs = [];
for (const e of events.filter((e) => e.type === "seg")) {
  if (e.on) segs.push({ on: e.t });
  else if (segs.length && segs.at(-1).off === undefined) segs.at(-1).off = e.t;
}
let from = OLX.len;
const parts = segs.map((s, i) => {
  from -= XF[i];
  const p = {
    from,
    trimBefore: Math.round(s.on * FPS),
    duration: Math.round((s.off - s.on) * FPS),
    xf: XF[i],
    on: s.on,
    off: s.off,
  };
  from += p.duration;
  return p;
});
const total = from;
const frameOf = (t) => {
  const p = parts.find((p) => t >= p.on && t <= p.off);
  return p ? p.from + (t - p.on) * FPS : null;
};

// camera: the OLX scene's own moves, then each cam mark from the take (a hold where it was, a move to where it goes)
const camera = [...OLX.camera];
for (const e of events.filter((e) => e.type === "cam" && e.dur > 0.05)) {
  const f = frameOf(e.t);
  if (f === null) continue;
  const last = camera.at(-1);
  if (f > last.f) camera.push({ ...last, f: Math.round(f) });
  camera.push({
    f: Math.round(f + e.dur * FPS),
    z: Math.min(e.z, 1.6),
    x: e.x,
    y: e.y,
  }); // past 1.6 the 1080p take turns soft
}
const urls = [
  { at: 0, url: OLX.url },
  ...parts.map((p, i) => ({ at: p.from + Math.round(p.xf / 2), url: URLS[i] })),
];

// sound effects on the final clock
const sfx = [...OLX.sfx.map((s) => ({ ...s, t: +(s.f / FPS).toFixed(3) }))];
for (const e of events) {
  if (!["click", "key", "scroll", "drag", "zoom", "pop"].includes(e.type))
    continue;
  const f = frameOf(e.t);
  if (f !== null) sfx.push({ ...e, t: +(f / FPS).toFixed(3) });
}
sfx.sort((a, b) => a.t - b.t);

fs.writeFileSync(
  "src/timeline.json",
  JSON.stringify({ fps: FPS, total, parts, camera, urls }, null, 1),
);
fs.writeFileSync(
  "../take/events.final.json",
  JSON.stringify({ events: sfx }, null, 1),
);
console.log(
  `total ${(total / FPS).toFixed(2)} s (${total} frames); parts`,
  parts.map((p) => `${(p.duration / FPS).toFixed(1)}s`).join(" + "),
  `; ${camera.length} camera keys, ${sfx.length} sounds`,
);
