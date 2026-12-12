import React from "react";
import {
  AbsoluteFill,
  Audio,
  Composition,
  interpolate,
  OffthreadVideo,
  Sequence,
  staticFile,
  useCurrentFrame,
} from "remotion";
import { Stage } from "./lib/Stage";
import { Olx } from "./Olx";
import { OLX } from "./olx-timing.mjs";
import T from "./timeline.json";

/** A kept part of the take, fading in over its first frames (the cut before it is a page load) */
const Part: React.FC<{ trimBefore: number; xf: number }> = ({
  trimBefore,
  xf,
}) => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill
      style={{
        opacity: interpolate(frame, [0, xf], [0, 1], {
          extrapolateRight: "clamp",
        }),
      }}
    >
      <OffthreadVideo
        src={staticFile("take.mp4")}
        trimBefore={trimBefore}
        muted
        style={{ width: 1920, height: 1080 }}
      />
    </AbsoluteFill>
  );
};

export const Demo: React.FC = () => {
  const frame = useCurrentFrame();
  return (
    <AbsoluteFill>
      <Stage
        url={T.urls}
        camera={T.camera}
        canvasWidth={1920}
        canvasHeight={1080}
        hideCursor
        background="radial-gradient(ellipse at 30% 20%, #17463a 0%, #0d2e23 45%, #082019 100%)"
        windowShadow="0 30px 90px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.06)"
      >
        <Sequence name="OLX listing" durationInFrames={OLX.len}>
          <Olx />
        </Sequence>
        {T.parts.map((p, i) => (
          <Sequence
            key={i}
            name={["Report 1", "Home page", "Plot 2"][i]}
            from={p.from}
            durationInFrames={p.duration}
          >
            <Part trimBefore={p.trimBefore} xf={p.xf} />
          </Sequence>
        ))}
      </Stage>
      <Audio src={staticFile("sfx.wav")} />
      <AbsoluteFill
        style={{
          background: "#082019",
          opacity: interpolate(frame, [T.total - 24, T.total], [0, 1], {
            extrapolateLeft: "clamp",
          }),
        }}
      />
    </AbsoluteFill>
  );
};

export const MyComposition = () => (
  <Composition
    id="LandHorizonDemo"
    component={Demo}
    durationInFrames={T.total}
    fps={30}
    width={1920}
    height={1080}
  />
);
