// Shafts of light falling on one spot, modelled on pixelfx's "God rays" (posterized bands, a pool on the floor,
// dust that only shows inside a beam) but aimed at a point, so it can light one crest on a small stage.
import { fit, type FxModule } from "../vendor/pixelfx/core/index.js";

interface Out {
  c: number;
  a: number;
  l: number;
  k: number;
}
interface Painter {
  shade(x0: number, y0: number, x1: number, y1: number, fn: (x: number, y: number, out: Out) => number | void): void;
  px(x: number, y: number, c: number): void;
  glow(x: number, y: number, r: number, c: number, k?: number): void;
}

const D = 6;
const TOP = -72;
const SRC = [-26, -150] as const;
const AXIS = Math.atan2(-SRC[0], -SRC[1]);
// angle off the axis, half width (radians), strength, breaths per loop
const SHAFTS = [
  { c: -0.1, h: 0.035, k: 0.7, b: 1 },
  { c: -0.03, h: 0.05, k: 1, b: 2 },
  { c: 0.05, h: 0.025, k: 0.6, b: 3 },
  { c: 0.11, h: 0.04, k: 0.8, b: 1 },
];
const WHITE = fit(["#ffffff"], 1)[0]!;
const TAU = Math.PI * 2;
const noise = (i: number, k: number) => {
  const v = Math.sin(i * 127.1 + k * 311.7) * 43758.5453;
  return v - Math.floor(v);
};

function strength(x: number, y: number, t: number): number {
  const ang = Math.atan2(x - SRC[0], y - SRC[1]) - AXIS;
  let e = 0;
  SHAFTS.forEach((s, i) => {
    const q = Math.abs(ang - s.c) / s.h;
    if (q < 1) e += s.k * (0.75 + 0.25 * Math.sin((TAU * s.b * t) / D + i * 2)) * (1 - q * q) ** 1.5;
  });
  return e;
}

export const spotlight: FxModule = {
  meta: {
    name: "Spotlight",
    size: [96, 80],
    origin: [48, 74],
    duration: D,
    loop: true,
    options: { palette: ["#3a2810", "#7a5a24", "#c89a44", "#f2d27a", "#fff2c4", "#ffffff", "#ffffff"] },
  },
  create: () => ({
    draw(p: Painter, t: number, o: { palette: string[] }) {
      const C = fit(o.palette, 7);
      p.shade(-44, TOP, 44, 3, (x, y, out) => {
        const floor = y > -1.5;
        const fade = Math.min(1, (y - TOP) / 30);
        let e = strength(x, y, t) * fade;
        if (floor) e = Math.max(e, 1.1 * (1 - (x / 24) ** 2));
        if (e < 0.08) return;
        out.c = C[e > 1 ? 6 : e > 0.75 ? 5 : e > 0.5 ? 4 : e > 0.3 ? 3 : 2]!;
        out.a = floor ? 0.85 : Math.min(0.75, 0.12 + e * 0.45);
        out.l = C[4]!;
        out.k = e * (floor ? 0.3 : 0.2);
      });
      for (let i = 0; i < 28; i++) {
        const x = -22 + noise(i, 1) * 44 + 4 * Math.sin((TAU * t) / D + noise(i, 2) * TAU);
        const y = -66 + noise(i, 3) * 62 + 3 * Math.sin((TAU * 2 * t) / D + i);
        const e = strength(x, y, t);
        if (e < 0.25) continue;
        p.px(x, y, e > 0.6 ? WHITE : C[5]!);
        p.glow(x, y, 4, C[4]!, 0.3 * Math.min(1, e));
      }
      p.glow(0, -2, 26, C[3]!, 0.25);
    },
  }),
};
