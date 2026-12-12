// Frame plan of the OLX scene (30 fps, page px on a 1920x1080 canvas). Shared by Olx.tsx and build-timeline.mjs.
// The context menu item "Inspect in LandHorizon" must sit under (1046, 598): the take's cursor starts there (take.mjs START_CURSOR).
export const CARD = { x: 700, y: 180, w: 520, h: 400, imgH: 300 }; // the one real listing: row 1, column 2
export const RCLICK_AT = { x: 952, y: 383 }; // on the listing photo
export const MENU = { x: 956, y: 387, w: 330, item: 34, pad: 6, sep: 9 };
export const ITEM_AT = { x: 1046, y: 598 }; // centre line of "Inspect in LandHorizon"

export const OLX = {
  len: 150, // the scene's frames; the take crossfades in over its last xf
  xf: 14,
  url: "www.olx.ro/imobiliare/terenuri/galati",
  path: [
    { f: 0, x: 1480, y: 900 },
    { f: 18, x: 1480, y: 900 },
    { f: 58, ...RCLICK_AT },
    { f: 86, ...RCLICK_AT },
    { f: 112, ...ITEM_AT },
  ],
  rclick: 78, // press; the menu opens 4 frames later
  click: 124,
  camera: [
    { f: 0, z: 1, x: 960, y: 540 },
    { f: 22, z: 1, x: 960, y: 540 },
    { f: 70, z: 1.5, x: 1010, y: 450 },
    { f: 132, z: 1.5, x: 1010, y: 450 },
    { f: 172, z: 1, x: 960, y: 540 },
  ],
  sfx: [
    { f: 78, type: "click" },
    { f: 82, type: "pop" },
    { f: 124, type: "click" },
  ],
};
