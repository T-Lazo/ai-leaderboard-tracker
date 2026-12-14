import raw from "../../pipeline/config.json";
import type { CategoryText, Config, Preset } from "./generated/pipeline";

/** The pipeline's own config file, bundled at build time so both sides use the same thresholds and presets. */
export const config = raw as Config;

const GENERIC: CategoryText = {
  specialist: "",
  phrase: "",
  description: "A LiveBench test suite, scored 0–100.",
  icon: "generic",
};

/** Description and icon for a category; a category LiveBench adds later still gets a generic entry. */
export function categoryText(name: string): CategoryText {
  return config.category_text[name] ?? GENERIC;
}

// the order categories are shown in on the leaderboard; one LiveBench adds later goes after these
const DISPLAY_ORDER = ["Long Agentic", "Coding", "Design", "Reasoning", "Browser", "Data Analysis", "Research"];

/** The categories in display order, whatever order the data lists them in. */
export function inDisplayOrder<T extends { name: string }>(categories: T[]): T[] {
  const place = (name: string) => {
    const i = DISPLAY_ORDER.indexOf(name);
    return i === -1 ? DISPLAY_ORDER.length : i;
  };
  return [...categories].sort((a, b) => place(a.name) - place(b.name));
}

export function presetById(id: string): Preset {
  const preset = config.presets.find((p) => p.id === id);
  if (!preset) throw new Error(`unknown preset ${id}`);
  return preset;
}

/** Looks up a preset from URL query input, falling back to the official preset on unknown values. */
export function resolvePreset(id: string | null): Preset {
  return (id ? config.presets.find((p) => p.id === id) : undefined) ?? presetById("official");
}
