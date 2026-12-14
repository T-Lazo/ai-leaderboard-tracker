import { useEffect } from "react";
import { createBrowserRouter, Link, NavLink, Outlet, ScrollRestoration, useLocation, useRouteError } from "react-router-dom";
import { loadIndex, loadManifest, useLoaded } from "./data/load";
import { isoDate, releaseDate } from "./format";
import { useMotion } from "./motion";
import { HowPage } from "./pages/How";
import { LeaderboardPage } from "./pages/Leaderboard";
import { ModelPage } from "./pages/Model";
import { RecapPage } from "./pages/Recap";
import { Crown } from "./ui/pixel";
import { Problem } from "./ui/Status";

function Layout() {
  const { reduce, toggle } = useMotion();
  const { pathname } = useLocation();
  useEffect(() => {
    document.getElementById("main")?.focus({ preventScroll: true });
  }, [pathname]);

  return (
    <>
      <header className="site-header">
        <div className="wrap">
          <Link to="/" className="brand" aria-label="AI Arena home">
            <Crown />
            <span className="brand-name">AI ARENA</span>
            <span className="brand-tag">LiveBench results, made readable</span>
          </Link>
          <nav className="site-nav" aria-label="Main">
            <NavLink to="/" end>
              Leaderboard
            </NavLink>
            <NavLink to="/releases">Release log</NavLink>
            <NavLink to="/how">How scoring works</NavLink>
          </nav>
          <button type="button" className="motion-toggle" onClick={toggle} aria-pressed={!reduce}>
            Motion: {reduce ? "off" : "on"}
          </button>
        </div>
      </header>
      <main id="main" tabIndex={-1} style={{ outline: "none" }}>
        <Outlet />
      </main>
      <Footer />
      <ScrollRestoration />
    </>
  );
}

function Footer() {
  const loaded = useLoaded(async () => {
    const index = await loadIndex();
    return index.latest ? { latest: index.latest, manifest: await loadManifest(index.latest) } : null;
  }, "footer");
  const info = loaded.state === "ready" ? loaded.value : null;

  return (
    <footer className="site-footer">
      <div className="wrap">
        <span>
          Data: <a href="https://livebench.ai">LiveBench</a>
          {info && (
            <>
              , latest release {releaseDate(info.latest)}, fetched {isoDate(info.manifest.fetched_at)}
            </>
          )}
          . Each model is tested once. Model types and one-liners are written by code from the scores. Not affiliated
          with LiveBench.
        </span>
      </div>
    </footer>
  );
}

function RouteError() {
  const err = useRouteError();
  const detail = err instanceof Error ? err.message : undefined;
  return <Problem title="Something went wrong rendering this page.">{detail}</Problem>;
}

export const router = createBrowserRouter([
  {
    element: <Layout />,
    children: [
      {
        errorElement: <RouteError />,
        children: [
          { path: "/", element: <LeaderboardPage /> },
          { path: "/releases", element: <RecapPage /> },
          { path: "/releases/:date", element: <RecapPage /> },
          { path: "/models/:id", element: <ModelPage /> },
          { path: "/how", element: <HowPage /> },
          { path: "*", element: <Problem title="There's nothing at this address." /> },
        ],
      },
    ],
  },
]);
