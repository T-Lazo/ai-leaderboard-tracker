import { type ReactNode, type RefObject, useEffect, useRef } from "react";
import { useMotion } from "../motion";

interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

const clamp = (v: number) => Math.max(-1, Math.min(1, v));

/**
 * Where the pointer sits on a box: x and y from -1 to 1 (0 is the centre), snapped to `steps` per half so
 * tilts move in whole steps, plus its offset in pixels snapped to the `grid` of the highlight's dots, so the
 * lit patch moves dot by dot. An empty box reads as flat.
 */
export function tiltAt(box: Box, px: number, py: number, steps = 4, grid = 8) {
  if (box.width <= 0 || box.height <= 0) return { x: 0, y: 0, gx: 0, gy: 0 };
  const x = clamp(((px - box.left) / box.width) * 2 - 1);
  const y = clamp(((py - box.top) / box.height) * 2 - 1);
  const snap = (v: number) => Math.round(v * steps) / steps || 0;
  const dot = (v: number) => Math.round(v / grid) * grid;
  return { x: snap(x), y: snap(y), gx: dot(px - box.left), gy: dot(py - box.top) };
}

/**
 * Tilt for an element that turns toward the pointer anywhere on screen: like `tiltAt`, but measured over a
 * screen-sized box centred on the element, so it leans fully only when the pointer is half a screen away.
 */
export function followAt(box: Box, screen: { width: number; height: number }, px: number, py: number, steps = 8) {
  const cx = box.left + box.width / 2;
  const cy = box.top + box.height / 2;
  const { x, y } = tiltAt(
    { left: cx - screen.width / 2, top: cy - screen.height / 2, width: screen.width, height: screen.height },
    px,
    py,
    steps,
  );
  return { x, y };
}

const FINE = "(hover: hover) and (pointer: fine)";

/**
 * Follows the pointer: sets --tx, --ty (-1 to 1, stepped) and, while the pointer is over the element, --gx,
 * --gy (pixels) and the `pointer-in` class; `pointer-on` marks that following is possible. By default the tilt
 * comes from the pointer over the element and resets when it leaves; with `follow: "screen"` the element
 * turns toward the pointer wherever it is. Off with motion off and on touch screens, where it stays flat.
 */
export function usePointer<T extends HTMLElement>({ follow = "self" }: { follow?: "self" | "screen" } = {}): RefObject<
  T | null
> {
  const ref = useRef<T>(null);
  const { reduce } = useMotion();

  useEffect(() => {
    const el = ref.current;
    if (!el || reduce || !window.matchMedia?.(FINE).matches) return;
    const screen = follow === "screen";
    const source: HTMLElement | Window = screen ? window : el;
    let raf = 0;
    let last: PointerEvent | null = null;
    let inside = false;
    const set = (name: string, value: string) => el.style.setProperty(name, value);
    const paint = () => {
      raf = 0;
      if (!last) return;
      const box = el.getBoundingClientRect();
      const here = tiltAt(box, last.clientX, last.clientY);
      const t = screen ? followAt(box, { width: innerWidth, height: innerHeight }, last.clientX, last.clientY) : here;
      set("--tx", String(t.x));
      set("--ty", String(t.y));
      if (inside) {
        set("--gx", `${here.gx}px`);
        set("--gy", `${here.gy}px`);
      }
    };
    const move = (e: Event) => {
      last = e as PointerEvent;
      if (!raf) raf = requestAnimationFrame(paint);
    };
    const reset = () => {
      last = null;
      for (const v of ["--tx", "--ty", "--gx", "--gy"]) el.style.removeProperty(v);
    };
    const enter = () => {
      inside = true;
      el.classList.add("pointer-in");
    };
    const leave = () => {
      inside = false;
      el.classList.remove("pointer-in");
      if (!screen) reset();
    };
    // with screen follow, flatten when the pointer leaves the page
    const out = (e: PointerEvent) => {
      if (!e.relatedTarget) reset();
    };
    el.classList.add("pointer-on");
    el.addEventListener("pointerenter", enter);
    el.addEventListener("pointerleave", leave);
    source.addEventListener("pointermove", move);
    if (screen) document.addEventListener("pointerout", out);
    return () => {
      cancelAnimationFrame(raf);
      leave();
      reset();
      el.classList.remove("pointer-on");
      el.removeEventListener("pointerenter", enter);
      el.removeEventListener("pointerleave", leave);
      source.removeEventListener("pointermove", move);
      document.removeEventListener("pointerout", out);
    };
  }, [reduce, follow]);

  return ref;
}

/** A card that tilts toward the pointer, with a highlight under it and a hard shadow that shifts the other way. */
export function TiltCard({ className, children }: { className: string; children: ReactNode }) {
  const ref = usePointer<HTMLDivElement>();
  return (
    <div ref={ref} className={`tilt ${className}`}>
      {children}
    </div>
  );
}
