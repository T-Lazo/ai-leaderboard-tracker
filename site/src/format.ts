import type { Category, ModelResult, Preset } from "./generated/pipeline";
import { weightsFor } from "./ranking/standings";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "20261106" → "6 Nov 2026" (release folders are dates without separators). */
export function releaseDate(day: string): string {
  const month = MONTHS[Number(day.slice(4, 6)) - 1];
  if (day.length !== 8 || !month) return day;
  return `${Number(day.slice(6, 8))} ${month} ${day.slice(0, 4)}`;
}

/** ISO timestamp → "2 Dec 2026". */
export function isoDate(iso: string): string {
  return releaseDate(iso.slice(0, 10).replaceAll("-", ""));
}

export const score = (value: number | null | undefined): string => (value == null ? "–" : value.toFixed(1));
export const points = (value: number): string => `${value >= 0 ? "+" : "−"}${Math.abs(value).toFixed(1)}`;
export const cost = (value: number | null): string => (value === null ? "–" : `$${value.toFixed(2)}`);
export const minutes = (value: number | null): string => (value === null ? "–" : String(value));

export function listJoin(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

export function rankChange(model: Pick<ModelResult, "rank_change" | "is_new" | "previous_rank">): {
  text: string;
  kind: "up" | "down" | "same" | "new" | "none";
  label: string;
} {
  if (model.is_new) return { text: "NEW", kind: "new", label: "New this release" };
  if (model.rank_change === null) return { text: "–", kind: "none", label: "No previous release to compare" };
  if (model.rank_change > 0) return { text: `▲${model.rank_change}`, kind: "up", label: `Up ${model.rank_change}` };
  if (model.rank_change < 0) return { text: `▼${-model.rank_change}`, kind: "down", label: `Down ${-model.rank_change}` };
  return { text: "–", kind: "same", label: "Same rank as last release" };
}

/** Plain description of a preset's weights, e.g. "LiveBench weights: Long Agentic ×2, Coding and Design ×1.5, the rest ×1." */
export function presetNote(preset: Preset, categories: Category[]): string {
  const weights = weightsFor(categories, preset);
  const groups = new Map<number, string[]>();
  for (const c of categories) {
    const w = weights[c.name] ?? 1;
    if (w !== 1) groups.set(w, [...(groups.get(w) ?? []), c.name]);
  }
  const parts = [...groups.entries()].sort((a, b) => b[0] - a[0]).map(([w, names]) => `${listJoin(names)} ×${w}`);
  let note = parts.length ? `${parts.join(", ")}, the rest ×1.` : "Every category counts the same.";
  if (preset.weights === "livebench") note = `LiveBench weights: ${parts.length ? note : "every category counts the same."}`;
  if (preset.max_cost_per_task != null) note += ` Only models under US$${preset.max_cost_per_task} per task.`;
  return note;
}

/** How many places in each category get a gold glow. */
export const GLOW_PLACES = 5;

/**
 * Gold glow for a model's place in one category across the whole release: 1 (brightest) for first through
 * `GLOW_PLACES` (faintest), 0 for everyone below and for a missing score. Models level on a score share a place.
 */
export function glowLevel(fieldRank: number | undefined): number {
  return fieldRank !== undefined && fieldRank >= 1 && fieldRank <= GLOW_PLACES ? fieldRank : 0;
}
