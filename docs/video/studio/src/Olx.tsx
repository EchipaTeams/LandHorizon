// The OLX moment, drawn (not recorded): a listings page of grey placeholders and one real listing, "Plot in Galati".
// Right-click on it -> a browser context menu -> "Inspect in LandHorizon" (a concept: there is no such extension yet).
import React from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { CARD, ITEM_AT, MENU, OLX } from "./olx-timing.mjs";

const FONT = '"Segoe UI", system-ui, sans-serif';
const GREY = "#dde1e4";
const minJerk = (t: number) => t * t * t * (10 - 15 * t + 6 * t * t);

/** The pointer along OLX.path: minimum-jerk in time on a gentle arc, like the take's cursor */
const pointerAt = (f: number) => {
  const p = OLX.path;
  if (f <= p[0].f) return p[0];
  for (let i = 1; i < p.length; i++) {
    const a = p[i - 1],
      b = p[i];
    if (f > b.f) continue;
    const e = minJerk((f - a.f) / (b.f - a.f || 1)),
      u = 1 - e;
    const d = Math.hypot(b.x - a.x, b.y - a.y) || 1,
      side = i % 2 ? 1 : -1;
    const cx = (a.x + b.x) / 2 - ((b.y - a.y) / d) * d * 0.08 * side,
      cy = (a.y + b.y) / 2 + ((b.x - a.x) / d) * d * 0.08 * side;
    return {
      x: u * u * a.x + 2 * u * e * cx + e * e * b.x,
      y: u * u * a.y + 2 * u * e * cy + e * e * b.y,
    };
  }
  return p[p.length - 1];
};

/** The take's cursor: 48 px dark arrow, light outline; squashes and throws a lime ring on a press */
export const Pointer: React.FC<{
  x: number;
  y: number;
  frame: number;
  presses: number[];
}> = ({ x, y, frame, presses }) => {
  const since = Math.min(...presses.map((p) => (frame >= p ? frame - p : 99)));
  const squash =
    since < 4 ? 0.84 : since < 8 ? interpolate(since, [4, 8], [0.84, 1]) : 1;
  const ring = since < 15 ? since / 15 : null;
  return (
    <div
      style={{
        position: "absolute",
        left: x - 6,
        top: y - 4,
        width: 48,
        height: 48,
        zIndex: 100,
      }}
    >
      {ring !== null && (
        <div
          style={{
            position: "absolute",
            left: 6 - 22,
            top: 4 - 22,
            width: 44,
            height: 44,
            borderRadius: "50%",
            border: "2px solid rgb(197 245 74)",
            opacity: 0.9 * (1 - ring),
            transform: `scale(${0.3 + ring})`,
          }}
        />
      )}
      <svg
        width="48"
        height="48"
        viewBox="0 0 24 24"
        style={{
          overflow: "visible",
          transformOrigin: "6px 4px",
          transform: `scale(${squash})`,
        }}
      >
        <path
          d="M3 2 L3 19.6 L7.7 15.4 L10.7 22.1 L13.7 20.8 L10.8 14.3 L17.1 14.3 Z"
          fill="#15120f"
          stroke="#f4efe6"
          strokeWidth="1.35"
          strokeLinejoin="round"
          style={{ filter: "drop-shadow(0 2px 3px rgb(0 0 0 / .45))" }}
        />
      </svg>
    </div>
  );
};

const Bar: React.FC<{ w: number; h?: number; mt?: number; c?: string }> = ({
  w,
  h = 14,
  mt = 12,
  c = GREY,
}) => (
  <div
    style={{
      width: w,
      height: h,
      marginTop: mt,
      borderRadius: h / 2,
      background: c,
    }}
  />
);

const Placeholder: React.FC<{ x: number; y: number }> = ({ x, y }) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      width: CARD.w,
      height: CARD.h,
      background: "#fff",
      borderRadius: 8,
      overflow: "hidden",
    }}
  >
    <div style={{ height: CARD.imgH, background: "#e6e9eb" }} />
    <div style={{ padding: "6px 18px" }}>
      <Bar w={300} h={16} />
      <Bar w={190} />
      <Bar w={110} h={18} mt={14} c="#d2d7db" />
    </div>
  </div>
);

const ITEMS: (string | null)[] = [
  "Open link in new tab",
  "Open link in new window",
  "Open link in incognito window",
  null,
  "Save link as…",
  "Copy link address",
  null,
  "Inspect in LandHorizon",
  null,
  "Inspect",
];

