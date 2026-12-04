import { describe, expect, it } from "vitest";
import { presetById } from "./config";
import { glowLevel, listJoin, points, presetNote, rankChange, releaseDate } from "./format";
import type { Category } from "./generated/pipeline";

const categories: Category[] = [
  ["Long Agentic", 2],
  ["Reasoning", 1],
  ["Coding", 1.5],
  ["Browser", 1],
  ["Data Analysis", 1],
  ["Research", 1],
  ["Design", 1.5],
].map(([name, weight]) => ({ name: name as string, columns: [], weight: weight as number }));

describe("format", () => {
  it("reads release folder dates", () => {
    expect(releaseDate("20261106")).toBe("6 Nov 2026");
    expect(releaseDate("nonsense")).toBe("nonsense");
  });

  it("joins lists in plain English", () => {
    expect(listJoin(["A"])).toBe("A");
    expect(listJoin(["A", "B", "C"])).toBe("A, B and C");
  });

  it("signs point changes", () => {
    expect(points(5.61)).toBe("+5.6");
    expect(points(-2.65)).toBe("−2.6");
  });

  it("describes rank changes", () => {
    expect(rankChange({ is_new: true, rank_change: null, previous_rank: null }).text).toBe("NEW");
    expect(rankChange({ is_new: false, rank_change: 3, previous_rank: 7 }).text).toBe("▲3");
    expect(rankChange({ is_new: false, rank_change: -2, previous_rank: 1 }).text).toBe("▼2");
    expect(rankChange({ is_new: false, rank_change: null, previous_rank: null }).kind).toBe("none");
  });

  it("describes presets from their weights", () => {
    expect(presetNote(presetById("official"), categories)).toBe(
      "LiveBench weights: Long Agentic ×2, Coding and Design ×1.5, the rest ×1.",
    );
    expect(presetNote(presetById("equal"), categories)).toBe("Every category counts the same.");
    expect(presetNote(presetById("coding"), categories)).toBe("Coding ×3, Long Agentic ×2, the rest ×1.");
    expect(presetNote(presetById("budget"), categories)).toMatch(/Only models under US\$1 per task\.$/);
  });
});

describe("glowLevel", () => {
  it("lights the top five in a category, brightest first", () => {
    expect([1, 2, 3, 4, 5].map((r) => glowLevel(r))).toEqual([1, 2, 3, 4, 5]);
  });

  it("leaves the rest of the field and missing scores dark", () => {
    expect(glowLevel(6)).toBe(0);
    expect(glowLevel(40)).toBe(0);
    expect(glowLevel(undefined)).toBe(0);
  });

  it("lets models level on a score share a glow", () => {
    // two models joint first both have field rank 1; the next is rank 3
    expect([1, 1, 3].map((r) => glowLevel(r))).toEqual([1, 1, 3]);
  });
});
