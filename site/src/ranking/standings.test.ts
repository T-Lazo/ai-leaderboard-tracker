import { describe, expect, it } from "vitest";
import { config, presetById, resolvePreset } from "../config";
import parity from "../generated/parity.json";
import type { Category, Standing } from "../generated/pipeline";
import { type RankInput, standings } from "./standings";

interface ParityCase {
  date: string;
  view: { categories: Category[]; models: RankInput[] };
  expected: Record<string, Standing[]>;
}

const cases = parity as ParityCase[];

describe("preset re-sort matches the pipeline exactly", () => {
  it("has cases for every preset", () => {
    expect(cases.length).toBeGreaterThan(0);
    for (const c of cases) expect(Object.keys(c.expected).sort()).toEqual(config.presets.map((p) => p.id).sort());
  });

  for (const c of cases) {
    for (const preset of config.presets) {
      it(`${c.date} · ${preset.id}`, () => {
        const got = standings(c.view.categories, c.view.models, presetById(preset.id), config);
        const want = c.expected[preset.id] ?? [];
        expect(got.map(({ overall, ...rest }) => rest)).toEqual(want.map(({ overall, ...rest }) => rest));
        got.forEach((s, i) => expect(s.overall).toBeCloseTo(want[i]?.overall ?? NaN, 9));
      });
    }
  }
});

describe("resolvePreset", () => {
  it("falls back to official for null or unknown query values", () => {
    expect(resolvePreset(null).id).toBe("official");
    expect(resolvePreset("not-a-preset").id).toBe("official");
    expect(resolvePreset("budget").id).toBe("budget");
  });
});