export const Olx: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const ptr = pointerAt(frame);
  const hover = spring({
    frame: frame - 48,
    fps,
    config: { damping: 200 },
    durationInFrames: 12,
  });
  const menuIn = spring({
    frame: frame - (OLX.rclick + 4),
    fps,
    config: { damping: 22, stiffness: 260 },
    durationInFrames: 10,
  });
  const menuOut = interpolate(frame, [OLX.click + 3, OLX.click + 9], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const onItem = frame >= 104 && Math.abs(ptr.y - ITEM_AT.y) < MENU.item / 2;
  const cols = [140, CARD.x, 1260],
    rows = [CARD.y, 620];

  let y = MENU.y + MENU.pad;
  return (
    <AbsoluteFill style={{ background: "#f2f4f5", fontFamily: FONT }}>
      {/* header */}
      <div
        style={{
          position: "absolute",
          inset: "0 0 auto 0",
          height: 84,
          background: "#002f34",
          display: "flex",
          alignItems: "center",
          padding: "0 40px",
          gap: 40,
        }}
      >
        <Img src={staticFile("olx-logo.png")} style={{ height: 54 }} />
        <div
          style={{
            flex: "0 0 820px",
            height: 48,
            borderRadius: 6,
            background: "#fff",
            display: "flex",
            alignItems: "center",
            padding: "0 20px",
          }}
        >
          <div
            style={{
              width: 280,
              height: 12,
              borderRadius: 6,
              background: GREY,
            }}
          />
        </div>
        <div style={{ marginLeft: "auto", display: "flex", gap: 22 }}>
          {[90, 90, 150].map((w, i) => (
            <div
              key={i}
              style={{
                width: w,
                height: 14,
                borderRadius: 7,
                background: "#3d5c60",
              }}
            />
          ))}
        </div>
      </div>
      {/* breadcrumb and heading */}
      <div style={{ position: "absolute", left: 140, top: 112 }}>
        <Bar w={360} h={12} mt={0} />
        <Bar w={520} h={22} mt={16} c="#cfd5d9" />
      </div>
      {cols.flatMap((x) =>
        rows.map((r) =>
          x === CARD.x && r === CARD.y ? null : (
            <Placeholder key={`${x}-${r}`} x={x} y={r} />
          ),
        ),
      )}
      {/* the real listing */}
      <div
        style={{
          position: "absolute",
          left: CARD.x,
          top: CARD.y - 4 * hover,
          width: CARD.w,
          height: CARD.h,
          background: "#fff",
          borderRadius: 8,
          overflow: "hidden",
          boxShadow: `0 ${4 + 14 * hover}px ${10 + 30 * hover}px rgba(0,47,52,${0.08 + 0.14 * hover}), 0 0 0 ${2 * hover}px rgba(0,47,52,0.25)`,
        }}
      >
        <Img
          src={staticFile("plot-photo.jpg")}
          style={{
            width: CARD.w,
            height: CARD.imgH,
            objectFit: "cover",
            display: "block",
          }}
        />
        <div
          style={{
            position: "absolute",
            right: 8,
            top: CARD.imgH - 22,
            fontSize: 11,
            color: "rgba(255,255,255,0.75)",
          }}
        >
          Imagery: Esri, Maxar
        </div>
        <div style={{ padding: "14px 18px" }}>
          <div style={{ fontSize: 26, fontWeight: 600, color: "#002f34" }}>
            Plot in Galati
          </div>
          <Bar w={190} mt={10} />
          <Bar w={110} h={18} mt={12} c="#d2d7db" />
        </div>
      </div>
      {/* the context menu */}
      {frame >= OLX.rclick + 4 && (
        <div
          style={{
            position: "absolute",
            left: MENU.x,
            top: MENU.y,
            width: MENU.w,
            padding: `${MENU.pad}px 0`,
            background: "#fff",
            borderRadius: 8,
            boxShadow:
              "0 8px 28px rgba(0,0,0,0.22), 0 0 0 1px rgba(0,0,0,0.08)",
            opacity: menuIn * menuOut,
            transformOrigin: "0 0",
            transform: `scale(${0.94 + 0.06 * menuIn})`,
            zIndex: 50,
          }}
        >
          {ITEMS.map((t, i) => {
            if (t === null) {
              y += MENU.sep;
              return (
                <div
                  key={i}
                  style={{
                    height: 1,
                    margin: `${(MENU.sep - 1) / 2}px 0`,
                    background: "#e3e3e3",
                  }}
                />
              );
            }
            y += MENU.item;
            const lh = t === "Inspect in LandHorizon";
            const lit = lh && onItem;
            const flash = lh && frame >= OLX.click && frame < OLX.click + 6;
            return (
              <div
                key={i}
                style={{
                  height: MENU.item,
                  display: "flex",
                  alignItems: "center",
                  gap: 10,
                  padding: "0 16px",
                  fontSize: 16,
                  color: "#202124",
                  background: flash
                    ? "#c5f54a"
                    : lit
                      ? "#e8f0e0"
                      : "transparent",
                  fontWeight: lh ? 600 : 400,
                }}
              >
                {lh ? (
                  <Img
                    src={staticFile("lh-logo.svg")}
                    style={{ width: 18, height: 18 }}
                  />
                ) : (
                  <span style={{ width: 18 }} />
                )}
                {t}
              </div>
            );
          })}
        </div>
      )}
      <Pointer
        x={ptr.x}
        y={ptr.y}
        frame={frame}
        presses={[OLX.rclick, OLX.click]}
      />
    </AbsoluteFill>
  );
};
