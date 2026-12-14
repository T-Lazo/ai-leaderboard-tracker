import { useTheme } from "../theme";

/**
 * Crisp 4px-grid pixel sun with stepped halo and alternating pixel rays for the daytime arena sky.
 */
function PixelSun() {
  return (
    <svg className="hero-sun" viewBox="0 0 36 36" shapeRendering="crispEdges" aria-hidden="true">
      {/* stepped outer halo */}
      <rect x="10" y="6" width="16" height="24" fill="#fff7d6" fillOpacity="0.28" />
      <rect x="6" y="10" width="24" height="16" fill="#fff7d6" fillOpacity="0.28" />
      <rect x="8" y="8" width="20" height="20" fill="#ffefad" fillOpacity="0.34" />
      {/* inner warm glow */}
      <rect x="11" y="9" width="14" height="18" fill="#ffe68a" fillOpacity="0.55" />
      <rect x="9" y="11" width="18" height="14" fill="#ffe68a" fillOpacity="0.55" />
      {/* cardinal pixel rays */}
      <g className="sun-rays-a">
        <rect x="17" y="1" width="2" height="4" fill="#ffdd66" />
        <rect x="17" y="31" width="2" height="4" fill="#ffdd66" />
        <rect x="1" y="17" width="4" height="2" fill="#ffdd66" />
        <rect x="31" y="17" width="4" height="2" fill="#ffdd66" />
      </g>
      {/* diagonal pixel rays */}
      <g className="sun-rays-b">
        <rect x="5" y="5" width="2" height="2" fill="#ffe484" />
        <rect x="7" y="7" width="2" height="2" fill="#ffdd66" />
        <rect x="29" y="5" width="2" height="2" fill="#ffe484" />
        <rect x="27" y="7" width="2" height="2" fill="#ffdd66" />
        <rect x="5" y="29" width="2" height="2" fill="#ffe484" />
        <rect x="7" y="27" width="2" height="2" fill="#ffdd66" />
        <rect x="29" y="29" width="2" height="2" fill="#ffe484" />
        <rect x="27" y="27" width="2" height="2" fill="#ffdd66" />
      </g>
      {/* sun disc */}
      <rect x="14" y="11" width="8" height="14" fill="#f7c948" />
      <rect x="11" y="14" width="14" height="8" fill="#f7c948" />
      <rect x="12" y="12" width="12" height="12" fill="#ffdc6b" />
      <rect x="13" y="13" width="10" height="10" fill="#ffefaa" />
      <rect x="14" y="13" width="6" height="4" fill="#fffdf0" />
      <rect x="13" y="14" width="3" height="4" fill="#fffdf0" />
    </svg>
  );
}

/**
 * The arena sky behind a hero: starry night in dark mode, sunlit sky with a pixel sun, light rays, and
 * drifting pixel clouds in light mode, above the rolling horizon floor.
 * Its parent must be positioned and isolated (see .hero and .recap-hero in styles.css).
 */
export function NightSky() {
  const { theme } = useTheme();
  const isLight = theme === "light";

  return (
    <>
      <div className="hero-sky" aria-hidden="true">
        {isLight ? (
          <>
            <div className="hero-sunbeams" />
            <div className="hero-clouds hero-clouds-far">
              <div className="hero-clouds-track" />
            </div>
            <PixelSun />
            <div className="hero-clouds hero-clouds-near">
              <div className="hero-clouds-track" />
            </div>
          </>
        ) : (
          <div className="hero-stars" />
        )}
      </div>
      <div className="hero-floor" aria-hidden="true">
        <div className="hero-floor-grid" />
      </div>
    </>
  );
}
