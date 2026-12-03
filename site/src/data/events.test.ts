import { describe, expect, it } from "vitest";
import { config } from "../config";
import { isTied } from "../ranking/standings";
import { readEvents } from "./events";

describe("readEvents", () => {
  it("reads every kind the pipeline writes", () => {
    const events = readEvents([
      {
        kind: "new_leader",
        data: { model: "a", previous_leader: "b", score: 87.4, lead_over_second: 2.6, second: "c" },
      },
      { kind: "new_models", data: { models: [{ model: "a", rank: 1 }] } },
      { kind: "biggest_gain", data: { model: "d", change: 5.6 } },
      { kind: "biggest_drop", data: { model: "e", change: -6.3 } },
      { kind: "harder_release", data: { returning: 32, lower: 29, median_change: -2.7 } },
      { kind: "category_leader", data: { category: "Browser", model: "a", previous_leader: "b", lead: 2.3 } },
      { kind: "something_new", data: {} },
    ]);
    expect(events.leader?.kind).toBe("new_leader");
    expect(events.newModels).toEqual([{ model: "a", rank: 1 }]);
    expect(events.biggestDrop?.change).toBe(-6.3);
    expect(events.harder?.lower).toBe(29);
    expect(events.categoryLeaders[0]?.category).toBe("Browser");
  });

  it("fails loudly on a malformed event", () => {
    expect(() => readEvents([{ kind: "biggest_gain", data: { model: "d" } }])).toThrow(/change/);
  });
});

describe("isTied", () => {
  it("treats a gap of exactly the tie line as not tied, despite float noise", () => {
    expect(isTied(70.51578947368421, 69.51578947368422, config)).toBe(false);
    expect(isTied(70.5, 69.51, config)).toBe(true);
  });
});
