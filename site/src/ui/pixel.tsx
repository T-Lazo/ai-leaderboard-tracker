import type { CSSProperties } from "react";

const OFF = "var(--crest-off)";

/** 7×7 bitmaps for the table and category icons; category ones are keyed by the icon name in config.json. */
const ICONS: Record<string, string[]> = {
  hourglass: ["1111111", "0100010", "0011100", "0001000", "0011100", "0111110", "1111111"],
  lightbulb: ["0011100", "0100010", "0100010", "0100010", "0011100", "0011100", "0001000"],
  code: ["0000100", "0000100", "0101010", "1001001", "0101010", "0010000", "0010000"],
  window: ["1111111", "1111111", "1000001", "1000001", "1000001", "1000001", "1111111"],
  chart: ["0000010", "0000010", "0001010", "0001010", "0101010", "0101010", "1111111"],
  magnifier: ["0111000", "1000100", "1000100", "1000100", "0111000", "0000110", "0000011"],
  pencil: ["0000011", "0000111", "0001110", "0011100", "0111000", "1110000", "1100000"],
  coin: ["0011100", "0110110", "1101011", "1101011", "1101011", "0110110", "0011100"],
  clock: ["0011100", "0100010", "1001001", "1001101", "1000001", "0100010", "0011100"],
  sigma: ["1111111", "0100000", "0010000", "0001000", "0010000", "0100000", "1111111"],
  arrows: ["0100010", "1110010", "0100010", "0100010", "0100010", "0100111", "0100010"],
  sun: ["0001000", "1000001", "0011100", "1011101", "0011100", "1000001", "0001000"],
  moon: ["0011100", "0111000", "1110000", "1110000", "1111000", "0111110", "0011100"],
  generic: ["1111111", "1000001", "1011101", "1010101", "1011101", "1000001", "1111111"],
};

const CROWN = ["1001001", "1101011", "1111111", "1111111", "0111110"];

/** A cell size: a number of CSS pixels, or any CSS length (e.g. one that scales with a custom property). */
type Cell = number | string;
const len = (cell: Cell) => (typeof cell === "number" ? `${cell}px` : cell);

function Bitmap({ rows, color, cell, className }: { rows: string[]; color: string; cell: Cell; className?: string }) {
  const width = rows[0]?.length ?? 0;
  const style: CSSProperties = {
    gridTemplateColumns: `repeat(${width}, ${len(cell)})`,
    gridAutoRows: len(cell),
  };
  return (
    <span className={`bitmap ${className ?? ""}`} style={style} aria-hidden="true">
      {rows.flatMap((row, r) =>
        [...row].map((bit, c) => <span key={`${r}-${c}`} style={{ background: bit === "1" ? color : "transparent" }} />),
      )}
    </span>
  );
}

export function PixelIcon({ name, color = "var(--text-2)", cell = 3 }: { name: string; color?: string; cell?: number }) {
  return <Bitmap rows={ICONS[name] ?? ICONS.generic!} color={color} cell={cell} />;
}

export function Crown({ cell = 5 }: { cell?: Cell }) {
  return <Bitmap rows={CROWN} color="var(--gold-fill)" cell={cell} />;
}

/** The model's 5×5 badge; `cells` comes from the pipeline, already mirrored. */
export function Crest({ cells, color, cell = 6, className }: { cells: boolean[]; color: string; cell?: Cell; className?: string }) {
  const rows = Array.from({ length: 5 }, (_, r) => cells.slice(r * 5, r * 5 + 5));
  return (
    <span className={`crest ${className ?? ""}`} aria-hidden="true" style={{ gridTemplateColumns: `repeat(5, ${len(cell)})`, gridAutoRows: len(cell) }}>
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

export function TierTile({ letter, size = 36 }: { letter: string; size?: number }) {
  return (
    <span className={`tier-tile ${letter === "S" ? "tier-s" : ""}`} style={{ width: size, height: size, fontSize: size * 0.6 }}>
      {letter}
    </span>
  );
}
