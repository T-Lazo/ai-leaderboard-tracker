import { describe, expect, it } from "vitest";
import { followAt, tiltAt } from "./tilt";

const box = { left: 100, top: 50, width: 200, height: 100 };

describe("tiltAt", () => {
  it("is flat at the centre", () => {
    expect(tiltAt(box, 200, 100)).toEqual({ x: 0, y: 0, gx: 104, gy: 48 });
  });

  it("reaches ±1 at the edges", () => {
    expect(tiltAt(box, 300, 150)).toMatchObject({ x: 1, y: 1 });
    expect(tiltAt(box, 100, 50)).toMatchObject({ x: -1, y: -1 });
  });

  it("clamps a pointer outside the box", () => {
    expect(tiltAt(box, 900, -400)).toMatchObject({ x: 1, y: -1 });
  });

  it("moves in whole steps", () => {
    // 30% across: -0.4, nearest quarter step is -0.5
    expect(tiltAt(box, 160, 100).x).toBe(-0.5);
    expect(tiltAt(box, 160, 100, 2).x).toBe(-0.5);
    expect(tiltAt(box, 180, 100, 2).x).toBe(0);
  });

  it("puts the highlight on the dot grid", () => {
    // 37px and 21px into the box snap to the nearest multiple of 8
    expect(tiltAt(box, 137, 71)).toMatchObject({ gx: 40, gy: 24 });
    expect(tiltAt(box, 137, 71, 4, 6)).toMatchObject({ gx: 36, gy: 24 });
  });

  it("stays flat on an empty box", () => {
    expect(tiltAt({ left: 0, top: 0, width: 0, height: 0 }, 10, 10)).toEqual({ x: 0, y: 0, gx: 0, gy: 0 });
  });
});

describe("followAt", () => {
  const screen = { width: 1000, height: 800 };
  // card centred at (200, 100)

  it("is flat with the pointer on the card's centre", () => {
    expect(followAt(box, screen, 200, 100)).toEqual({ x: 0, y: 0 });
  });

  it("leans fully only half a screen away, and no further", () => {
    expect(followAt(box, screen, 700, 500)).toEqual({ x: 1, y: 1 });
    expect(followAt(box, screen, 5000, -5000)).toEqual({ x: 1, y: -1 });
  });

  it("leans part way in eighth steps", () => {
    // 250px right of centre is half of the 500px reach
    expect(followAt(box, screen, 450, 100).x).toBe(0.5);
    // 60px is 0.12, nearest eighth is 0.125
    expect(followAt(box, screen, 260, 100).x).toBe(0.125);
  });
});
