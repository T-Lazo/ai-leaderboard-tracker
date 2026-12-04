/** Types for the parts of the pixelfx core the site calls. */

export interface Frame {
  w: number;
  h: number;
  ox: number;
  oy: number;
  color: Uint32Array;
  light: Uint32Array;
}

export interface FxHit {
  t: number;
  stop?: number;
  shake?: number;
  amp?: number;
}

export interface FxMeta {
  name: string;
  size: [number, number];
  origin: [number, number];
  duration: number;
  loop: boolean;
  options?: Record<string, unknown>;
}

export interface FxModule {
  meta: FxMeta;
  act?: { hits?: FxHit[] };
  create?: (options: never) => unknown;
}

export interface FxInstance {
  readonly t: number;
  update(dt: number): void;
  draw(frame: Frame, layer?: "back" | "front"): void;
  stop(): void;
  done(): boolean;
}

/** A ramp of hex colours resampled to n colour numbers. */
export function fit(ramp: (string | number)[], n: number): number[];
export function createFrame(w: number, h: number, ox?: number, oy?: number): Frame;
export function clearFrame(frame: Frame): Frame;
export function createFx(mod: FxModule, options?: Record<string, unknown>): FxInstance;
export function composite(frame: Frame, out: Uint8ClampedArray, bg?: number | null, lightK?: number): Uint8ClampedArray;
