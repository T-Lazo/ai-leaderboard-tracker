import { type CSSProperties, useEffect, useState } from "react";
import { useMotion } from "../motion";

const OFF = "var(--seg-off)";

/** 7×7 bitmaps for the category icons, keyed by the icon name in config.json. */
const ICONS: Record<string, string[]> = {
  hourglass: ["1111111", "0100010", "0011100", "0001000", "0011100", "0111110", "1111111"],
  lightbulb: ["0011100", "0100010", "0100010", "0100010", "0011100", "0011100", "0001000"],
  code: ["0000000", "0010100", "0100010", "1001001", "0100010", "0010100", "0000000"],
  window: ["1111111", "1111111", "1000001", "1000001", "1000001", "1000001", "1111111"],
  chart: ["0000010", "0000010", "0001010", "0001010", "0101010", "0101010", "1111111"],
  magnifier: ["0111000", "1000100", "1000100", "1000100", "0111000", "0000110", "0000011"],
  pencil: ["0000011", "0000111", "0001110", "0011100", "0111000", "1110000", "1100000"],
  generic: ["1111111", "1000001", "1011101", "1010101", "1011101", "1000001", "1111111"],
};

const CROWN = ["1001001", "1101011", "1111111", "1111111", "0111110"];

function Bitmap({ rows, color, cell, className }: { rows: string[]; color: string; cell: number; className?: string }) {
  const width = rows[0]?.length ?? 0;
  const style: CSSProperties = {
    gridTemplateColumns: `repeat(${width}, ${cell}px)`,
    gridAutoRows: `${cell}px`,
  };
  return (
    <span className={`bitmap ${className ?? ""}`} style={style} aria-hidden="true">
      {rows.flatMap((row, r) =>
        [...row].map((bit, c) => <span key={`${r}-${c}`} style={{ background: bit === "1" ? color : "transparent" }} />),
      )}
    </span>
  );
}

export function PixelIcon({ name, color = "var(--gold)", cell = 3 }: { name: string; color?: string; cell?: number }) {
  return <Bitmap rows={ICONS[name] ?? ICONS.generic!} color={color} cell={cell} />;
}

export function Crown({ cell = 5 }: { cell?: number }) {
  return <Bitmap rows={CROWN} color="var(--gold)" cell={cell} />;
}

/** The model's 5×5 badge; `cells` comes from the pipeline, already mirrored. */
export function Crest({ cells, color, cell = 6, className }: { cells: boolean[]; color: string; cell?: number; className?: string }) {
  const rows = Array.from({ length: 5 }, (_, r) => cells.slice(r * 5, r * 5 + 5));
  return (
    <span className={`crest ${className ?? ""}`} aria-hidden="true" style={{ gridTemplateColumns: `repeat(5, ${cell}px)`, gridAutoRows: `${cell}px` }}>
      {rows.flatMap((row, r) => row.map((on, c) => <span key={`${r}-${c}`} style={{ background: on ? color : OFF }} />))}
    </span>
  );
}

/** A 0–100 value as a row of pixel segments. */
export function Segments({
  value,
  count = 10,
  highlight = false,
  reverse = false,
  size = "sm",
}: {
  value: number | null;
  count?: number;
  highlight?: boolean;
  reverse?: boolean;
  size?: "sm" | "md" | "lg";
}) {
  const lit = value === null ? 0 : Math.round(value / (100 / count));
  const segs = Array.from({ length: count }, (_, i) => (i < lit ? (highlight ? "seg best" : "seg on") : "seg"));
  if (reverse) segs.reverse();
  return (
    <span className={`segs segs-${size}`} aria-hidden="true">
      {segs.map((cls, i) => (
        <span key={i} className={cls} />
      ))}
    </span>
  );
}

const FX = {
  gem: { frames: 144, width: 448, height: 448 },
  achievement: { frames: 73, width: 440, height: 144 },
  lightning: { frames: 91, width: 480, height: 528 },
  confetti: { frames: 103, width: 400, height: 280 },
  "level-up": { frames: 97, width: 352, height: 276 },
} as const;

const FRAME_MS = 30;

/**
 * A pixelfx effect (pre-rendered from pixelfx). Plays once when shown, then settles on a still frame;
 * with motion off it shows the still frame only.
 */
export function Fx({ name, width, alt = "", className }: { name: keyof typeof FX; width: number; alt?: string; className?: string }) {
  const { reduce } = useMotion();
  const fx = FX[name];
  const [done, setDone] = useState(false);
  useEffect(() => {
    if (reduce) return;
    setDone(false);
    const timer = window.setTimeout(() => setDone(true), fx.frames * FRAME_MS);
    return () => window.clearTimeout(timer);
  }, [reduce, fx.frames]);
  const still = reduce || done;
  return (
    <img
      className={`pixel ${className ?? ""}`}
      src={`/fx/${name}.${still ? "png" : "gif"}`}
      alt={alt}
      width={width}
      height={Math.round((width * fx.height) / fx.width)}
    />
  );
}

export function TierTile({ letter, size = 36 }: { letter: string; size?: number }) {
  return (
    <span className={`tier-tile ${letter === "S" ? "tier-s" : ""}`} style={{ width: size, height: size, fontSize: size * 0.6 }}>
      {letter}
    </span>
  );
}
