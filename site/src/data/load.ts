import { useEffect, useState } from "react";
import type { DerivedRelease, Manifest, ReleaseIndex } from "../generated/pipeline";

const cache = new Map<string, Promise<unknown>>();

function getJson<T>(path: string): Promise<T> {
  let request = cache.get(path);
  if (!request) {
    request = fetch(`/data/${path}`).then(async (response) => {
      const type = response.headers.get("content-type") ?? "";
      if (!response.ok || !type.includes("json")) throw new Error(`Couldn't load ${path} (HTTP ${response.status})`);
      return response.json();
    });
    request.catch(() => cache.delete(path)); // let a later visit retry
    cache.set(path, request);
  }
  return request as Promise<T>;
}

export const loadIndex = () => getJson<ReleaseIndex>("releases.json");
export const loadRelease = (date: string) => getJson<DerivedRelease>(`derived/${date}.json`);
export const loadManifest = (date: string) => getJson<Manifest>(`derived/${date}.manifest.json`);

export interface ReleaseBundle {
  index: ReleaseIndex;
  release: DerivedRelease;
  /** The release before this one, for "last release" comparisons; null for the first stored release. */
  previous: DerivedRelease | null;
  manifest: Manifest;
}

/** Everything a page needs for one release; `date` undefined means the latest. Unknown dates resolve to null. */
export async function loadBundle(date?: string): Promise<ReleaseBundle | null> {
  const index = await loadIndex();
  const day = date ?? index.latest;
  const position = index.releases.findIndex((r) => r.date === day);
  if (!day || position === -1) return null;
  const before = index.releases[position - 1];
  const [release, previous, manifest] = await Promise.all([
    loadRelease(day),
    before ? loadRelease(before.date) : Promise.resolve(null),
    loadManifest(day),
  ]);
  return { index, release, previous, manifest };
}

export type Loaded<T> = { state: "loading" } | { state: "error"; error: Error } | { state: "ready"; value: T };

// what each key last resolved to, so a page visited before renders in full on its first frame; that lets the
// router put the scroll back where it was when you come back
const settled = new Map<string, unknown>();

/**
 * Runs `load` once per `key` and reports its state. A key that has loaded before is ready straight away, with
 * the value from last time.
 */
export function useLoaded<T>(load: () => Promise<T>, key: string): Loaded<T> {
  const [result, setResult] = useState<{ key: string; loaded: Loaded<T> }>(() => ({ key, loaded: known<T>(key) }));
  useEffect(() => {
    if (settled.has(key)) {
      setResult({ key, loaded: known<T>(key) });
      return;
    }
    let live = true;
    load().then(
      (value) => {
        settled.set(key, value);
        if (live) setResult({ key, loaded: { state: "ready", value } });
      },
      (error: unknown) =>
        live && setResult({ key, loaded: { state: "error", error: error instanceof Error ? error : new Error(String(error)) } }),
    );
    return () => {
      live = false;
    };
  }, [key]); // `load` is rebuilt every render; `key` says when it actually asks for something different
  return result.key === key ? result.loaded : known<T>(key);
}

function known<T>(key: string): Loaded<T> {
  return settled.has(key) ? { state: "ready", value: settled.get(key) as T } : { state: "loading" };
}
