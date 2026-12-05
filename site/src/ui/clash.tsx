import * as effects from "../vendor/pixelfx/effects.js";
import { FxStage } from "./fx";
import { Crest, Crown } from "./pixel";
import { Platform } from "./platform";

// The stage is 176 by 96 effect pixels (CSS scales them by --s), with the ground 12 up from the bottom. The two
// crests stand at either end; each beam leaves its crest's front edge at chest height and is cut off at the
// middle, where the explosion keeps going off. See .clash in styles.css.
const W = 176;
const H = 96;
const MID = W / 2;
const GROUND = 12;
const CHEST = 70;
const EDGE = 30; // the left crest's front edge; the right one's is W - EDGE
// where the beam effect leaves its caster, relative to its origin
const HAND = { x: 15, y: -24 };
const BOOM = 1.7;
// three explosions a third of a cycle apart, alternating colours, so the blast never dies down
const BLASTS = [0, 1, 2].map((i) => (BOOM / 3) * i);
// the explosion is drawn with pixels half the size of the rest, so it stays a clash point instead of a
// white-out that swallows both beams
const FINE = 2;

const NAVY = [10, 8, 40];
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mixed = (a: number[], b: number[], k: number) =>
  `#${a.map((v, i) => Math.round(v + ((b[i] ?? 0) - v) * k).toString(16).padStart(2, "0")).join("")}`;

/** A palette for one colour, dark to white: night navy, up through the colour, out to white. */
export function ramp(hex: string): string[] {
  const c = rgb(hex);
  const white = [255, 255, 255];
  return [
    mixed(NAVY, c, 0.15),
    mixed(NAVY, c, 0.32),
    mixed(NAVY, c, 0.55),
    mixed(NAVY, c, 0.8),
    mixed(c, c, 0),
    mixed(c, white, 0.45),
    mixed(c, white, 0.78),
    "#ffffff",
  ];
}

const VIOLET = "#9a48ec";

interface Side {
  crest: boolean[];
  color: string;
}

/**
 * Two models level at the top: each fires a beam in its own colour and they meet exactly halfway, where an
 * explosion keeps going off and neither side gains. The crown hangs over the middle. With motion off, one
 * still frame.
 */
export function Clash({ left, right, className }: { left: Side; right: Side; className?: string }) {
  // two models of one family would fire the same colour, so the right one switches to violet
  const rightColor = right.color.toLowerCase() === left.color.toLowerCase() ? VIOLET : right.color;
  const leftBeam = ramp(left.color);
  const rightBeam = ramp(rightColor);
  return (
    <span className={`clash ${className ?? ""}`}>
      <Platform width={172} ground={GROUND} />
      <FxStage
        className="clash-beam clash-beam-left"
        size={[MID, H]}
        loop
        still={0.6}
        cues={[{ fx: effects.arcaneBeam, x: EDGE - HAND.x, y: CHEST - HAND.y, options: { palette: leftBeam } }]}
      />
      <FxStage
        className="clash-beam clash-beam-right"
        size={[MID, H]}
        loop
        still={0.6}
        cues={[
          {
            fx: effects.arcaneBeam,
            x: W - EDGE + HAND.x - MID,
            y: CHEST - HAND.y,
            options: { palette: rightBeam, flip: true, seed: 11 },
          },
        ]}
      />
      <FxStage
        className="clash-boom"
        size={[W * FINE, (H + 48) * FINE]}
        loop
        still={0.5}
        cues={BLASTS.map((at, i) => {
          const [main, accent] = i % 2 ? [rightBeam, leftBeam] : [leftBeam, rightBeam];
          return {
            fx: effects.plasmaExplosion,
            at,
            x: MID * FINE,
            y: (CHEST + 48) * FINE,
            every: BOOM,
            options: { palette: main.slice(1), accent: accent.slice(2, 7), seed: 7 + i },
          };
        })}
      />
      <span className="clash-crest clash-crest-left">
        <Crest cells={left.crest} color={left.color} cell="calc(var(--s) * 4px)" className="px-gold" />
      </span>
      <span className="clash-crest clash-crest-right">
        <Crest cells={right.crest} color={right.color} cell="calc(var(--s) * 4px)" className="px-gold" />
      </span>
      <span className="clash-crown">
        <Crown cell="calc(var(--s) * 2px)" />
      </span>
    </span>
  );
}
