import type { CSSProperties } from "react";

// In effect pixels (CSS scales them by --s): a lit gold edge, a stone face laid in bricks, and an underside
// that steps in twice. Its top row is the ground the scene stands on (see .platform in styles.css).
export const PLATFORM_HEIGHT = 16;
const BRICK = 12;

type Rect = [x: number, y: number, w: number, h: number, fill: string];

function rects(w: number): Rect[] {
  const out: Rect[] = [
    [0, 0, w, 1, "var(--plat-hi)"],
    [0, 1, w, 2, "var(--plat-gold)"],
    [0, 3, w, 1, "var(--plat-shadow)"],
    [0, 4, w, 7, "var(--plat-stone)"],
    [0, 7, w, 1, "var(--plat-mortar)"],
    [0, 11, w, 1, "var(--plat-trim)"],
    [4, 12, w - 8, 2, "var(--plat-under-1)"],
    [10, 14, w - 20, 2, "var(--plat-under-2)"],
  ];
  // brick joints, every other course shifted by half a brick
  for (let x = BRICK; x < w; x += BRICK) out.push([x, 4, 1, 3, "var(--plat-mortar)"]);
  for (let x = BRICK / 2; x < w; x += BRICK) out.push([x, 8, 1, 3, "var(--plat-mortar)"]);
  return out;
}

/**
 * A floating stone stage for a scene's crests, `width` effect pixels wide, centred in the scene with its top row
 * `ground` effect pixels up from the scene's bottom edge.
 */
export function Platform({ width, ground }: { width: number; ground: number }) {
  return (
    <svg
      className="platform"
      aria-hidden="true"
      viewBox={`0 0 ${width} ${PLATFORM_HEIGHT}`}
      shapeRendering="crispEdges"
      style={{ width: `calc(${width}px * var(--s))`, "--ground": ground } as CSSProperties}
    >
      {rects(width).map(([x, y, w, h, fill]) => (
        <rect key={`${x}-${y}`} x={x} y={y} width={w} height={h} fill={fill} />
      ))}
    </svg>
  );
}
