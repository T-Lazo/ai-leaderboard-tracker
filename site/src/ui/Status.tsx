import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Loaded } from "../data/load";

export function Loading() {
  return (
    <div className="wrap page skeleton-page" role="status" aria-busy="true">
      <span className="visually-hidden">Loading results…</span>
      <div className="skeleton-hero">
        <div className="skeleton-copy">
          <span className="skel skel-sm" style={{ width: "45%" }} />
          <span className="skel skel-xl" style={{ width: "85%" }} />
          <span className="skel skel-md" style={{ width: "92%" }} />
          <span className="skel skel-md" style={{ width: "70%" }} />
        </div>
        <div className="skeleton-card panel px" aria-hidden="true">
          <span className="skel skel-stage" />
          <span className="skel skel-sm" style={{ width: "40%" }} />
          <span className="skel skel-lg" style={{ width: "65%" }} />
          <span className="skel skel-md" style={{ width: "90%" }} />
        </div>
      </div>
      <div className="skeleton-rows" aria-hidden="true">
        {Array.from({ length: 6 }, (_, i) => (
          <div key={i} className="skeleton-row">
            <span className="skel skel-cell" style={{ width: 32 }} />
            <span className="skel skel-cell" style={{ width: 28, height: 28 }} />
            <span className="skel skel-cell" style={{ flex: 1 }} />
            <span className="skel skel-cell" style={{ width: 56 }} />
          </div>
        ))}
      </div>
    </div>
  );
}

export function Problem({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="status stack" role="alert" style={{ alignItems: "center" }}>
      <p>{title}</p>
      {children && <p className="text-2" style={{ fontSize: 16 }}>{children}</p>}
      <Link to="/">Back to the leaderboard</Link>
    </div>
  );
}

/** Renders a loaded value, or the loading / error state while there isn't one. */
export function Await<T>({ loaded, children }: { loaded: Loaded<T>; children: (value: T) => ReactNode }) {
  if (loaded.state === "loading") return <Loading />;
  if (loaded.state === "error") return <Problem title="Couldn't load the results.">{loaded.error.message}</Problem>;
  return <>{children(loaded.value)}</>;
}
