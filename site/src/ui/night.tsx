/**
 * The arena at night behind a hero: full-width sky with still stars, and the gold floor rolling to the horizon.
 * Its parent must be positioned and isolated (see .hero and .recap-hero in styles.css).
 */
export function NightSky() {
  return (
    <>
      <div className="hero-sky" aria-hidden="true">
        <div className="hero-stars" />
      </div>
      <div className="hero-floor" aria-hidden="true">
        <div className="hero-floor-grid" />
      </div>
    </>
  );
}
