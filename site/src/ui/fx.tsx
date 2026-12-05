import { type CSSProperties, useEffect, useRef } from "react";
import { useMotion } from "../motion";
import { clearFrame, composite, createFrame, createFx, type FxInstance, type FxModule } from "../vendor/pixelfx/core/index.js";

/** One effect in a sequence: when it starts (seconds) and where its origin sits on the canvas. */
export interface Cue {
  fx: FxModule;
  at?: number;
  x: number;
  y: number;
  options?: Record<string, unknown>;
  /** Start it again every so many seconds, so a one-shot keeps going on a looping stage. */
  every?: number;
}

/** Something to run at a moment in the sequence, such as a shake. Skipped with motion off. */
export interface Beat {
  at: number;
  run: () => void;
}

/** A hit-stop: the effects' clock holds still for `hold` seconds at `at`. */
export interface Freeze {
  at: number;
  hold: number;
}

interface StageProps {
  cues: Cue[];
  /** Canvas size in effect pixels. */
  size: [number, number];
  beats?: Beat[];
  freezes?: Freeze[];
  /** Seconds to wait before starting. */
  delay?: number;
  /** With motion off, the moment to draw (seconds); unset draws nothing. */
  still?: number;
  /** Keep playing looping effects for as long as the stage is on screen, instead of stopping at the end. */
  loop?: boolean;
  className?: string;
  style?: CSSProperties;
}

const STEP = 1 / 60;

/**
 * Plays pixelfx effects live on one canvas, once per mount, so they replay on every visit (a finished GIF
 * doesn't). With motion off it draws a single frame and runs no beats.
 */
export function FxStage({ cues, size, beats = [], freezes = [], delay = 0, still, loop = false, className, style }: StageProps) {
  const { reduce } = useMotion();
  const canvas = useRef<HTMLCanvasElement>(null);
  const [w, h] = size;

  useEffect(() => {
    const ctx = canvas.current?.getContext("2d");
    if (!ctx) return;
    const frame = createFrame(w, h);
    const image = ctx.createImageData(w, h);
    const live: (FxInstance | null)[] = cues.map(() => null);
    const born = cues.map((cue) => cue.at ?? 0);

    const advance = (clock: number, dt: number) => {
      cues.forEach((cue, i) => {
        let start = born[i] ?? 0;
        if (clock < start) return;
        if (cue.every && clock - start >= cue.every) {
          start = born[i] = start + cue.every * Math.floor((clock - start) / cue.every);
          live[i] = null;
        }
        let fx = live[i];
        if (!fx) {
          fx = live[i] = createFx(cue.fx, { ...cue.options, x: cue.x, y: cue.y });
          fx.update(clock - start);
        } else fx.update(dt);
      });
    };
    const paint = () => {
      clearFrame(frame);
      for (const fx of live) fx?.draw(frame);
      composite(frame, image.data, null);
      ctx.putImageData(image, 0, 0);
    };

    if (reduce) {
      if (still === undefined) return;
      for (let t = 0; t < still; t += STEP) advance(t, STEP);
      paint();
      return;
    }

    const end = loop ? Infinity : Math.max(...cues.map((c) => (c.at ?? 0) + c.fx.meta.duration));
    const pending = [...beats].sort((a, b) => a.at - b.at);
    const stops = [...freezes].sort((a, b) => a.at - b.at);
    let clock = 0;
    let held = 0;
    let last = 0;
    let raf = 0;

    const tick = (now: number) => {
      const dt = last ? Math.min((now - last) / 1000, 0.05) : 0;
      last = now;
      if (held > 0) held -= dt;
      else {
        const next = clock + dt;
        const stop = stops[0];
        if (stop && next >= stop.at) {
          stops.shift();
          advance(stop.at, stop.at - clock);
          clock = stop.at;
          held = stop.hold;
        } else {
          advance(next, dt);
          clock = next;
        }
      }
      while (pending[0] && pending[0].at <= clock) pending.shift()!.run();
      paint();
      if (clock < end || held > 0) raf = requestAnimationFrame(tick);
    };
    let visible = true;
    const start = () => {
      if (raf || !visible) return;
      last = 0;
      raf = requestAnimationFrame(tick);
    };
    const timer = window.setTimeout(start, delay * 1000);
    // a loop rests while it's scrolled out of view
    const seen =
      loop && typeof IntersectionObserver !== "undefined"
      ? new IntersectionObserver(([entry]) => {
          visible = entry?.isIntersecting ?? true;
          if (visible) start();
          else {
            cancelAnimationFrame(raf);
            raf = 0;
          }
        })
      : null;
    if (seen && canvas.current) seen.observe(canvas.current);
    return () => {
      window.clearTimeout(timer);
      cancelAnimationFrame(raf);
      seen?.disconnect();
    };
    // cues and beats are rebuilt on each render: replay only on mount or when motion is switched
  }, [reduce, w, h, loop]);

  return <canvas ref={canvas} width={w} height={h} className={`pixel ${className ?? ""}`} style={style} aria-hidden="true" />;
}

/** Shakes an element in pixel steps that die down, with a short bright flash. Uses `translate`, so it adds to any tilt. */
export function rumble(el: HTMLElement | null, amp: number, ms: number) {
  if (!el) return;
  const jolts = [
    [1, -0.5],
    [-1, 0.5],
    [0.5, 1],
    [-0.5, -1],
    [0.25, 0.5],
    [0, 0],
  ];
  el.animate(
    jolts.map(([x = 0, y = 0], i) => {
      const k = amp * (1 - i / jolts.length);
      return {
        translate: `${Math.round(x * k)}px ${Math.round(y * k)}px`,
        filter: i === 0 ? "brightness(1.6)" : "none",
        easing: "steps(1, end)",
      };
    }),
    { duration: ms },
  );
}

/** Drops an element in from slightly large, starting `atMs` from now; it stays hidden until then. */
export function stamp(el: HTMLElement | null, atMs: number) {
  el?.animate(
    [
      { transform: "scale(1.4)", opacity: 0 },
      { transform: "scale(0.94)", opacity: 1, offset: 0.6 },
      { transform: "scale(1)", opacity: 1 },
    ],
    { delay: atMs, duration: 220, easing: "steps(4, end)", fill: "backwards" },
  );
}
