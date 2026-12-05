import { type CSSProperties, useEffect, useRef } from "react";
import { useMotion } from "../motion";
import * as effects from "../vendor/pixelfx/effects.js";
import { type Beat, type Cue, FxStage } from "./fx";
import { Crest, Crown } from "./pixel";
import { Platform } from "./platform";
import { spotlight } from "./spotlight";

const HITS = effects.doubleSlash.act?.hits ?? [];
const DELAY = 0.35;

// The stage, in effect pixels (CSS scales them by --s): the successor on the left under the light, the
// old #1 on the right, both standing on the floor.
const W = 168;
const H = 72;
const FLOOR = 62;
const WINNER_X = 48;
const LOSER_X = 124;
const CREST_MID = FLOOR - 12;
// The front canvas is larger than the stage so cuts, sparks and confetti can spill past it.
const FRONT = { w: 280, h: 150, x: 60, y: 78 };

const GOLD = ["#2a1a06", "#5c3a0a", "#a36a12", "#e0a02c", "#f2c14e", "#ffe29a", "#ffffff"];

/** Seconds from mount until hit `i` lands, counting the start delay and earlier hit-stops. */
export function hitTime(i: number, delay = DELAY): number {
  const hit = HITS[i];
  if (!hit) return delay;
  return delay + hit.t + HITS.slice(0, i).reduce((sum, h) => sum + (h.stop ?? 0), 0);
}

export const LAST_HIT = HITS.length - 1;

interface Fighter {
  crest: boolean[];
  color: string;
}

/**
 * The old #1 loses the crown: the successor's two cuts cross on it, each hit sparks and freezes, it's knocked
 * back and greys out, the crown jumps to the successor and light fades in on them. `onHit(strength)` lets the
 * caller shake something. With motion off: the end state, still.
 */
export function Dethrone({
  winner,
  loser,
  confetti = false,
  onHit,
  delay = DELAY,
  className,
}: {
  winner: Fighter;
  loser: Fighter;
  confetti?: boolean;
  onHit?: (strength: number) => void;
  delay?: number;
  className?: string;
}) {
  const { reduce } = useMotion();
  const root = useRef<HTMLSpanElement>(null);
  const crown = useRef<HTMLSpanElement>(null);
  const knocked = useRef<HTMLSpanElement>(null);
  const light = useRef<HTMLSpanElement>(null);
  const last = hitTime(LAST_HIT, delay);

  useEffect(() => {
    if (reduce || !root.current) return;
    const s = parseFloat(getComputedStyle(root.current).getPropertyValue("--s")) || 2;
    const hit = last * 1000;
    const gap = (LOSER_X - WINNER_X) * s;
    const runs = [
      knocked.current?.animate(
        [
          { transform: "none", filter: "none" },
          { transform: `translate(${8 * s}px, ${-3 * s}px) rotate(14deg)`, filter: "brightness(2.2)", offset: 0.2 },
          { transform: `translate(${4 * s}px, 0) rotate(8deg)`, filter: "grayscale(1) brightness(0.5)" },
        ],
        { delay: hit, duration: 600, easing: "steps(8, end)", fill: "backwards" },
      ),
      crown.current?.animate(
        [
          { transform: `translate(${gap}px, 0)` },
          { transform: `translate(${gap / 2}px, ${-18 * s}px)`, offset: 0.5 },
          { transform: "none" },
        ],
        { delay: hit + 120, duration: 520, easing: "steps(10, end)", fill: "backwards" },
      ),
      light.current?.animate([{ opacity: 0 }, { opacity: 1 }], {
        delay: hit + 250,
        duration: 900,
        easing: "steps(6, end)",
        fill: "backwards",
      }),
    ];
    return () => runs.forEach((a) => a?.cancel());
  }, [reduce, last]);

  const cx = LOSER_X + FRONT.x;
  const cy = CREST_MID + FRONT.y;
  const beats: Beat[] = HITS.map((h) => ({ at: h.t, run: () => onHit?.(h.amp ?? 1) }));
  const front: Cue[] = [
    { fx: effects.doubleSlash, x: cx - 33, y: cy + 24, options: { palette: GOLD } },
    ...HITS.map((h, i) => ({ fx: effects.hitSpark, at: h.t, x: cx, y: cy + 20, options: { aim: i === 0 ? 0.9 : -0.9 } })),
  ];
  if (confetti) front.push({ fx: effects.confetti, at: (HITS.at(-1)?.t ?? 0) + 0.3, x: WINNER_X + FRONT.x, y: FLOOR + FRONT.y });

  const cell = "calc(var(--s) * 4px)";
  const at = (x: number) => ({ "--x": x }) as CSSProperties;
  return (
    <span ref={root} className={`dethrone ${className ?? ""}`}>
      <span ref={light} className="dethrone-light">
        <FxStage
          size={[W, H]}
          delay={last + 0.25}
          still={2}
          cues={[{ fx: spotlight, x: WINNER_X, y: FLOOR }]}
        />
      </span>
      <Platform width={152} ground={H - FLOOR} />
      <span className="dethrone-fighter" style={at(WINNER_X)}>
        <Crest cells={winner.crest} color={winner.color} cell={cell} className="px-gold" />
      </span>
      <span className="dethrone-fighter dethrone-loser" style={at(LOSER_X)}>
        <span ref={knocked} className="dethrone-knocked">
          <Crest cells={loser.crest} color={loser.color} cell={cell} className="px" />
        </span>
      </span>
      <span ref={crown} className="dethrone-crown" style={at(WINNER_X)}>
        <Crown cell="calc(var(--s) * 2px)" />
      </span>
      <FxStage
        className="dethrone-front"
        size={[FRONT.w, FRONT.h]}
        delay={delay}
        freezes={HITS.map((h) => ({ at: h.t, hold: h.stop ?? 0 }))}
        beats={beats}
        cues={front}
      />
    </span>
  );
}
