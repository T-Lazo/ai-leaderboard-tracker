import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Loaded } from "../data/load";

export function Loading() {
  return (
    <p className="status muted" role="status">
      Loading results…
    </p>
  );
}

export function Problem({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="status stack" role="alert" style={{ alignItems: "center" }}>
      <p>{title}</p>
      {children && <p className="text-2" style={{ fontFamily: "var(--sans)", fontSize: 16 }}>{children}</p>}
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
